using System.Net;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// An account can't sign in until its owner has opened the link emailed to the address.
public sealed class EmailConfirmationTests : IAsyncLifetime
{
    private const string Password = "Strong!1Password";
    private TestApi _api = null!;

    public async Task InitializeAsync() => _api = await TestApi.StartAsync();

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task TheLinkInTheEmail_ConfirmsTheAddress()
    {
        var link = await SignUpAndGetLink("ann@example.com");

        var response = await PageForms.Open(_api, link.PathAndQuery);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Your email is confirmed", await PageForms.Text(response));
        Assert.True((await Find("ann@example.com")).EmailConfirmed);
    }

    [Fact]
    public async Task TheConfirmationPage_SendsThePersonOnToTheApp()
    {
        var link = await SignUpAndGetLink("ann@example.com");

        var html = await (await PageForms.Open(_api, link.PathAndQuery)).Content.ReadAsStringAsync();

        Assert.Contains($"href=\"{TestApi.Spa}/login\"", html);
    }

    [Fact]
    public async Task OpeningTheLinkTwice_StillWorks_AsMailProgramsOpenLinksToCheckThem()
    {
        var link = await SignUpAndGetLink("ann@example.com");

        await PageForms.Open(_api, link.PathAndQuery);
        var second = await PageForms.Open(_api, link.PathAndQuery);

        Assert.Contains("Your email is confirmed", await PageForms.Text(second));
        Assert.True((await Find("ann@example.com")).EmailConfirmed);
    }

    [Fact]
    public async Task ALinkThatWasChanged_ConfirmsNothing()
    {
        var link = await SignUpAndGetLink("ann@example.com");
        var token = CapturedEmails.Query(link, "token");
        var changed = token[..^2] + (token.EndsWith("AA") ? "BB" : "AA");

        var response = await PageForms.Open(_api, $"/confirm-email?userId={Query(link, "userId")}&token={changed}");

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.False((await Find("ann@example.com")).EmailConfirmed);
    }

    [Fact]
    public async Task ALinkForSomeoneElse_ConfirmsNobody()
    {
        var anns = await SignUpAndGetLink("ann@example.com");
        await SignUpAndGetLink("bob@example.com");
        var bob = await Find("bob@example.com");

        var response = await PageForms.Open(_api, $"/confirm-email?userId={bob.Id}&token={Query(anns, "token")}");

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.False((await Find("bob@example.com")).EmailConfirmed);
        Assert.False((await Find("ann@example.com")).EmailConfirmed);
    }

