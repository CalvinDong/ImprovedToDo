using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace ImprovedToDo.Api.Tests;

// A session lasts 30 days with Remember me, and 24 hours without, from the
// sign-in. Being idle doesn't shorten it, and being used doesn't lengthen it.
public sealed partial class SessionLengthTests : IAsyncLifetime
{
    private const string Ann = "ann@example.com";
    private const string Password = "Strong!1Password";
    private static readonly TimeSpan Margin = TimeSpan.FromSeconds(2);

    private TestApi _api = null!;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync();
        await _api.CreateUser(Ann, Password);
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    public static TheoryData<bool, int> Lengths => new()
    {
        { true, 30 * 24 },
        { false, 24 }
    };

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task LeftIdle_TheSessionCanStillRenewUntilItsEnd(bool remember, int hours)
    {
        var session = await SignIn(remember);

        _api.Time.Advance(TimeSpan.FromHours(hours) - Margin);
        var refreshed = await session.Refresh();

        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi(await TestSession.ReadTokens(refreshed))).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task LeftIdle_TheCookieStillSignsInUntilTheEnd(bool remember, int hours)
    {
        var session = await SignIn(remember);

        _api.Time.Advance(TimeSpan.FromHours(hours) - Margin);

        Assert.Contains("code=", (await session.Authorize()).Response.Headers.Location!.OriginalString);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task AtTheEnd_TheRefreshTokenIsRefused(bool remember, int hours)
    {
        var session = await SignIn(remember);

        _api.Time.Advance(TimeSpan.FromHours(hours) + Margin);

        Assert.Equal(HttpStatusCode.BadRequest, (await session.Refresh()).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task AtTheEnd_AnAccessTokenFromMinutesBeforeIsRefused(bool remember, int hours)
    {
        var session = await SignIn(remember);
        _api.Time.Advance(TimeSpan.FromHours(hours) - TimeSpan.FromMinutes(5));
        var recent = await TestSession.ReadTokens(await session.Refresh());
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi(recent)).StatusCode);

        _api.Time.Advance(TimeSpan.FromMinutes(5) + Margin);

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi(recent)).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task AtTheEnd_TheCookieAsksForThePassword(bool remember, int hours)
    {
        var session = await SignIn(remember);

        _api.Time.Advance(TimeSpan.FromHours(hours) + Margin);

        Assert.Contains("/login", (await session.Authorize()).Response.Headers.Location!.OriginalString);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task ACodeFromJustBeforeTheEnd_CannotBeExchangedAfterIt(bool remember, int hours)
    {
        var session = await SignIn(remember);
        _api.Time.Advance(TimeSpan.FromHours(hours) - TimeSpan.FromMinutes(1));
        var code = await session.GetCode();

        _api.Time.Advance(TimeSpan.FromMinutes(1) + Margin);
        var response = await session.Exchange(code);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("invalid_grant", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task UsingTheCookie_DoesNotIssueALaterOne(bool remember, int hours)
    {
        var session = await SignIn(remember);
        _api.Time.Advance(TimeSpan.FromHours(hours * 0.75));

        var response = await session.Get("/secure");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // ASP.NET Core renews a sliding cookie once it's past half way.
        Assert.False(response.Headers.TryGetValues("Set-Cookie", out var set)
            && set.Any(value => value.StartsWith(".AspNetCore.Identity.Application=")));
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task UsingTheSession_DoesNotLengthenIt(bool remember, int hours)
    {
        var session = await SignIn(remember);
        var tokens = session.Tokens;
        var step = TimeSpan.FromHours(hours / 6.0);

        for (var used = 1; used < 6; used++)
        {
            _api.Time.Advance(step);
            var refreshed = await session.Refresh(tokens);
            Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
            tokens = await TestSession.ReadTokens(refreshed);
            // A pass through the cookie mustn't start the time again either.
            tokens = await TestSession.ReadTokens(await session.Exchange(await session.GetCode()));
        }
        _api.Time.Advance(step + Margin);

        Assert.Equal(HttpStatusCode.BadRequest, (await session.Refresh(tokens)).StatusCode);
        Assert.Contains("/login", (await session.Authorize()).Response.Headers.Location!.OriginalString);
    }

    [Theory]
    [MemberData(nameof(Lengths))]
    public async Task SigningInAgain_StartsTheTimeAgain(bool remember, int hours)
    {
        var session = await SignIn(remember);
        _api.Time.Advance(TimeSpan.FromHours(hours * 0.75));
        await session.SignInAgain(Ann, Password);

        _api.Time.Advance(TimeSpan.FromHours(hours * 0.75));

        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
    }

    [Fact]
    public async Task WithRememberMe_TheBrowserKeepsTheCookieForThirtyDays()
    {
        var session = await SignIn(remember: true);

        var expires = DateTimeOffset.Parse(
            CookieExpiry().Match(session.LoginCookieSet).Groups[1].Value,
            CultureInfo.InvariantCulture);

        var expected = _api.Time.GetUtcNow() + TimeSpan.FromDays(30);
        Assert.InRange(expires, expected - Margin, expected + Margin);
    }

    [Fact]
    public async Task WithoutRememberMe_TheBrowserForgetsTheCookieWhenItCloses()
    {
        var session = await SignIn(remember: false);

        Assert.NotEmpty(session.LoginCookieSet);
        Assert.DoesNotMatch(CookieExpiry(), session.LoginCookieSet);
        Assert.DoesNotContain("max-age", session.LoginCookieSet, StringComparison.OrdinalIgnoreCase);
    }

    private Task<TestSession> SignIn(bool remember) => TestSession.SignInAsync(_api, Ann, Password, remember);

    [GeneratedRegex("expires=([^;]+)", RegexOptions.IgnoreCase)]
    private static partial Regex CookieExpiry();
}
