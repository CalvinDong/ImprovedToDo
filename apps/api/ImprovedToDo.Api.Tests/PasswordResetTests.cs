using System.Net;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// A forgotten password is replaced through a link emailed to the address.
public sealed class PasswordResetTests : IAsyncLifetime
{
    private const string Old = "Strong!1Password";
    private const string New = "Another!2Password";
    private TestApi _api = null!;

    public async Task InitializeAsync() => _api = await TestApi.StartAsync();

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task ForAnAccount_TheOwnerIsEmailedALinkToChooseANewPassword()
    {
        await _api.CreateUser("ann@example.com", Old);

        var response = await Forgot("ann@example.com");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("ann@example.com", email.To);
        var link = CapturedEmails.LinkTo(email, "/reset-password");
        Assert.Equal((await Find("ann@example.com")).Id, CapturedEmails.Query(link, "userId"));
    }

    [Fact]
    public async Task ForAnAddressNoOneHas_NothingIsSent_AndTheAnswerIsTheSame()
    {
        await _api.CreateUser("ann@example.com", Old);

        var known = await Forgot("ann@example.com");
        var unknown = await Forgot("nobody@example.com");

        Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
        Assert.Equal("ann@example.com", Assert.Single(_api.Emails.All).To);
    }

    [Fact]
    public async Task ForAnUnconfirmedAccount_ItIsAConfirmationLink_NotAResetLink()
    {
        await _api.CreateUser("ann@example.com", Old, confirmed: false);

        await Forgot("ann@example.com");

        var email = Assert.Single(_api.Emails.All);
        Assert.Contains("/confirm-email", email.Body);
        Assert.DoesNotContain("/reset-password", email.Body);
    }

    [Fact]
    public async Task TheLink_ChoosesANewPassword_ThatReplacesTheOldOne()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");

        var done = await Reset(link, New);