    [Theory]
    [InlineData("/confirm-email")]
    [InlineData("/confirm-email?userId=nobody&token=abc")]
    [InlineData("/confirm-email?userId=nobody&token=!!!not-base64!!!")]
    [InlineData("/confirm-email?userId=&token=")]
    public async Task ALinkThatIsMadeUp_SaysItIsNoLongerValid_NotAnError(string path)
    {
        var response = await PageForms.Open(_api, path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no longer valid", await PageForms.Text(response));
    }

    [Fact]
    public async Task APasswordResetLink_DoesNotConfirmAnAddress()
    {
        await SignUpAndGetLink("ann@example.com");
        var user = await Find("ann@example.com");
        string token;
        await using (var scope = _api.Services.CreateAsyncScope())
            token = AuthLinks.Encode(await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>()
                .GeneratePasswordResetTokenAsync(user));

        var response = await PageForms.Open(_api, $"/confirm-email?userId={user.Id}&token={token}");

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.False((await Find("ann@example.com")).EmailConfirmed);
    }

    [Fact]
    public async Task BeforeConfirming_TheRightPasswordDoesNotSignIn()
    {
        await _api.CreateUser("ann@example.com", Password, confirmed: false);
        var browser = await TestBrowser.OpenAsync(_api);

        var response = await browser.SignIn("ann@example.com", Password);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("Confirm your email to sign in", html);
        Assert.Contains("href=\"/resend-confirmation\"", html);
        Assert.False(response.Headers.TryGetValues("Set-Cookie", out var cookies)
            && cookies.Any(cookie => cookie.StartsWith(".AspNetCore.Identity.Application")));
    }

    [Fact]
    public async Task AfterConfirming_TheSamePasswordSignsIn()
    {
        var link = await SignUpAndGetLink("ann@example.com");
        var browser = await TestBrowser.OpenAsync(_api);
        Assert.Equal(HttpStatusCode.OK, (await browser.SignIn("ann@example.com", Password)).StatusCode);

        await PageForms.Open(_api, link.PathAndQuery);
        var response = await browser.SignIn("ann@example.com", Password);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains(response.Headers.GetValues("Set-Cookie"), cookie => cookie.StartsWith(".AspNetCore.Identity.Application"));
    }

    [Fact]
    public async Task AWrongPassword_ForAnUnconfirmedAccount_IsRefusedLikeAnyOther_SoTheGateDoesNotShowWhoHasOne()
    {
        await _api.CreateUser("ann@example.com", Password, confirmed: false);
        var browser = await TestBrowser.OpenAsync(_api);

        var unconfirmed = await browser.SignIn("ann@example.com", "Wrong!1Password");
        var unknown = await browser.SignIn("nobody@example.com", "Wrong!1Password");

        Assert.Equal(unknown.StatusCode, unconfirmed.StatusCode);
        Assert.Contains("Invalid email or password.", await unconfirmed.Content.ReadAsStringAsync());
        Assert.DoesNotContain("Confirm your email", await unconfirmed.Content.ReadAsStringAsync());
        Assert.Equal(await PageForms.Text(unknown), await PageForms.Text(unconfirmed));
    }

    [Fact]
    public async Task Resending_ToAnUnconfirmedAccount_SendsALinkThatWorks()
    {
        await SignUpAndGetLink("ann@example.com");

        var response = await Resend("ann@example.com");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("ann@example.com", email.To);
        var link = CapturedEmails.LinkTo(email, "/confirm-email");
        await PageForms.Open(_api, link.PathAndQuery);
        Assert.True((await Find("ann@example.com")).EmailConfirmed);
    }

    [Fact]
    public async Task Resending_ToAConfirmedAccount_SaysSoByEmailAndGivesNoLink()
    {
        await _api.CreateUser("ann@example.com", Password);

        await Resend("ann@example.com");

        var email = Assert.Single(_api.Emails.All);
        Assert.Contains("already has an account", email.Body);
        Assert.DoesNotContain("/confirm-email", email.Body);
    }

    [Fact]
    public async Task Resending_ToAnAddressNoOneHas_SendsNothing_AndAnswersLikeTheOthers()
    {
        await _api.CreateUser("ann@example.com", Password, confirmed: false);

        var known = await Resend("ann@example.com");
        var unknown = await Resend("nobody@example.com");

        Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
        Assert.Equal("ann@example.com", Assert.Single(_api.Emails.All).To);
    }

    [Fact]
    public async Task Resending_IsLimitedToThreeEmailsAnHourToOneAddress_FromAnywhere()
    {
        // Signing up sent the first of the three.
        await _api.CreateUser("ann@example.com", Password, confirmed: false);

        for (var i = 0; i < 6; i++) await Resend("ann@example.com", from: $"198.51.100.{i + 1}");

        Assert.Equal(2, _api.Emails.To("ann@example.com").Count);

        _api.Time.Advance(TimeSpan.FromHours(1));
        await Resend("ann@example.com", from: "198.51.100.99");
        Assert.Equal(3, _api.Emails.To("ann@example.com").Count);
    }

    [Fact]
    public async Task Resending_IsLimitedToTenRequestsAnHourFromOneAddress_ForAnyAddresses()
    {
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.OK, (await Resend($"person{i}@example.com")).StatusCode);

        var refused = await Resend("one-more@example.com");

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.NotNull(refused.Headers.RetryAfter);
    }

    private async Task<Uri> SignUpAndGetLink(string email)
    {
        _api.Emails.Clear();
        var response = await PageForms.Submit(_api, "/register", new()
        {
            ["Input.Email"] = email,
            ["Input.Password"] = Password,
            ["Input.ConfirmPassword"] = Password
        }, from: $"198.51.100.{Random.Shared.Next(1, 250)}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var link = CapturedEmails.LinkTo(_api.Emails.To(email).Single(), "/confirm-email");
        _api.Emails.Clear();
        return link;
    }

    private Task<HttpResponseMessage> Resend(string email, string from = TestApi.DefaultAddress) =>
        PageForms.Submit(_api, "/resend-confirmation", new() { ["Input.Email"] = email }, from);

    private static string Query(Uri link, string name) => Uri.EscapeDataString(CapturedEmails.Query(link, name));

    private async Task<ApplicationUser> Find(string email)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email))!;
    }
}
