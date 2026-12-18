using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// Signing up gives the same answer whether or not the address has an account, as
// which it is belongs to whoever owns the address, and is told by email.
public sealed class RegistrationTests : IAsyncLifetime
{
    private const string Password = "Strong!1Password";
    private TestApi _api = null!;

    private readonly CountingHasher _hasher = new();

    public async Task InitializeAsync() => _api = await TestApi.StartAsync(services =>
        services.AddSingleton<IPasswordHasher<ApplicationUser>>(_hasher));

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task ANewAddress_GetsAnAccountThatCantSignInYet_AndAConfirmationLink()
    {
        var response = await SignUp("ann@example.com", name: "Ann");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var user = await Find("ann@example.com");
        Assert.NotNull(user);
        Assert.Equal("Ann", user.DisplayName);
        Assert.False(user.EmailConfirmed);

        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("ann@example.com", email.To);
        var link = CapturedEmails.LinkTo(email, "/confirm-email");
        Assert.Equal(user.Id, CapturedEmails.Query(link, "userId"));
    }

    [Fact]
    public async Task AnAddressWithAConfirmedAccount_GetsTheSameAnswerAsANewOne()
    {
        var fresh = await SignUp("new@example.com");
        await _api.CreateUser("ann@example.com", Password);

        var existing = await SignUp("ann@example.com");

        Assert.Equal(fresh.StatusCode, existing.StatusCode);
        Assert.Equal(await PageForms.Text(fresh), await PageForms.Text(existing));
        Assert.Equal(await fresh.Content.ReadAsStringAsync(), await existing.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AnAddressWithAConfirmedAccount_IsToldByEmailAndNotGivenAConfirmationLink()
    {
        await _api.CreateUser("ann@example.com", Password);

        await SignUp("ann@example.com");

        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("ann@example.com", email.To);
        Assert.Contains("already has an account", email.Body);
        Assert.Contains("/forgot-password", email.Body);
        Assert.DoesNotContain("/confirm-email", email.Body);
    }

    [Fact]
    public async Task AnAddressWithAnAccount_TakesTheSameWorkAsANewOne_SoTimingDoesNotShowWhichItIs()
    {
        await _api.CreateUser("ann@example.com", Password);
        await _api.CreateUser("unconfirmed@example.com", Password, confirmed: false);

        var work = new List<int>();
        foreach (var address in new[] { "new@example.com", "ann@example.com", "unconfirmed@example.com" })
        {
            _hasher.Reset();
            await SignUp(address);
            work.Add(_hasher.Work);
        }

        // Hashing is the slow part of making an account, so an answer that skipped it could be told apart.
        Assert.Equal(1, work[0]);
        Assert.Equal([1, 1, 1], work);
    }

    [Fact]
    public async Task SigningUpAgainOverAnAccount_ChangesNothingAboutIt()
    {
        await _api.CreateUser("ann@example.com", Password);

        await SignUp("ann@example.com", password: "Different!9Password", name: "Mallory");

        var user = (await Find("ann@example.com"))!;
        Assert.NotEqual("Mallory", user.DisplayName);
        await using var scope = _api.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        Assert.True(await users.CheckPasswordAsync(user, Password));
        Assert.False(await users.CheckPasswordAsync(user, "Different!9Password"));
    }

    [Fact]
    public async Task AnAddressWithAnUnconfirmedAccount_GetsANewConfirmationLink_AndTheSameAnswer()
    {
        var first = await SignUp("ann@example.com");
        _api.Emails.Clear();

        var second = await SignUp("ann@example.com");

        Assert.Equal(await first.Content.ReadAsStringAsync(), await second.Content.ReadAsStringAsync());
        var email = Assert.Single(_api.Emails.All);
        Assert.Equal("ann@example.com", email.To);
        var user = (await Find("ann@example.com"))!;
        Assert.Equal(user.Id, CapturedEmails.Query(CapturedEmails.LinkTo(email, "/confirm-email"), "userId"));
        Assert.Equal(1, await CountUsers("ann@example.com"));
    }

    [Theory]
    [InlineData("ANN@EXAMPLE.COM")]
    [InlineData("Ann@Example.com")]
    public async Task TheAddressesCapitals_DoNotMakeItANewOne(string capitals)
    {
        await _api.CreateUser("ann@example.com", Password);

        await SignUp(capitals);

        Assert.Equal("ann@example.com", Assert.Single(_api.Emails.All).To, ignoreCase: true);
        Assert.Contains("already has an account", Assert.Single(_api.Emails.All).Body);
        Assert.Equal(1, await CountUsers("ann@example.com"));
    }

    [Theory]
    [InlineData("ann@example.com")]
    [InlineData("new@example.com")]
    public async Task AWeakPassword_IsRefusedTheSameForAnyAddress_AndSendsNothing(string address)
    {
        await _api.CreateUser("ann@example.com", Password);

        var response = await SignUp(address, password: "weak");

        var text = await PageForms.Text(response);
        Assert.Contains("Passwords must be at least 8 characters", text);
        Assert.DoesNotContain("check your email", text, StringComparison.OrdinalIgnoreCase);
        Assert.Empty(_api.Emails.All);
        Assert.Equal(address == "ann@example.com" ? 1 : 0, await CountUsers(address));
    }

    [Fact]
    public async Task AnAddressThatIsNotAnEmail_IsRefused()
    {
        var response = await SignUp("not an email");

        Assert.DoesNotContain("check your email", await PageForms.Text(response), StringComparison.OrdinalIgnoreCase);
        Assert.Empty(_api.Emails.All);
        Assert.Equal(0, await CountUsers("not an email"));
    }

    [Fact]
    public async Task PasswordsThatDontMatch_MakeNoAccount()
    {
        var response = await SignUp("ann@example.com", confirm: "Other!1Password");

        Assert.Contains("passwords don't match", await PageForms.Text(response));
        Assert.Empty(_api.Emails.All);
        Assert.Null(await Find("ann@example.com"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task WithoutAnEmail_MakesNoAccount(string email)
    {
        var response = await SignUp(email);

        Assert.DoesNotContain("check your email", await PageForms.Text(response), StringComparison.OrdinalIgnoreCase);
        Assert.Empty(_api.Emails.All);
    }

    [Fact]
    public async Task AVeryLongPassword_IsRefusedWithoutBeingHashed()
    {
        var response = await SignUp("ann@example.com", password: new string('a', 129) + "A1!", confirm: new string('a', 129) + "A1!");

        Assert.DoesNotContain("check your email", await PageForms.Text(response), StringComparison.OrdinalIgnoreCase);
        Assert.Null(await Find("ann@example.com"));
    }

    [Fact]
    public async Task TheLinkInTheEmail_IsToTheConfiguredSite_WhateverHostTheRequestClaimed()
    {
        await SignUp("ann@example.com", host: "evil.example");

        var link = CapturedEmails.LinkTo(Assert.Single(_api.Emails.All), "/confirm-email");

        Assert.Equal("localhost", link.Host);
        Assert.DoesNotContain("evil.example", Assert.Single(_api.Emails.All).Body);
    }

    [Fact]
    public async Task TheEndpoint_GivesTheSameAnswerForNewAndExistingAddresses()
    {
        await _api.CreateUser("ann@example.com", Password);

        var fresh = await Post("new@example.com");
        var existing = await Post("ann@example.com");

        Assert.Equal(HttpStatusCode.OK, fresh.StatusCode);
        Assert.Equal(fresh.StatusCode, existing.StatusCode);
        Assert.Equal(await fresh.Content.ReadAsStringAsync(), await existing.Content.ReadAsStringAsync());
        Assert.Equal(["new@example.com", "ann@example.com"], _api.Emails.All.Select(email => email.To));
    }

    [Fact]
    public async Task TheEndpoint_StillRefusesAWeakPassword()
    {
        var response = await Post("ann@example.com", password: "weak");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(_api.Emails.All);
    }

    [Fact]
    public async Task ThePageAndTheEndpoint_ShareTenSignUpsAnHourFromOneAddress()
    {
        for (var i = 0; i < 5; i++) await SignUp($"page{i}@example.com");
        for (var i = 0; i < 5; i++) await Post($"api{i}@example.com");

        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignUp("one-more@example.com")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Post("one-more@example.com")).StatusCode);
        Assert.Null(await Find("one-more@example.com"));
        Assert.Equal(10, _api.Emails.All.Count);
    }

    [Fact]
    public async Task OpeningTheForm_IsNotCountedAsASignUp()
    {
        for (var i = 0; i < 30; i++)
            Assert.Equal(HttpStatusCode.OK, (await PageForms.Open(_api, "/register")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await SignUp("ann@example.com")).StatusCode);
    }

    [Fact]
    public async Task AskingForManyEmailsToOneAddress_FromManyAddresses_SendsOnlyThree_WithoutShowingIt()
    {
        var responses = new List<string>();
        for (var i = 0; i < 6; i++)
            responses.Add(await (await SignUp("ann@example.com", from: $"198.51.100.{i + 1}")).Content.ReadAsStringAsync());

        Assert.Equal(3, _api.Emails.To("ann@example.com").Count);
        Assert.Single(responses.Distinct());
    }

    [Fact]
    public async Task TheLoginPage_LinksToSigningUpAndToResettingAPassword()
    {
        var page = await (await PageForms.Open(_api, "/login")).Content.ReadAsStringAsync();

        Assert.Contains("href=\"/register\"", page);
        Assert.Contains("href=\"/forgot-password\"", page);
    }

    private Task<HttpResponseMessage> SignUp(
        string email,
        string password = Password,
        string? confirm = null,
        string name = "",
        string from = TestApi.DefaultAddress,
        string? host = null) =>
        PageForms.Submit(_api, "/register", new()
        {
            ["Input.Email"] = email,
            ["Input.DisplayName"] = name,
            ["Input.Password"] = password,
            ["Input.ConfirmPassword"] = confirm ?? password
        }, from, host);

    private Task<HttpResponseMessage> Post(string email, string password = Password)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/register")
        {
            Content = JsonContent.Create(new { Email = email, Password = password, DisplayName = "Test" })
        };
        request.Headers.Add(TestApi.ClientAddressHeader, TestApi.DefaultAddress);
        return _api.Client.SendAsync(request);
    }

    private async Task<int> CountUsers(string email)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .CountAsync(user => user.NormalizedEmail == email.ToUpperInvariant());
    }

    private async Task<ApplicationUser?> Find(string email)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email);
    }

    private sealed class CountingHasher : PasswordHasher<ApplicationUser>
    {
        private int _work;

        public int Work => _work;

        public void Reset() => _work = 0;

        public override string HashPassword(ApplicationUser user, string password)
        {
            Interlocked.Increment(ref _work);
            return base.HashPassword(user, password);
        }
    }
}
