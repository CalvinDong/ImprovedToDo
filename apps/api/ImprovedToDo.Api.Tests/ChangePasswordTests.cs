using System.Net;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// Changing a password from the API's own page, for someone who is signed in. It
// takes the current password, and ends every session, this one too.
public sealed class ChangePasswordTests : IAsyncLifetime
{
    private const string Page = "/change-password";
    private const string Email = "ann@example.com";
    private const string Old = "Strong!1Password";
    private const string New = "Another!2Password";

    private TestApi _api = null!;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync();
        await _api.CreateUser(Email, Old);
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task SignedOut_TheSignInPageComesFirst_AndBringsThemBack()
    {
        var response = await PageForms.Open(_api, Page);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var location = response.Headers.Location!;
        Assert.Equal("/login", location.AbsolutePath);
        Assert.Contains("ReturnUrl=%2Fchange-password", location.Query);
    }

    [Fact]
    public async Task TokensAloneDoNotOpenIt_ItNeedsTheLoginCookie()
    {
        var session = await SignedIn();
        session.LoseLoginCookie();

        var response = await session.Get(Page);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal("/login", response.Headers.Location!.AbsolutePath);
    }

    [Fact]
    public async Task SignedIn_ShowsTheFormAndSaysTheyWillBeSignedOut()
    {
        var session = await SignedIn();

        var response = await session.Get(Page);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync();
        foreach (var field in new[] { "Input.CurrentPassword", "Input.NewPassword", "Input.ConfirmPassword" })
            Assert.Contains($"name=\"{field}\"", html);
        Assert.Contains("signed out of every device", html);
        Assert.Contains($"href=\"{TestApi.Spa}/profile\"", html);
    }

