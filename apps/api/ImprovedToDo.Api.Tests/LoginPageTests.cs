using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// The real login page, posted to as a browser would.
public sealed partial class LoginPageTests : IAsyncLifetime
{
    private const string Email = "ann@example.com";
    private const string Password = "Strong!1Password";
    private const string Home = "203.0.113.7";
    private const string Elsewhere = "198.51.100.9";

    private readonly CountingHasher _hasher = new();
    private TestApi _api = null!;
    private HttpClient _client = null!;
    private string _cookie = "";
    private string _formToken = "";

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync(services =>
            services.AddSingleton<IPasswordHasher<ApplicationUser>>(_hasher));
        await _api.CreateUser(Email, Password);

        _client = _api.Client;
        var form = await _client.GetAsync("/login");
        _cookie = string.Join("; ", form.Headers.GetValues("Set-Cookie").Select(value => value.Split(';')[0]));
        _formToken = FormToken().Match(await form.Content.ReadAsStringAsync()).Groups[1].Value;
        _hasher.Reset();
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task TheCorrectPassword_SignsIn()
    {
        var response = await SignIn(Email, Password);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains(response.Headers.GetValues("Set-Cookie"), value => value.Contains("Identity.Application"));
    }

    [Fact]
    public async Task AfterFiveWrongPasswords_EvenTheRightOneIsRefused()
    {
        await Fail(Email, times: 5);

        var response = await SignIn(Email, Password);

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie")
            && response.Headers.GetValues("Set-Cookie").Any(value => value.Contains("Identity.Application")));
    }

    [Fact]
    public async Task AfterFourWrongPasswords_TheRightOneSignsIn()
    {
        await Fail(Email, times: 4);

        Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password)).StatusCode);
    }

    [Fact]
    public async Task TheRefusal_SaysHowLongToWait()
    {
        await Fail(Email, times: 5);

        var response = await SignIn(Email, Password);

        Assert.Contains(
            "Too many sign-in attempts. Try again in 15 minutes.",
            await response.Content.ReadAsStringAsync());
        Assert.Equal(TimeSpan.FromMinutes(15), response.Headers.RetryAfter?.Delta);
    }

    [Fact]
    public async Task InTheLastMinute_TheRefusalSaysOneMinute()
    {
        await Fail(Email, times: 5);
        _api.Time.Advance(TimeSpan.FromMinutes(14.5));

        var response = await SignIn(Email, Password);

        Assert.Contains("Try again in 1 minute.", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task TheRefusal_KeepsWhereTheUserWasGoing()
    {
        await Fail(Email, times: 5);

        var response = await SignIn(Email, Password, returnUrl: "/connect/authorize");

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Contains("value=\"/connect/authorize\"", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OnceTheWaitIsOver_TheRightPasswordSignsIn()
    {
        await Fail(Email, times: 5);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignIn(Email, Password)).StatusCode);

        _api.Time.Advance(TimeSpan.FromMinutes(15));

        Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password)).StatusCode);
    }

    [Fact]
    public async Task GuessesSentAtOnce_HaveOnlyFivePasswordsChecked()
    {
        var responses = await Task.WhenAll(Enumerable.Range(0, 60).Select(i => SignIn(Email, $"Wrong!{i}")));

        Assert.Equal(5, _hasher.Work);
        Assert.Equal(55, responses.Count(x => x.StatusCode == HttpStatusCode.TooManyRequests));
    }

    [Fact]
    public async Task ChangingTheEmailsCapitals_DoesNotGetMoreAttempts()
    {
        foreach (var email in new[] { "ann@example.com", "ANN@example.com", "Ann@Example.com", "aNn@example.com", "ann@EXAMPLE.COM" })
            await SignIn(email, "Wrong!1");

        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignIn("anN@example.com", Password)).StatusCode);
    }

    [Fact]
    public async Task GuessingFromOneAddress_LeavesTheOwnerFreeToSignInFromAnother()
    {
        await Fail(Email, times: 80);

        Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password, from: Elsewhere)).StatusCode);
    }

    [Fact]
    public async Task OnePasswordTriedOnManyEmails_StopsAtThirty()
    {
        for (var i = 0; i < 30; i++)
            Assert.Equal(HttpStatusCode.OK, (await SignIn($"person{i}@example.com", "Password1!")).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignIn("person30@example.com", "Password1!")).StatusCode);
    }

    [Fact]
    public async Task OneEmailGuessedFromManyAddresses_StopsAtFifty()
    {
        for (var i = 0; i < 50; i++)
            Assert.Equal(HttpStatusCode.OK, (await SignIn(Email, "Wrong!1", from: $"10.0.0.{i + 1}")).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignIn(Email, Password, from: Elsewhere)).StatusCode);
    }

    [Fact]
    public async Task SigningInOverAndOver_IsNeverRefused()
    {
        for (var i = 0; i < 60; i++)
            Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password)).StatusCode);
    }

    [Fact]
    public async Task SigningIn_ClearsEarlierMistakes()
    {
        await Fail(Email, times: 4);
        await SignIn(Email, Password);
        await Fail(Email, times: 4);

        Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password)).StatusCode);
    }

    [Fact]
    public async Task AnUnknownEmail_TakesTheSameWorkAsAWrongPassword()
    {
        await SignIn(Email, "Wrong!1");
        var known = (_hasher.Work, _hasher.Verifications);
        _hasher.Reset();

        await SignIn("nobody@example.com", "Wrong!1");

        // The same operation, not just as much: on a busy server hashing took
        // 8 ms longer than verifying, which showed who had an account.
        Assert.Equal((1, 1), known);
        Assert.Equal(known, (_hasher.Work, _hasher.Verifications));
    }

    [Fact]
    public async Task AnUnknownEmail_IsRefusedInTheSameWayAsAKnownOne()
    {
        await Fail(Email, times: 5);
        await Fail("nobody@example.com", times: 5, from: Elsewhere);

        var known = await SignIn(Email, "Wrong!1");
        var unknown = await SignIn("nobody@example.com", "Wrong!1", from: Elsewhere);

        Assert.Equal(HttpStatusCode.TooManyRequests, known.StatusCode);
        Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(known.Headers.RetryAfter, unknown.Headers.RetryAfter);
        Assert.Equal(await ErrorShown(known), await ErrorShown(unknown));
    }

    [Theory]
    [InlineData("", "Wrong!1")]
    [InlineData(Email, "")]
    public async Task AnEmptyField_IsNotCountedAsAGuess(string email, string password)
    {
        for (var i = 0; i < 40; i++)
            Assert.Equal(HttpStatusCode.OK, (await SignIn(email, password)).StatusCode);

        Assert.Equal(HttpStatusCode.Redirect, (await SignIn(Email, Password)).StatusCode);
    }

    [Fact]
    public async Task TheLoginForm_StillOpensWhileBlocked()
    {
        await Fail(Email, times: 5);

        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync("/login")).StatusCode);
    }

    private async Task Fail(string email, int times, string from = Home)
    {
        for (var i = 0; i < times; i++) await SignIn(email, $"Wrong!{i}", from);
    }

    private Task<HttpResponseMessage> SignIn(string email, string password, string from = Home, string? returnUrl = null)
    {
        var fields = new Dictionary<string, string>
        {
            ["Input.Email"] = email,
            ["Input.Password"] = password,
            ["__RequestVerificationToken"] = _formToken
        };
        if (returnUrl is not null) fields["returnUrl"] = returnUrl;

        var request = new HttpRequestMessage(HttpMethod.Post, "/login") { Content = new FormUrlEncodedContent(fields) };
        request.Headers.Add("Cookie", _cookie);
        request.Headers.Add(TestApi.ClientAddressHeader, from);
        return _client.SendAsync(request);
    }

    private static async Task<string> ErrorShown(HttpResponseMessage response) =>
        ErrorText().Match(await response.Content.ReadAsStringAsync()).Groups[1].Value;

    [GeneratedRegex("__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)")]
    private static partial Regex FormToken();

    [GeneratedRegex("<div class=\"error\">([^<]+)")]
    private static partial Regex ErrorText();

    /// <summary>The real hasher, counting the slow work it's asked to do.</summary>
    private sealed class CountingHasher : PasswordHasher<ApplicationUser>
    {
        private int _work;
        private int _verifications;

        public int Work => _work;

        public int Verifications => _verifications;

        public void Reset() => (_work, _verifications) = (0, 0);

        public override string HashPassword(ApplicationUser user, string password)
        {
            Interlocked.Increment(ref _work);
            return base.HashPassword(user, password);
        }

        public override PasswordVerificationResult VerifyHashedPassword(
            ApplicationUser user,
            string hashedPassword,
            string providedPassword)
        {
            Interlocked.Increment(ref _work);
            Interlocked.Increment(ref _verifications);
            return base.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }
    }
}