        Assert.Contains("password has been changed", await PageForms.Text(done));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", New)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignIn("ann@example.com", Old)).StatusCode);
    }

    [Fact]
    public async Task OpeningTheLink_ShowsTheForm_AndDoesNotUseTheLinkUp()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");

        var first = await PageForms.Open(_api, link.PathAndQuery);
        var second = await PageForms.Open(_api, link.PathAndQuery);

        Assert.Contains("Choose a new password", await PageForms.Text(first));
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Contains("Change password", await second.Content.ReadAsStringAsync());
        Assert.Contains("password has been changed", await PageForms.Text(await Reset(link, New)));
    }

    [Fact]
    public async Task TheLink_WorksOnce()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");
        await Reset(link, New);

        var again = await Reset(link, "Third!3Password");

        Assert.Contains("no longer valid", await PageForms.Text(again));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", New)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignIn("ann@example.com", "Third!3Password")).StatusCode);
    }

    [Fact]
    public async Task AWeakPassword_IsRefused_LeavesThePasswordAndKeepsTheLinkUsable()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");

        var weak = await Reset(link, "weak");

        Assert.Contains("Passwords must be at least 8 characters", await PageForms.Text(weak));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", Old)).StatusCode);

        var corrected = await Reset(link, New);
        Assert.Contains("password has been changed", await PageForms.Text(corrected));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", New)).StatusCode);
    }

    [Fact]
    public async Task PasswordsThatDontMatch_ChangeNothing()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");

        var response = await Reset(link, New, confirm: "Other!3Password");

        Assert.Contains("passwords don't match", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", Old)).StatusCode);
    }

    [Fact]
    public async Task ALinkThatWasChanged_ChangesNothing()
    {
        await _api.CreateUser("ann@example.com", Old);
        var link = await RequestLink("ann@example.com");
        var token = CapturedEmails.Query(link, "token");

        var response = await Reset(link, New, token: token[..^2] + (token.EndsWith("AA") ? "BB" : "AA"));

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", Old)).StatusCode);
    }

    [Fact]
    public async Task ALinkForSomeoneElse_ChangesNobodysPassword()
    {
        await _api.CreateUser("ann@example.com", Old);
        await _api.CreateUser("bob@example.com", Old);
        var anns = await RequestLink("ann@example.com");
        var bob = await Find("bob@example.com");

        // Ann's token, with Bob's id.
        var response = await Reset(anns, New, userId: bob.Id);

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("bob@example.com", Old)).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", Old)).StatusCode);
    }

    [Theory]
    [InlineData("", "")]
    [InlineData("nobody", "abc")]
    [InlineData("nobody", "!!!not-base64!!!")]
    public async Task ALinkThatIsMadeUp_ChangesNothing_AndIsNotAnError(string userId, string token)
    {
        var response = await PageForms.Submit(_api, "/reset-password", new()
        {
            ["userId"] = userId,
            ["token"] = token,
            ["Input.Password"] = New,
            ["Input.ConfirmPassword"] = New
        }, tokenFrom: "/forgot-password");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no longer valid", await PageForms.Text(response));
    }

    [Fact]
    public async Task AnEmailConfirmationLink_CantResetAPassword()
    {
        await _api.CreateUser("ann@example.com", Old, confirmed: false);
        var user = await Find("ann@example.com");
        string token;
        await using (var scope = _api.Services.CreateAsyncScope())
            token = AuthLinks.Encode(await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>()
                .GenerateEmailConfirmationTokenAsync(user));

        var response = await PageForms.Submit(_api, "/reset-password", new()
        {
            ["userId"] = user.Id,
            ["token"] = token,
            ["Input.Password"] = New,
            ["Input.ConfirmPassword"] = New
        }, tokenFrom: "/forgot-password");

        Assert.Contains("no longer valid", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await SignIn("ann@example.com", New)).StatusCode);
    }

    [Fact]
    public async Task ResettingTheOldPassword_EndsEverySession_SoAThiefWithATokenIsOut()
    {
        await _api.CreateUser("ann@example.com", Old);
        var session = await TestSession.SignInAsync(_api, "ann@example.com", Old);
        var thief = session.Copy();
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        var link = await RequestLink("ann@example.com");

        await Reset(link, New);

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await thief.Refresh()).StatusCode);
        // The login cookie too, so the thief can't ask for new tokens with it.
        var (authorize, _) = await thief.Authorize();
        Assert.DoesNotContain("code=", authorize.Headers.Location?.OriginalString ?? "");
    }

    [Fact]
    public async Task AReset_ConfirmsTheAddress_AsItProvedTheOwnerReadTheEmail()
    {
        await _api.CreateUser("ann@example.com", Old, confirmed: false);
        var user = await Find("ann@example.com");
        string token;
        await using (var scope = _api.Services.CreateAsyncScope())
            token = await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>()
                .GeneratePasswordResetTokenAsync(user);

        await PageForms.Submit(_api, "/reset-password", new()
        {
            ["userId"] = user.Id,
            ["token"] = AuthLinks.Encode(token),
            ["Input.Password"] = New,
            ["Input.ConfirmPassword"] = New
        }, tokenFrom: "/forgot-password");

        Assert.True((await Find("ann@example.com")).EmailConfirmed);
        Assert.Equal(HttpStatusCode.Redirect, (await SignIn("ann@example.com", New)).StatusCode);
    }

    [Fact]
    public async Task TheLinkInTheEmail_IsToTheConfiguredSite_WhateverHostTheRequestClaimed()
    {
        await _api.CreateUser("ann@example.com", Old);

        await PageForms.Submit(_api, "/forgot-password", new() { ["Input.Email"] = "ann@example.com" }, host: "evil.example");

        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("localhost", CapturedEmails.LinkTo(email, "/reset-password").Host);
        Assert.DoesNotContain("evil.example", email.Body);
    }

    [Fact]
    public async Task OneAddress_IsEmailedAtMostThreeResetsAnHour_FromAnywhere_WithoutAnyoneSeeingIt()
    {
        await _api.CreateUser("ann@example.com", Old);

        var answers = new List<string>();
        for (var i = 0; i < 6; i++)
            answers.Add(await (await Forgot("ann@example.com", from: $"198.51.100.{i + 1}")).Content.ReadAsStringAsync());

        Assert.Equal(3, _api.Emails.To("ann@example.com").Count);
        Assert.Single(answers.Distinct());

        _api.Time.Advance(TimeSpan.FromHours(1));
        await Forgot("ann@example.com", from: "198.51.100.99");
        Assert.Equal(4, _api.Emails.To("ann@example.com").Count);
    }

    [Fact]
    public async Task OneAddressOfTheRequester_CanAskTenTimesAnHour_ForAnyAddresses()
    {
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.OK, (await Forgot($"person{i}@example.com")).StatusCode);

        var refused = await Forgot("one-more@example.com");

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.NotNull(refused.Headers.RetryAfter);
        Assert.Equal(HttpStatusCode.OK, (await Forgot("ann@example.com", from: "198.51.100.9")).StatusCode);
    }

    [Fact]
    public async Task OpeningTheForms_IsNotCounted()
    {
        for (var i = 0; i < 30; i++)
        {
            Assert.Equal(HttpStatusCode.OK, (await PageForms.Open(_api, "/forgot-password")).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await PageForms.Open(_api, "/resend-confirmation")).StatusCode);
        }

        Assert.Equal(HttpStatusCode.OK, (await Forgot("ann@example.com")).StatusCode);
    }

    private Task<HttpResponseMessage> Forgot(string email, string from = TestApi.DefaultAddress) =>
        PageForms.Submit(_api, "/forgot-password", new() { ["Input.Email"] = email }, from);

    private async Task<Uri> RequestLink(string email)
    {
        _api.Emails.Clear();
        await Forgot(email, from: $"198.51.100.{Random.Shared.Next(1, 250)}");
        var link = CapturedEmails.LinkTo(_api.Emails.To(email).Single(), "/reset-password");
        _api.Emails.Clear();
        return link;
    }

    /// <summary>Opens the link as the person does, then sends the form it shows.</summary>
    private async Task<HttpResponseMessage> Reset(
        Uri link, string password, string? confirm = null, string? userId = null, string? token = null) =>
        await PageForms.Submit(_api, link.PathAndQuery, new()
        {
            ["userId"] = userId ?? CapturedEmails.Query(link, "userId"),
            ["token"] = token ?? CapturedEmails.Query(link, "token"),
            ["Input.Password"] = password,
            ["Input.ConfirmPassword"] = confirm ?? password
        });

    private async Task<HttpResponseMessage> SignIn(string email, string password) =>
        await (await TestBrowser.OpenAsync(_api)).SignIn(email, password, from: $"198.51.100.{Random.Shared.Next(1, 250)}");

    private async Task<ApplicationUser> Find(string email)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email))!;
    }
}
