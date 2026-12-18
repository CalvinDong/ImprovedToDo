using System.Net;
using System.Security.Cryptography;
using System.Text;

public interface ILoginThrottle
{
    /// <summary>Counts an attempt at signing in, or refuses it. Call before checking the password.</summary>
    /// <param name="account">The normalized email, whether or not anyone has it.</param>
    /// <param name="address">Where the attempt came from.</param>
    LoginAttempt Begin(string account, IPAddress? address);

    /// <summary>
    /// The same, for a browser that has signed in to the account before. Only its
    /// own attempts count, so no one else's can lock it out.
    /// </summary>
    LoginAttempt BeginFromKnownBrowser(string browserId);
}

// Identity's lockout counts a failure only after checking the password, so
// guesses sent at once all get through. This counts each one beforehand.
// The counts are in memory, so they are for one instance of the API. The
// README has the trade-offs.
public sealed class LoginThrottle(TimeProvider time) : ILoginThrottle
{
    private readonly record struct Limit(int Attempts, TimeSpan Window);

    private static readonly Limit AccountFromAddress = new(5, TimeSpan.FromMinutes(15));
    private static readonly Limit Address = new(30, TimeSpan.FromMinutes(15));
    private static readonly Limit Account = new(50, TimeSpan.FromHours(1));
    private static readonly Limit FromKnownBrowser = new(5, TimeSpan.FromMinutes(15));
    private static readonly TimeSpan SweepInterval = TimeSpan.FromMinutes(1);

    private readonly Lock _lock = new();
    private readonly Dictionary<string, Counter> _counters = [];
    private DateTimeOffset _nextSweep;

    public LoginAttempt Begin(string account, IPAddress? address)
    {
        // Hashed, so that a very long email doesn't make a very large key.
        var who = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(account)));
        var from = ClientNetwork.Of(address);

        return Take(
        [
            ($"account-address:{who}:{from}", AccountFromAddress),
            ($"address:{from}", Address),
            ($"account:{who}", Account)
        ]);
    }

    public LoginAttempt BeginFromKnownBrowser(string browserId) =>
        Take([($"known-browser:{browserId}", FromKnownBrowser)]);

    // The first limit is the narrowest, and is cleared by a success.
    private LoginAttempt Take((string Key, Limit Limit)[] limits)
    {
        lock (_lock)
        {
            var now = time.GetUtcNow();
            RemoveEnded(now);

            TimeSpan? wait = null;
            foreach (var (key, limit) in limits)
            {
                if (Current(key, now) is { } counter && counter.Count >= limit.Attempts)
                {
                    var left = counter.EndsAt - now;
                    if (wait is null || left > wait) wait = left;
                }
            }

            // A refused attempt counts towards nothing. Otherwise guessing from
            // one address would lock the owner out everywhere.
            if (wait is { } retryAfter) return LoginAttempt.Blocked(retryAfter);

            var counters = new Counter[limits.Length];
            for (var i = 0; i < limits.Length; i++)
            {
                var (key, limit) = limits[i];
                counters[i] = Current(key, now) ?? (_counters[key] = new Counter(now + limit.Window));
                counters[i].Count++;
            }

            return LoginAttempt.Allowed(() => GiveBack(counters));
        }
    }

    // Takes the counters the attempt was counted in, so that a slow success can't
    // take from a later window. The address and account only get back the one
    // attempt, or signing in to one's own account would buy guesses at others.
    private void GiveBack(Counter[] counters)
    {
        lock (_lock)
        {
            counters[0].Count = 0;
            foreach (var counter in counters[1..]) counter.Count--;
        }
    }

    private Counter? Current(string key, DateTimeOffset now) =>
        _counters.TryGetValue(key, out var counter) && counter.EndsAt > now ? counter : null;

    private void RemoveEnded(DateTimeOffset now)
    {
        if (now < _nextSweep) return;

        foreach (var (key, counter) in _counters)
        {
            if (counter.EndsAt <= now) _counters.Remove(key);
        }

        _nextSweep = now + SweepInterval;
    }

    private sealed class Counter(DateTimeOffset endsAt)
    {
        public int Count { get; set; }
        public DateTimeOffset EndsAt { get; } = endsAt;
    }
}

public sealed class LoginAttempt
{
    private Action? _giveBack;

    private LoginAttempt(TimeSpan? retryAfter, Action? giveBack)
    {
        RetryAfter = retryAfter;
        _giveBack = giveBack;
    }

    /// <summary>How long to wait, when the attempt was refused.</summary>
    public TimeSpan? RetryAfter { get; }

    public bool IsBlocked => RetryAfter is not null;

    /// <summary>Takes the attempt back off the counts, as it wasn't a guess.</summary>
    public void Succeeded() => Interlocked.Exchange(ref _giveBack, null)?.Invoke();

    internal static LoginAttempt Allowed(Action giveBack) => new(null, giveBack);

    internal static LoginAttempt Blocked(TimeSpan retryAfter) => new(retryAfter, null);
}

public static class ClientNetwork
{
    /// <summary>The client to count an address as: an IPv4 address, or an IPv6 /64.</summary>
    public static string Of(IPAddress? address)
    {
        if (address is null) return "unknown";
        if (address.IsIPv4MappedToIPv6) return address.MapToIPv4().ToString();

        // One connection usually gets a whole /64 to pick addresses from.
        return address.GetAddressBytes() is { Length: 16 } bytes
            ? Convert.ToHexString(bytes, 0, 8)
            : address.ToString();
    }
}
