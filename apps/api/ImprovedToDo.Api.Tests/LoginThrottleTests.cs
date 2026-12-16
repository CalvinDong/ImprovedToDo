using System.Net;

namespace ImprovedToDo.Api.Tests;

// The limits on guessing passwords:
//   one email from one address   5 in 15 minutes
//   one address, any email      30 in 15 minutes (IPv6 counts by /64)
//   one email, any address      50 in an hour
public sealed class LoginThrottleTests
{
    private const string Ann = "ANN@EXAMPLE.COM";
    private static readonly IPAddress Home = IPAddress.Parse("203.0.113.7");
    private static readonly IPAddress Elsewhere = IPAddress.Parse("198.51.100.9");

    private readonly ManualTime _time = new();
    private readonly LoginThrottle _throttle;

    public LoginThrottleTests() => _throttle = new LoginThrottle(_time);

    [Fact]
    public void OneEmailFromOneAddress_GetsFiveAttempts()
    {
        Assert.Equal(5, AllowedOf(20, _ => (Ann, Home)));
    }

    [Fact]
    public void OneAddress_GetsThirtyAttemptsAcrossEmails()
    {
        Assert.Equal(30, AllowedOf(100, i => ($"PERSON{i}@EXAMPLE.COM", Home)));
    }

    [Fact]
    public void OneEmail_GetsFiftyAttemptsAcrossAddresses()
    {
        Assert.Equal(50, AllowedOf(120, i => (Ann, Address(i))));
    }

    [Fact]
    public void GuessingFromOneAddress_LeavesTheOwnerFreeToSignInFromAnother()
    {
        // Far more than the 50 for the email, were the refused ones to count.
        AllowedOf(200, _ => (Ann, Home));

        Assert.False(_throttle.Begin(Ann, Elsewhere).IsBlocked);
    }

    [Fact]
    public void AnEmailBeingBlocked_LeavesTheAddressFreeForOtherEmails()
    {
        AllowedOf(200, _ => (Ann, Home));

        Assert.False(_throttle.Begin("BEN@EXAMPLE.COM", Home).IsBlocked);
    }

    [Fact]
    public void RefusedAttempts_DontUseUpTheAddressesAllowance()
    {
        AllowedOf(200, _ => (Ann, Home));

        // 30 for the address, less the five that were let through.
        Assert.Equal(25, AllowedOf(100, i => ($"PERSON{i}@EXAMPLE.COM", Home)));
    }

    [Fact]
    public void AttemptsMadeAtOnce_CannotGetPastTheLimit()
    {
        var allowed = 0;

        Parallel.For(0, 2000, new ParallelOptions { MaxDegreeOfParallelism = 32 }, _ =>
        {
            if (!_throttle.Begin(Ann, Home).IsBlocked) Interlocked.Increment(ref allowed);
        });

        Assert.Equal(5, allowed);
    }

    [Fact]
    public void OneEmailFromOneAddress_WaitsTheFifteenMinutes()
    {
        AllowedOf(5, _ => (Ann, Home));

        _time.Advance(TimeSpan.FromMinutes(15) - TimeSpan.FromSeconds(1));
        Assert.True(_throttle.Begin(Ann, Home).IsBlocked);

        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(5, AllowedOf(10, _ => (Ann, Home)));
    }

    [Fact]
    public void OneAddress_WaitsTheFifteenMinutes()
    {
        AllowedOf(30, i => ($"PERSON{i}@EXAMPLE.COM", Home));

        _time.Advance(TimeSpan.FromMinutes(15) - TimeSpan.FromSeconds(1));
        Assert.True(_throttle.Begin(Ann, Home).IsBlocked);

        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(30, AllowedOf(60, i => ($"PERSON{i}@EXAMPLE.COM", Home)));
    }

    [Fact]
    public void OneEmail_WaitsTheHour()
    {
        AllowedOf(50, i => (Ann, Address(i)));

        _time.Advance(TimeSpan.FromHours(1) - TimeSpan.FromSeconds(1));
        Assert.True(_throttle.Begin(Ann, Elsewhere).IsBlocked);

        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(50, AllowedOf(80, i => (Ann, Address(i))));
    }

    [Fact]
    public void TryingWhileBlocked_DoesNotLengthenTheWait()
    {
        AllowedOf(5, _ => (Ann, Home));
        _time.Advance(TimeSpan.FromMinutes(14));
        AllowedOf(50, _ => (Ann, Home));

        _time.Advance(TimeSpan.FromMinutes(1));

        Assert.False(_throttle.Begin(Ann, Home).IsBlocked);
    }

    [Fact]
    public void ABlockedAttempt_SaysHowLongIsLeft()
    {
        AllowedOf(5, _ => (Ann, Home));
        _time.Advance(TimeSpan.FromMinutes(4));

        Assert.Equal(TimeSpan.FromMinutes(11), _throttle.Begin(Ann, Home).RetryAfter);
    }

