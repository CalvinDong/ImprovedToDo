using System.Buffers.Text;
using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Api.Dtos.Profile;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.Abstractions;
using OpenIddict.Server;

namespace ImprovedToDo.Api.Tests;

// A change of security stamp, as a new password or email makes, ends every
// session the user had, at once. Nothing else does.
public sealed class SessionTests : IAsyncLifetime
{
    private const string Ann = "ann@example.com";
    private const string Ben = "ben@example.com";
    private const string Password = "Strong!1Password";
    private const string NewPassword = "Different!2Password";

    private TestApi _api = null!;

    // Switched on to issue tokens as the API did before it checked sessions.
    private bool _issueAsBefore;

    // Runs after the login cookie is checked, and before /connect/authorize acts on it.
    private Func<Task>? _beforeAuthorizing;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync(services =>
        {
            services.AddOpenIddict().AddServer(options =>
                options.AddEventHandler<OpenIddictServerEvents.HandleTokenRequestContext>(handler => handler
                    .UseInlineHandler(context =>
                    {
                        if (_issueAsBefore) context.Principal?.RemoveClaims("session_fingerprint");
                        return ValueTask.CompletedTask;
                    })
                    .SetOrder(int.MaxValue)));

            services.AddScoped<AuthService>();
            services.AddScoped<IAuthService>(provider => new PausingAuthService(
                provider.GetRequiredService<AuthService>(),
                () => _beforeAuthorizing?.Invoke() ?? Task.CompletedTask));
        });
        await _api.CreateUser(Ann, Password);
        await _api.CreateUser(Ben, Password);
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    public static TheoryData<string> Changes => new()
    {
        "password changed",
        "password reset",
        "email changed",
        "user name changed",
        "signed out everywhere"
    };

    [Fact]
    public async Task ASessionThatHasNotChanged_Works()
    {
        var session = await SignIn();

        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
        Assert.Contains("code=", (await session.Authorize()).Response.Headers.Location!.OriginalString);
        Assert.Equal(HttpStatusCode.OK, (await session.Get("/secure")).StatusCode);
    }

    [Fact]
    public async Task ASessionThatHasNotChanged_RenewsAfterItsAccessTokenExpires()
    {
        var session = await SignIn();
        var tokens = session.Tokens;

        for (var renewal = 0; renewal < 3; renewal++)
        {
            _api.Time.Advance(TimeSpan.FromMinutes(31));
            Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi(tokens)).StatusCode);

            tokens = await TestSession.ReadTokens(await session.Refresh(tokens));

