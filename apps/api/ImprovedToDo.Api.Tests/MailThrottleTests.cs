namespace ImprovedToDo.Api.Tests;

// Whoever knows an address can ask for emails to it from anywhere, so each
// address is limited itself: 3 emails of each kind in an hour.
public sealed class MailThrottleTests
{
    private readonly ManualTime _time = new();
    private readonly MailThrottle _throttle;

    public MailThrottleTests() => _throttle = new MailThrottle(_time);

    [Fact]
    public void ThreeEmailsAnHour_AreAllowedAndTheFourthIsNot()
    {
        for (var i = 0; i < 3; i++) Assert.True(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));

        Assert.False(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));
    }

    [Fact]
    public void ARefusal_DoesNotLastPastTheHour()
    {
        for (var i = 0; i < 4; i++) _throttle.TryTake("reset", "ANN@EXAMPLE.COM");

        _time.Advance(TimeSpan.FromMinutes(59));
        Assert.False(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));

        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.True(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));
    }

    [Fact]
    public void ARefusedEmail_DoesNotExtendTheWait()
    {
        for (var i = 0; i < 3; i++) _throttle.TryTake("reset", "ANN@EXAMPLE.COM");

        _time.Advance(TimeSpan.FromMinutes(30));
        for (var i = 0; i < 20; i++) Assert.False(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));

        _time.Advance(TimeSpan.FromMinutes(30));
        Assert.True(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));
    }

    [Fact]
    public void EachAddress_HasItsOwnAllowance()
    {
        for (var i = 0; i < 3; i++) _throttle.TryTake("reset", "ANN@EXAMPLE.COM");

        Assert.True(_throttle.TryTake("reset", "BOB@EXAMPLE.COM"));
    }

    [Fact]
    public void EachKindOfEmail_HasItsOwnAllowance_SoAResetIsNotLostToSignUps()
    {
        for (var i = 0; i < 3; i++) _throttle.TryTake("confirmation", "ANN@EXAMPLE.COM");

        Assert.True(_throttle.TryTake("reset", "ANN@EXAMPLE.COM"));
    }

    [Fact]
    public void AVeryLongAddress_IsCountedLikeAnyOther()
    {
        var address = new string('a', 100_000) + "@EXAMPLE.COM";
        for (var i = 0; i < 3; i++) Assert.True(_throttle.TryTake("reset", address));

        Assert.False(_throttle.TryTake("reset", address));
    }
}
