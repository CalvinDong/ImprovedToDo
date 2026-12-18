using System.Net;
using Api.Dtos.Profile;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// A browser that has signed in to an account can't be locked out of it by
// someone else's wrong passwords. It has a limit of its own: 5 in 15 minutes.
public sealed class KnownBrowserTests : IAsyncLifetime
{
    private const string Ann = "ann@example.com";
    private const string Ben = "ben@example.com";
    private const string Password = "Strong!1Password";
    private const string Wrong = "Wrong!1Password";
    private const string Home = TestApi.DefaultAddress;
    private const string Elsewhere = "198.51.100.9";

    private TestApi _api = null!;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync();
        await _api.CreateUser(Ann, Password);
        await _api.CreateUser(Ben, Password);
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task SigningIn_GivesACookieOnlyTheApiCanReadOverHttps()
    {
        var browser = await TestBrowser.OpenAsync(_api);

        var response = await browser.SignIn(Ann, Password);

        var cookie = Assert.Single(
            response.Headers.GetValues("Set-Cookie"),
            value => value.StartsWith(TestBrowser.KnownBrowserPrefix)).ToLowerInvariant();
        Assert.Contains("; secure", cookie);
        Assert.Contains("; httponly", cookie);
        Assert.Contains("; samesite=strict", cookie);
        Assert.Contains("; path=/", cookie);
        Assert.Contains($"; max-age={365 * 24 * 60 * 60}", cookie);
        Assert.DoesNotContain("domain=", cookie);
    }

    [Fact]
    public async Task TheCookie_DoesNotShowWhoseItIs()
    {
        var browser = await KnownBrowserFor(Ann);

        var cookie = Assert.Single(browser.KnownCookies);

        var text = $"{cookie.Key}={cookie.Value}".ToLowerInvariant();
        Assert.DoesNotContain("ann", cookie.Key.ToLowerInvariant());
        Assert.DoesNotContain("example", text);
        Assert.DoesNotContain((await WithUsers(users => users.FindByEmailAsync(Ann)))!.Id, text);
    }

    [Theory]
    [InlineData(Ann)]
    [InlineData("nobody@example.com")]
    public async Task AWrongPassword_GivesNoCookie(string email)
    {
        var browser = await TestBrowser.OpenAsync(_api);

        await browser.SignIn(email, Wrong);

        Assert.Empty(browser.KnownCookies);
    }

