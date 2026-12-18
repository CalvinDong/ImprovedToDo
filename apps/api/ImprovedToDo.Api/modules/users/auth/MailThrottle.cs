using System.Security.Cryptography;
using System.Text;

public interface IMailThrottle
{
    /// <summary>Counts an email to an address, or refuses it. Call before queuing one.</summary>
    /// <param name="kind">What the email is for. Each kind has its own count.</param>
    /// <param name="account">The normalized email address.</param>
    bool TryTake(string kind, string account);
}

// Whoever knows an address can ask for emails to it, from any number of
// addresses of their own. The rate limit on each address doesn't stop that
// filling the owner's inbox, so each recipient has a limit of their own. The
// counts are in memory, so they are for one instance of the API, as the
// sign-in limits are.
public sealed class MailThrottle(TimeProvider time) : IMailThrottle
{
    private const int Emails = 3;
    private static readonly TimeSpan Window = TimeSpan.FromHours(1);
    private static readonly TimeSpan SweepInterval = TimeSpan.FromMinutes(1);

    private readonly Lock _lock = new();
    private readonly Dictionary<string, (int Count, DateTimeOffset EndsAt)> _counts = [];
    private DateTimeOffset _nextSweep;

    public bool TryTake(string kind, string account)
    {
        // Hashed, so that a very long address doesn't make a very large key.
        var key = $"{kind}:{Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(account)))}";

        lock (_lock)
        {
            var now = time.GetUtcNow();
            RemoveEnded(now);

            var (count, endsAt) = _counts.TryGetValue(key, out var current) && current.EndsAt > now
                ? current
                : (0, now + Window);

            if (count >= Emails) return false;

            _counts[key] = (count + 1, endsAt);
            return true;
        }
    }

    private void RemoveEnded(DateTimeOffset now)
    {
        if (now < _nextSweep) return;

        foreach (var (key, count) in _counts)
        {
            if (count.EndsAt <= now) _counts.Remove(key);
        }

        _nextSweep = now + SweepInterval;
    }
}