    [Fact]
    public async Task TheCorrectCurrentPassword_ChangesIt_SoTheNewOneSignsInAndTheOldOneDoesNot()
    {
        var session = await SignedIn();

        var response = await Change(session, Old, New);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("password has been changed", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", New)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignInAt("198.51.100.2", Old)).StatusCode);
    }

    [Fact]
    public async Task ItEndsEverySession_OnEveryDevice_ThisOneIncluded()
    {
        var thisDevice = await SignedIn();
        var otherDevice = await SignedIn();
        var thief = otherDevice.Copy();
        Assert.Equal(HttpStatusCode.OK, (await thisDevice.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await otherDevice.CallApi()).StatusCode);

        var response = await Change(thisDevice, Old, New);

        // Straight away, as using the cookie again would have the server reject it and take it away.
        Assert.True(response.Headers.GetValues("Set-Cookie").Any(cookie =>
            cookie.StartsWith(".AspNetCore.Identity.Application=;")), "The login cookie wasn't taken away.");
        Assert.False(thisDevice.HasLoginCookie);

        foreach (var device in new[] { thisDevice, otherDevice, thief })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi()).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await device.Refresh()).StatusCode);
            // Nor does the login cookie get a new code.
            var (authorize, _) = await device.Authorize();
            Assert.DoesNotContain("code=", authorize.Headers.Location?.OriginalString ?? "");
        }
    }

    [Fact]
    public async Task AfterwardsThePageOffersSigningInAgain_AtTheApp()
    {
        var session = await SignedIn();

        var html = await (await Change(session, Old, New)).Content.ReadAsStringAsync();

        Assert.Contains($"href=\"{TestApi.Spa}/login\"", html);
        Assert.DoesNotContain("name=\"Input.NewPassword\"", html);
    }

    [Fact]
    public async Task AWrongCurrentPassword_ChangesNothing_AndLeavesTheSessionAlone()
    {
        var session = await SignedIn();

        var response = await Change(session, "Wrong!1Password", New);

        Assert.Contains("isn't your current password", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.True(session.HasLoginCookie);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SignInAt("198.51.100.2", New)).StatusCode);
        Assert.Empty(_api.Emails.All);
    }

    [Fact]
    public async Task AWeakNewPassword_IsRefused_AndChangesNothing()
    {
        var session = await SignedIn();

        var response = await Change(session, Old, "weak");

        Assert.Contains("Passwords must be at least 8 characters", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old)).StatusCode);
        Assert.Empty(_api.Emails.All);
    }

    [Fact]
    public async Task NewPasswordsThatDontMatch_ChangeNothing()
    {
        var session = await SignedIn();

        var response = await Change(session, Old, New, confirm: "Other!3Password");

        Assert.Contains("passwords don't match", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old)).StatusCode);
    }

    [Fact]
    public async Task ReusingTheCurrentPassword_IsRefused_AndEndsNothing()
    {
        var session = await SignedIn();

        var response = await Change(session, Old, Old);

        Assert.Contains("different from your current one", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Empty(_api.Emails.All);
    }

    [Theory]
    [InlineData("", New)]
    [InlineData(Old, "")]
    public async Task AMissingPassword_ChangesNothing(string current, string newPassword)
    {
        var session = await SignedIn();

        var response = await Change(session, current, newPassword);

        Assert.DoesNotContain("has been changed", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
    }

    [Fact]
    public async Task AVeryLongPassword_IsRefusedWithoutBeingHashed()
    {
        var session = await SignedIn();

        var response = await Change(session, Old, new string('a', 129) + "A1!");

        Assert.DoesNotContain("has been changed", await PageForms.Text(response));
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
    }

    [Fact]
    public async Task FiveWrongCurrentPasswords_AndThenEvenTheRightOneIsRefused_WithHowLongToWait()
    {
        var session = await SignedIn();
        for (var i = 0; i < 5; i++) await Change(session, $"Wrong!{i}Password", New);

        var response = await Change(session, Old, New);

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Contains("Too many attempts", await PageForms.Text(response));
        Assert.NotNull(response.Headers.RetryAfter);
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old)).StatusCode);
    }

    [Fact]
    public async Task TheGuessesCountWithSigningIn_SoThePageIsNotAFreeWayToGuess()
    {
        var session = await SignedIn();
        for (var i = 0; i < 5; i++) await Change(session, $"Wrong!{i}Password", New);

        // The same address, as the throttle counts the account and address together.
        var signIn = await SignInAt(TestApi.DefaultAddress, Old);

        Assert.Equal(HttpStatusCode.TooManyRequests, signIn.StatusCode);
    }

    [Fact]
    public async Task AWeakNewPassword_WithTheRightCurrentOne_IsNotCountedAsAGuess()
    {
        var session = await SignedIn();
        for (var i = 0; i < 8; i++) await Change(session, Old, "weak");

        var response = await Change(session, Old, New);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("password has been changed", await PageForms.Text(response));
    }

    [Fact]
    public async Task ItOnlyEverChangesTheSignedInUsersPassword_WhatTheFormClaimsIsIgnored()
    {
        await _api.CreateUser("bob@example.com", Old);
        var bobsId = await IdOf("bob@example.com");
        var session = await SignedIn();

        await session.SubmitForm(Page, new()
        {
            ["Input.CurrentPassword"] = Old,
            ["Input.NewPassword"] = New,
            ["Input.ConfirmPassword"] = New,
            ["userId"] = bobsId,
            ["Input.UserId"] = bobsId,
            ["Input.Email"] = "bob@example.com"
        });

        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old, "bob@example.com")).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.2", New)).StatusCode);
    }

    [Fact]
    public async Task AFormSentWithoutItsAntiForgeryToken_IsRefused()
    {
        var session = await SignedIn();

        var response = await session.SubmitForm(Page, new()
        {
            ["Input.CurrentPassword"] = Old,
            ["Input.NewPassword"] = New,
            ["Input.ConfirmPassword"] = New
        }, withToken: false);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await SignInAt("198.51.100.1", Old)).StatusCode);
    }

    [Fact]
    public async Task TheOwnerIsToldByEmail_WithTheWayToTakeTheAccountBack_AndNeverThePassword()
    {
        var session = await SignedIn();

        await Change(session, Old, New);

        var email = Assert.Single(_api.Emails.All);
        Assert.Equal(Email, email.To);
        Assert.Contains("was just changed", email.Body);
        Assert.Contains("/forgot-password", email.Body);
        Assert.DoesNotContain(Old, email.Body);
        Assert.DoesNotContain(New, email.Body);
        // Nothing that signs in or changes anything.
        Assert.DoesNotContain("token=", email.Body);
    }

    [Fact]
    public async Task ThePage_HasTheSecurityHeaders_AndNoInlineCode()
    {
        var session = await SignedIn();

        var response = await session.Get(Page);

        Assert.Contains("frame-ancestors 'none'", Assert.Single(response.Headers.GetValues("Content-Security-Policy")));
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
        var html = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("<style", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("style=", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotMatch(@"<script(?![^>]*\bsrc=)", html);
    }

    [Fact]
    public async Task TheProfileInTheApp_ReachesIt_ByWhereItsLinkGoes()
    {
        // The app's "Change password" link is to this address on the API.
        var session = await SignedIn();

        Assert.Equal(HttpStatusCode.OK, (await session.Get("/change-password")).StatusCode);
    }

    private Task<TestSession> SignedIn() => TestSession.SignInAsync(_api, Email, Old);

    private static Task<HttpResponseMessage> Change(TestSession session, string current, string newPassword, string? confirm = null) =>
        session.SubmitForm(Page, new()
        {
            ["Input.CurrentPassword"] = current,
            ["Input.NewPassword"] = newPassword,
            ["Input.ConfirmPassword"] = confirm ?? newPassword
        });

    /// <summary>The sign-in page, from an address of its own so that other tests' attempts don't count.</summary>
    private async Task<HttpResponseMessage> SignInAt(string address, string password, string email = Email) =>
        await (await TestBrowser.OpenAsync(_api)).SignIn(email, password, from: address);

    private async Task<string> IdOf(string email)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email))!.Id;
    }
}