            Assert.Equal(HttpStatusCode.OK, (await session.CallApi(tokens)).StatusCode);
        }
    }

    [Theory]
    [MemberData(nameof(Changes))]
    public async Task AfterAChange_TheAccessTokenIsRefusedOnTheNextRequest(string change)
    {
        var session = await SignIn();
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);

        await Make(change);

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi()).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Changes))]
    public async Task AfterAChange_TheRefreshTokenIsRefused(string change)
    {
        var session = await SignIn();

        await Make(change);

        await AssertInvalidGrant(await session.Refresh());
    }

    [Theory]
    [MemberData(nameof(Changes))]
    public async Task AfterAChange_AnUnusedCodeIsRefused(string change)
    {
        var session = await SignIn();
        var code = await session.GetCode();

        await Make(change);

        await AssertInvalidGrant(await session.Exchange(code));
    }

    [Theory]
    [MemberData(nameof(Changes))]
    public async Task AfterAChange_TheLoginCookieAsksForThePassword(string change)
    {
        var session = await SignIn();

        await Make(change);
        var (response, _) = await session.Authorize();

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("/login", response.Headers.Location!.OriginalString);
        Assert.False(session.HasLoginCookie);
    }

    [Theory]
    [InlineData("/tasks/")]
    [InlineData("/lists")]
    [InlineData("/settings")]
    [InlineData("/profile")]
    public async Task AfterAChange_EveryPartOfTheApiRefusesTheToken(string path)
    {
        var session = await SignIn();

        await Make("password changed");

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi(path: path)).StatusCode);
    }

    [Fact]
    public async Task AfterAChange_ATokenFromAnEarlierRenewalIsRefusedToo()
    {
        var session = await SignIn();
        var renewed = await TestSession.ReadTokens(await session.Refresh());

        await Make("password changed");

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi(renewed)).StatusCode);
        await AssertInvalidGrant(await session.Refresh(renewed));
    }

    [Fact]
    public async Task AfterAChange_CookieOnlyEndpointsAskForThePassword()
    {
        var session = await SignIn();

        await Make("password changed");
        var response = await session.Get("/secure");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("/login", response.Headers.Location!.OriginalString);
    }

    [Fact]
    public async Task AfterAChange_EveryDeviceIsSignedOut()
    {
        var devices = new[] { await SignIn(), await SignIn(), await SignIn() };

        await Make("password changed");

        foreach (var device in devices)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi()).StatusCode);
            await AssertInvalidGrant(await device.Refresh());
        }
    }

    [Fact]
    public async Task AfterAChange_OtherUsersStaySignedIn()
    {
        var ben = await SignIn(Ben);

        await Make("password changed");

        Assert.Equal(HttpStatusCode.OK, (await ben.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ben.Refresh()).StatusCode);
        Assert.Contains("code=", (await ben.Authorize()).Response.Headers.Location!.OriginalString);
    }

    [Fact]
    public async Task AfterAChange_SigningInOverTheOldCookieStartsAWorkingSession()
    {
        var session = await SignIn();
        await Make("password changed");

        await session.SignInAgain(Ann, NewPassword);

        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
    }

    [Fact]
    public async Task AfterAChange_LoggingOutStillWorks()
    {
        var session = await SignIn();
        await Make("password changed");

        var response = await session.Get(
            $"/connect/logout?post_logout_redirect_uri={Uri.EscapeDataString($"{TestApi.Spa}/logout-page")}");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.StartsWith($"{TestApi.Spa}/logout-page", response.Headers.Location!.OriginalString);
        Assert.False(session.HasLoginCookie);
    }

    [Fact]
    public async Task AfterAChange_TheFrontendCanReadTheRefusals()
    {
        var session = await SignIn();
        await Make("password changed");

        var api = await session.CallApi();
        var refresh = await session.Refresh();

        // Or it could neither try to refresh nor show that the session ended.
        Assert.Equal(HttpStatusCode.Unauthorized, api.StatusCode);
        Assert.Equal(TestApi.Spa, Assert.Single(api.Headers.GetValues("Access-Control-Allow-Origin")));
        await AssertInvalidGrant(refresh);
        Assert.Equal(TestApi.Spa, Assert.Single(refresh.Headers.GetValues("Access-Control-Allow-Origin")));
    }

    [Fact]
    public async Task AChangeWhileAuthorizing_DoesNotGiveTheOldCookieANewSession()
    {
        var session = await SignIn();
        _beforeAuthorizing = () => Make("signed out everywhere");

        var code = await session.GetCode();
        _beforeAuthorizing = null;

        await AssertInvalidGrant(await session.Exchange(code));
    }

    [Fact]
    public async Task AFailedPasswordChange_KeepsTheSession()
    {
        var session = await SignIn();
        await WithUsers(async (users, ann) =>
            Assert.False((await users.ChangePasswordAsync(ann, "Not!The1Password", NewPassword)).Succeeded));

        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
    }

    [Fact]
    public async Task ANewDisplayName_KeepsTheSession()
    {
        var session = await SignIn();
        await using (var scope = _api.Services.CreateAsyncScope())
        {
            var ann = await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(Ann);
            await scope.ServiceProvider.GetRequiredService<IProfileService>().UpdateProfile(
                new UpdateProfileRequest { DisplayName = "Annie" }, ann!.Id, CancellationToken.None);
        }

        Assert.Equal(HttpStatusCode.OK, (await session.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
    }

    [Fact]
    public async Task SigningInOnAnotherDevice_KeepsTheFirst()
    {
        var first = await SignIn();

        await SignIn();

        Assert.Equal(HttpStatusCode.OK, (await first.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await first.Refresh()).StatusCode);
    }

    [Fact]
    public async Task ADeletedUsersSessions_AreRefused()
    {
        var session = await SignIn();
        var code = await session.GetCode();
        await WithUsers(async (users, ann) => Assert.True((await users.DeleteAsync(ann)).Succeeded));

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi()).StatusCode);
        await AssertInvalidGrant(await session.Refresh());
        await AssertInvalidGrant(await session.Exchange(code));
        Assert.Contains("/login", (await session.Authorize()).Response.Headers.Location!.OriginalString);
    }

    [Fact]
    public async Task TheSecurityStamp_CannotBeReadFromWhatTheBrowserGets()
    {
        var session = await SignIn();
        var stamp = "";
        await WithUsers((_, ann) =>
        {
            stamp = ann.SecurityStamp!;
            return Task.CompletedTask;
        });

        // The ID token is only signed, so anyone holding it can read it.
        var payload = Encoding.UTF8.GetString(Base64Url.DecodeFromChars(session.Tokens.IdToken.Split('.')[1]));
        using var claims = JsonDocument.Parse(payload);

        Assert.DoesNotContain(stamp, payload);
        Assert.DoesNotContain(claims.RootElement.EnumerateObject(), claim =>
            claim.Name.Contains("stamp", StringComparison.OrdinalIgnoreCase) || claim.Name == "session_fingerprint");
        // Five parts means encrypted, rather than only signed.
        Assert.Equal(5, session.Tokens.AccessToken.Split('.').Length);
    }

    [Fact]
    public async Task ASessionFromBeforeTheCheck_RenewsWithoutSigningIn()
    {
        _issueAsBefore = true;
        var session = await SignIn();
        _issueAsBefore = false;

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.CallApi()).StatusCode);
        var refreshed = await session.Refresh();

        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.CallApi(await TestSession.ReadTokens(refreshed))).StatusCode);
    }

    [Fact]
    public async Task ASessionFromBeforeTheCheck_StillEndsWhenTheStampChanges()
    {
        _issueAsBefore = true;
        var session = await SignIn();
        _issueAsBefore = false;

        await Make("password changed");

        await AssertInvalidGrant(await session.Refresh());
    }

    [Fact]
    public async Task WhenUsersCannotBeRead_RequestsFailWithoutEndingTheSession()
    {
        var session = await SignIn();
        await Sql("""ALTER TABLE "AspNetUsers" RENAME TO "Unavailable" """);

        var api = await session.CallApi();
        var refresh = await session.Refresh();
        await Sql("""ALTER TABLE "Unavailable" RENAME TO "AspNetUsers" """);

        // A 401 or 400 would tell the frontend to throw the session away.
        Assert.Equal(HttpStatusCode.InternalServerError, api.StatusCode);
        Assert.Equal(HttpStatusCode.InternalServerError, refresh.StatusCode);
        Assert.Equal(TestApi.Spa, Assert.Single(refresh.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Equal(HttpStatusCode.OK, (await session.Refresh()).StatusCode);
    }

    private Task<TestSession> SignIn(string email = Ann) => TestSession.SignInAsync(_api, email, Password);

    private Task Make(string change) => WithUsers(async (users, ann) =>
    {
        var result = change switch
        {
            "password changed" => await users.ChangePasswordAsync(ann, Password, NewPassword),
            "password reset" => await Reset(users, ann),
            "email changed" => await users.SetEmailAsync(ann, "new@example.com"),
            "user name changed" => await users.SetUserNameAsync(ann, "new@example.com"),
            "signed out everywhere" => await users.UpdateSecurityStampAsync(ann),
            _ => throw new ArgumentOutOfRangeException(nameof(change), change, null)
        };
        Assert.True(result.Succeeded);
    });

    private static async Task<IdentityResult> Reset(UserManager<ApplicationUser> users, ApplicationUser user)
    {
        var removed = await users.RemovePasswordAsync(user);
        return removed.Succeeded ? await users.AddPasswordAsync(user, NewPassword) : removed;
    }

    private async Task WithUsers(Func<UserManager<ApplicationUser>, ApplicationUser, Task> act)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        await act(users, (await users.FindByEmailAsync(Ann))!);
    }

    private async Task Sql(string statement)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync(statement);
    }

    private static async Task AssertInvalidGrant(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("invalid_grant", body.RootElement.GetProperty("error").GetString());
    }

    /// <summary>The real service, with a moment beforehand for a test to change something in.</summary>
    private sealed class PausingAuthService(AuthService real, Func<Task> pause) : IAuthService
    {
        public Task<IdentityResult> RegisterAsync(RegisterRequest request) => real.RegisterAsync(request);

        public Task<ClaimsPrincipal> LoginAsync(LoginRequest request) => real.LoginAsync(request);

        public Task<IdentityResult> ChangePasswordAsync(ApplicationUser user, string currentPassword, string newPassword) =>
            real.ChangePasswordAsync(user, currentPassword, newPassword);

        public Task ForgotPasswordAsync(string email) => real.ForgotPasswordAsync(email);

        public Task ResendConfirmationAsync(string email) => real.ResendConfirmationAsync(email);

        public Task<IdentityResult> ConfirmEmailAsync(string? userId, string? encodedToken) =>
            real.ConfirmEmailAsync(userId, encodedToken);

        public Task<IdentityResult> ResetPasswordAsync(string? userId, string? encodedToken, string newPassword) =>
            real.ResetPasswordAsync(userId, encodedToken, newPassword);

        public async Task<LoginResult> Auth(HttpContext context)
        {
            await pause();
            return await real.Auth(context);
        }
    }
}