    [Fact]
    public void WithSeveralLimitsReached_SaysTheLongestWait()
    {
        AllowedOf(5, _ => (Ann, Home));
        AllowedOf(45, i => (Ann, Address(i)));

        Assert.Equal(TimeSpan.FromHours(1), _throttle.Begin(Ann, Home).RetryAfter);
    }

    [Fact]
    public void Success_ClearsTheFailuresForThatEmailFromThatAddress()
    {
        AllowedOf(4, _ => (Ann, Home));

        _throttle.Begin(Ann, Home).Succeeded();

        Assert.Equal(5, AllowedOf(10, _ => (Ann, Home)));
    }

    [Fact]
    public void Successes_AreNotCountedAgainstTheAddressOrTheEmail()
    {
        for (var i = 0; i < 100; i++)
        {
            var attempt = _throttle.Begin(Ann, Home);
            Assert.False(attempt.IsBlocked);
            attempt.Succeeded();
        }

        Assert.Equal(30, AllowedOf(60, i => ($"PERSON{i}@EXAMPLE.COM", Home)));
        Assert.Equal(50, AllowedOf(80, i => (Ann, Address(i))));
    }

    [Fact]
    public void SigningInToOnesOwnAccount_DoesNotBuyMoreGuessesAtOthers()
    {
        var allowed = 0;

        for (var i = 0; i < 100; i++)
        {
            var own = _throttle.Begin("MALLORY@EXAMPLE.COM", Home);
            if (!own.IsBlocked) own.Succeeded();
            if (!_throttle.Begin($"PERSON{i}@EXAMPLE.COM", Home).IsBlocked) allowed++;
        }

        Assert.Equal(30, allowed);
    }

    [Fact]
    public void Success_DoesNotClearTheEmailsFailuresFromOtherAddresses()
    {
        AllowedOf(48, i => (Ann, Address(i)));

        _throttle.Begin(Ann, Home).Succeeded();

        Assert.Equal(2, AllowedOf(10, i => (Ann, Address(1000 + i))));
    }

    [Fact]
    public void ASuccessAfterItsWindowEnded_DoesNotRefundTheNextWindow()
    {
        var slow = _throttle.Begin("SLOW@EXAMPLE.COM", Home);
        _time.Advance(TimeSpan.FromMinutes(16));
        AllowedOf(30, i => ($"PERSON{i}@EXAMPLE.COM", Home));

        slow.Succeeded();

        Assert.True(_throttle.Begin(Ann, Home).IsBlocked);
    }

    [Fact]
    public void ReportingASuccessTwice_RefundsItOnce()
    {
        AllowedOf(28, i => ($"PERSON{i}@EXAMPLE.COM", Home));
        var attempt = _throttle.Begin(Ann, Home);

        attempt.Succeeded();
        attempt.Succeeded();

        Assert.Equal(2, AllowedOf(10, i => ($"OTHER{i}@EXAMPLE.COM", Home)));
    }

    [Fact]
    public void IPv6AddressesInOne64_CountAsOneClient()
    {
        Assert.Equal(5, AllowedOf(50, i => (Ann, IPAddress.Parse($"2001:db8:1:2::{i + 1:x}"))));
    }

    [Fact]
    public void IPv6AddressesInDifferent64s_CountSeparately()
    {
        Assert.Equal(20, AllowedOf(20, i => (Ann, IPAddress.Parse($"2001:db8:1:{i + 1:x}::1"))));
    }

    [Fact]
    public void AnIPv4AddressWrittenAsIPv6_IsTheSameClient()
    {
        AllowedOf(5, _ => (Ann, Home));

        Assert.True(_throttle.Begin(Ann, IPAddress.Parse("::ffff:203.0.113.7")).IsBlocked);
    }

    [Fact]
    public void DifferentIPv4AddressesWrittenAsIPv6_CountSeparately()
    {
        // All of these share their first 64 bits.
        Assert.Equal(20, AllowedOf(20, i => (Ann, IPAddress.Parse($"::ffff:203.0.113.{i + 1}"))));
    }

    [Fact]
    public void AMissingAddress_IsStillLimited()
    {
        Assert.Equal(5, AllowedOf(20, _ => (Ann, (IPAddress?)null)));
    }

    private int AllowedOf(int attempts, Func<int, (string Email, IPAddress? Address)> next)
    {
        var allowed = 0;
        for (var i = 0; i < attempts; i++)
        {
            var (email, address) = next(i);
            if (!_throttle.Begin(email, address).IsBlocked) allowed++;
        }
        return allowed;
    }

    private static IPAddress Address(int i) => IPAddress.Parse($"10.0.{i / 256}.{i % 256}");

    private sealed class ManualTime : TimeProvider
    {
        private DateTimeOffset _now = new(2026, 12, 16, 10, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(TimeSpan by) => _now += by;
    }
}