    [Fact]
    public async Task ARefusedAttempt_GivesNoCookie()
    {
        var browser = await TestBrowser.OpenAsync(_api);
        await FailTimes(browser, Ann, 5);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await browser.SignIn(Ann, Password)).StatusCode);

        Assert.Empty(browser.KnownCookies);
    }

    [Fact]
    public async Task WhenTheEmailIsLockedEverywhere_TheKnownBrowserStillSignsIn()
    {
        var known = await KnownBrowserFor(Ann);
        var unknown = await TestBrowser.OpenAsync(_api);

        await LockEverywhere(Ann);

        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
        AssertRefused(await unknown.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task AnAttackerOnTheSameAddress_CannotLockOutTheKnownBrowser()
    {
        var known = await KnownBrowserFor(Ann);
        var attacker = await TestBrowser.OpenAsync(_api);

        await FailTimes(attacker, Ann, 20, Home);

        AssertSignedIn(await known.SignIn(Ann, Password, Home));
    }

    [Fact]
    public async Task AnAddressAtItsLimit_DoesNotLockOutTheKnownBrowser()
    {
        var known = await KnownBrowserFor(Ann);
        var attacker = await TestBrowser.OpenAsync(_api);

        for (var i = 0; i < 30; i++) await attacker.SignIn($"person{i}@example.com", Wrong, Home);
        AssertRefused(await attacker.SignIn(Ben, Password, Home));

        AssertSignedIn(await known.SignIn(Ann, Password, Home));
    }

    [Fact]
    public async Task AKnownBrowser_GetsFiveAttempts()
    {
        var known = await KnownBrowserFor(Ann);

        for (var i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.OK, (await known.SignIn(Ann, Wrong)).StatusCode);

        AssertRefused(await known.SignIn(Ann, Password));
    }

    [Fact]
    public async Task AKnownBrowser_CannotGetMoreByChangingAddress()
    {
        var known = await KnownBrowserFor(Ann);

        for (var i = 0; i < 5; i++) await known.SignIn(Ann, Wrong, $"10.1.0.{i + 1}");

        AssertRefused(await known.SignIn(Ann, Password, "10.1.0.99"));
    }

    [Fact]
    public async Task AKnownBrowser_CannotGetMoreByChangingTheEmailsCapitals()
    {
        var known = await KnownBrowserFor(Ann);
        await LockEverywhere(Ann);

        foreach (var email in new[] { "ANN@example.com", "Ann@example.com", "aNn@example.com", "anN@example.com", Ann })
            Assert.Equal(HttpStatusCode.OK, (await known.SignIn(email, Wrong, Elsewhere)).StatusCode);

        AssertRefused(await known.SignIn("ann@EXAMPLE.com", Password, Elsewhere));
    }

    [Fact]
    public async Task GuessesSentAtOnceFromAKnownBrowser_StopAtFive()
    {
        var known = await KnownBrowserFor(Ann);

        var responses = await Task.WhenAll(Enumerable.Range(0, 60).Select(_ => known.SignIn(Ann, Wrong)));

        Assert.Equal(5, responses.Count(response => response.StatusCode == HttpStatusCode.OK));
    }

    [Fact]
    public async Task AKnownBrowser_WaitsFifteenMinutes()
    {
        var known = await KnownBrowserFor(Ann);
        await FailTimes(known, Ann, 5);

        var refused = await known.SignIn(Ann, Password);
        AssertRefused(refused);
        Assert.Equal(TimeSpan.FromMinutes(15), refused.Headers.RetryAfter?.Delta);

        _api.Time.Advance(TimeSpan.FromMinutes(15) - TimeSpan.FromSeconds(1));
        AssertRefused(await known.SignIn(Ann, Password));

        _api.Time.Advance(TimeSpan.FromSeconds(1));
        AssertSignedIn(await known.SignIn(Ann, Password));
    }

    [Fact]
    public async Task SigningInFromAKnownBrowser_ClearsItsMistakes()
    {
        var known = await KnownBrowserFor(Ann);
        await LockEverywhere(Ann);

        await FailTimes(known, Ann, 4, Elsewhere);
        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
        await FailTimes(known, Ann, 4, Elsewhere);

        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task AKnownBrowsersMistakes_DoNotCountAgainstItsAddressOrTheEmail()
    {
        var known = await KnownBrowserFor(Ann);
        var other = await TestBrowser.OpenAsync(_api);
        await FailTimes(known, Ann, 5, Home);

        for (var i = 0; i < 4; i++)
            Assert.Equal(HttpStatusCode.OK, (await other.SignIn(Ann, Wrong, Home)).StatusCode);
        for (var i = 0; i < 25; i++)
            Assert.Equal(HttpStatusCode.OK, (await other.SignIn($"person{i}@example.com", Wrong, Home)).StatusCode);

        AssertSignedIn(await other.SignIn(Ann, Password, Home));
    }

    [Fact]
    public async Task EachKnownBrowser_HasItsOwnLimit()
    {
        var first = await KnownBrowserFor(Ann);
        var second = await KnownBrowserFor(Ann);
        await LockEverywhere(Ann);

        await FailTimes(first, Ann, 5, Elsewhere);

        AssertRefused(await first.SignIn(Ann, Password, Elsewhere));
        AssertSignedIn(await second.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task AnOldCopyOfTheCookie_CannotUseUpTheNewOnesAttempts()
    {
        var owner = await KnownBrowserFor(Ann);
        var copy = await BrowserWith(owner.KnownCookies);
        AssertSignedIn(await owner.SignIn(Ann, Password));

        await FailTimes(copy, Ann, 5);
        await LockEverywhere(Ann);

        AssertSignedIn(await owner.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task AnotherAccountsCookie_DoesNotCount()
    {
        var bens = await KnownBrowserFor(Ben);

        await LockEverywhere(Ann);

        AssertRefused(await bens.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task AnotherAccountsCookieUnderThisAccountsName_DoesNotCount()
    {
        var annsName = Assert.Single((await KnownBrowserFor(Ann)).KnownCookies).Key;
        var bensValue = Assert.Single((await KnownBrowserFor(Ben)).KnownCookies).Value;
        var forger = await BrowserWith([new(annsName, bensValue)]);

        await LockEverywhere(Ann);

        AssertRefused(await forger.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task ACookieUnderAnotherAccountsName_IsNotReadAtAll()
    {
        // So that renaming one's own cookie doesn't buy a database lookup ahead
        // of the limits, as well as not counting.
        var annsName = Assert.Single((await KnownBrowserFor(Ann)).KnownCookies).Key;
        var bensValue = Assert.Single((await KnownBrowserFor(Ben)).KnownCookies).Value;
        var request = new DefaultHttpContext().Request;
        request.Headers.Cookie = $"{annsName}={bensValue}";

        Assert.Null(_api.Services.GetRequiredService<IKnownBrowsers>().Read(request, Ann.ToUpperInvariant()));
    }

    [Theory]
    [InlineData("nonsense")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    [InlineData("%%%not-base64%%%")]
    [InlineData("tampered")]
    public async Task AMadeUpCookie_GetsTheUsualLimits(string kind)
    {
        var real = Assert.Single((await KnownBrowserFor(Ann)).KnownCookies);
        var middle = real.Value.Length / 2;
        var value = kind == "tampered"
            ? real.Value[..middle] + (real.Value[middle] == 'A' ? 'B' : 'A') + real.Value[(middle + 1)..]
            : kind;
        var forger = await BrowserWith([new(real.Key, value)]);

        Assert.Equal(HttpStatusCode.OK, (await forger.SignIn(Ann, Wrong)).StatusCode);
        await LockEverywhere(Ann);
        AssertRefused(await forger.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task TheCookie_LastsAYear()
    {
        var known = await KnownBrowserFor(Ann);
        var copy = await BrowserWith(known.KnownCookies);

        _api.Time.Advance(TimeSpan.FromDays(364));
        await LockEverywhere(Ann);
        Assert.Equal(HttpStatusCode.OK, (await copy.SignIn(Ann, Wrong, Elsewhere)).StatusCode);

        _api.Time.Advance(TimeSpan.FromDays(1));
        await LockEverywhere(Ann);
        AssertRefused(await copy.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task SigningInAgain_StartsTheYearAgain()
    {
        var known = await KnownBrowserFor(Ann);
        _api.Time.Advance(TimeSpan.FromDays(300));
        AssertSignedIn(await known.SignIn(Ann, Password));

        _api.Time.Advance(TimeSpan.FromDays(300));
        await LockEverywhere(Ann);

        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task ChangingThePassword_ForgetsTheBrowser()
    {
        var known = await KnownBrowserFor(Ann);
        const string newPassword = "Different!2Password";
        await WithUsers(async users =>
            Assert.True((await users.ChangePasswordAsync((await users.FindByEmailAsync(Ann))!, Password, newPassword)).Succeeded));

        await LockEverywhere(Ann);

        AssertRefused(await known.SignIn(Ann, newPassword, Elsewhere));
    }

    [Fact]
    public async Task ChangingTheEmail_ForgetsTheBrowser_EvenIfItIsChangedBack()
    {
        var known = await KnownBrowserFor(Ann);
        await WithUsers(async users =>
        {
            var user = (await users.FindByEmailAsync(Ann))!;
            Assert.True((await users.SetEmailAsync(user, "new@example.com")).Succeeded);
            Assert.True((await users.SetEmailAsync(user, Ann)).Succeeded);
        });

        await LockEverywhere(Ann);

        AssertRefused(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task ANewAccountWithTheSameEmail_DoesNotKnowTheOldOnesBrowsers()
    {
        var known = await KnownBrowserFor(Ann);
        await WithUsers(async users =>
            Assert.True((await users.DeleteAsync((await users.FindByEmailAsync(Ann))!)).Succeeded));
        await _api.CreateUser(Ann, Password);

        await LockEverywhere(Ann);

        AssertRefused(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task ChangingTheDisplayName_KeepsTheBrowserKnown()
    {
        var known = await KnownBrowserFor(Ann);
        await using (var scope = _api.Services.CreateAsyncScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(Ann);
            await scope.ServiceProvider.GetRequiredService<IProfileService>().UpdateProfile(
                new UpdateProfileRequest { DisplayName = "Annie" }, user!.Id, CancellationToken.None);
        }

        await LockEverywhere(Ann);

        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task TheCookie_DoesNotSignAnyoneInByItself()
    {
        var known = await KnownBrowserFor(Ann);
        var authorize = "/connect/authorize?client_id=react-client&response_type=code&scope=openid"
            + $"&redirect_uri={Uri.EscapeDataString($"{TestApi.Spa}/auth/callback")}"
            + $"&code_challenge={new string('a', 43)}&code_challenge_method=S256";

        var response = await known.Get(authorize);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("/login", response.Headers.Location!.OriginalString);
        Assert.DoesNotContain("code=", response.Headers.Location.Query.Replace("%3D", "="));
    }

    [Fact]
    public async Task LoggingOut_KeepsTheBrowserKnown()
    {
        var known = await KnownBrowserFor(Ann);

        await known.Get("/connect/logout");
        await LockEverywhere(Ann);

        AssertSignedIn(await known.SignIn(Ann, Password, Elsewhere));
    }

    [Fact]
    public async Task OneBrowser_CanBeKnownToTwoAccounts()
    {
        var shared = await KnownBrowserFor(Ann);
        AssertSignedIn(await shared.SignIn(Ben, Password));

        await LockEverywhere(Ann);
        await LockEverywhere(Ben);

        AssertSignedIn(await shared.SignIn(Ann, Password, Elsewhere));
        AssertSignedIn(await shared.SignIn(Ben, Password, Elsewhere));
    }

    [Fact]
    public async Task OneBrowser_KeepsTheTenLatestAccountsSoItsHeadersStaySmall()
    {
        var shared = await TestBrowser.OpenAsync(_api);
        for (var i = 0; i < 10; i++)
        {
            await _api.CreateUser($"person{i}@example.com", Password);
            AssertSignedIn(await shared.SignIn($"person{i}@example.com", Password));
        }
        var oldest = shared.KnownCookies[0].Key;
        var second = shared.KnownCookies[1].Key;

        AssertSignedIn(await shared.SignIn(Ann, Password));

        var kept = shared.KnownCookies.Select(cookie => cookie.Key).ToList();
        Assert.Equal(10, kept.Count);
        Assert.DoesNotContain(oldest, kept);
        Assert.Contains(second, kept);
    }

    private async Task<TestBrowser> KnownBrowserFor(string email)
    {
        var browser = await TestBrowser.OpenAsync(_api);
        AssertSignedIn(await browser.SignIn(email, Password, "192.0.2.1"));
        return browser;
    }

    private async Task<TestBrowser> BrowserWith(IEnumerable<KeyValuePair<string, string>> cookies)
    {
        var browser = await TestBrowser.OpenAsync(_api);
        foreach (var (name, value) in cookies) browser.SetCookie(name, value);
        return browser;
    }

    /// <summary>As an attacker would: ten addresses, five guesses each.</summary>
    private async Task LockEverywhere(string email)
    {
        var attacker = await TestBrowser.OpenAsync(_api);
        for (var i = 0; i < 50; i++) await attacker.SignIn(email, Wrong, $"10.9.0.{i % 10 + 1}");
    }

    private static async Task FailTimes(TestBrowser browser, string email, int times, string from = Home)
    {
        for (var i = 0; i < times; i++) await browser.SignIn(email, Wrong, from);
    }

    private async Task WithUsers(Func<UserManager<ApplicationUser>, Task> act)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        await act(scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>());
    }

    private async Task<T> WithUsers<T>(Func<UserManager<ApplicationUser>, Task<T>> read)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>());
    }

    private static void AssertSignedIn(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains(response.Headers.GetValues("Set-Cookie"), value => value.Contains("Identity.Application"));
    }

    private static void AssertRefused(HttpResponseMessage response) =>
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
}
