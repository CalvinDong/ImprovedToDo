using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.Abstractions;
using OpenIddict.Server;

namespace ImprovedToDo.Api.Tests;

// One sign-in is one session. Logging out ends it on the server, for that
// device only, so that copies of its cookie and tokens stop working.
public sealed class LogoutTests : IAsyncLifetime
{
    private const string Ann = "ann@example.com";
    private const string Ben = "ben@example.com";
    private const string Password = "Strong!1Password";

    private TestApi _api = null!;

    // Runs after a refresh has been checked, and before its new tokens are issued.
    private Func<Task>? _beforeIssuing;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync(services => services.AddOpenIddict().AddServer(options =>
            options.AddEventHandler<OpenIddictServerEvents.HandleTokenRequestContext>(handler => handler
                .UseInlineHandler(async _ =>
                {
                    if (_beforeIssuing is { } act) await act();
                })
                .SetOrder(int.MaxValue))));
        await _api.CreateUser(Ann, Password);
        await _api.CreateUser(Ben, Password);
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    /// <summary>The ways Log out reaches the API. Either alone is enough.</summary>
    public static TheoryData<string> Ways => new()
    {
        "both",
        "only the cookie",
        "only the token"
    };

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_EndsTheAccessToken(string way)
    {
        var device = await SignIn();
        var copy = device.Copy();
        Assert.Equal(HttpStatusCode.OK, (await copy.CallApi()).StatusCode);

        await LogOut(device, way);

        Assert.Equal(HttpStatusCode.Unauthorized, (await copy.CallApi()).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_EndsTheRefreshToken(string way)
    {
        var device = await SignIn();
        var copy = device.Copy();

        await LogOut(device, way);

        await AssertInvalidGrant(await copy.Refresh());
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_EndsACopyOfTheLoginCookie(string way)
    {
        var device = await SignIn();
        var copy = device.Copy();

        await LogOut(device, way);

        await AssertAskedForPassword(copy);
        Assert.False(copy.HasLoginCookie);
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_EndsAnUnusedCode(string way)
    {
        var device = await SignIn();
        var code = await device.GetCode();

        await LogOut(device, way);

        await AssertInvalidGrant(await device.Exchange(code));
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_LeavesTheUsersOtherDevicesIn(string way)
    {
        var phone = await SignIn();
        var laptop = await SignIn();

        await LogOut(laptop, way);

        await AssertSignedIn(phone);
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_LeavesOtherUsersIn(string way)
    {
        var ben = await SignIn(Ben);
        var ann = await SignIn();

        await LogOut(ann, way);

        await AssertSignedIn(ben);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(31)]
    [InlineData(3600)]
    public async Task LoggingOutWithATokenAThiefRenewed_EndsWhatTheThiefHas(int secondsSince)
    {
        var device = await SignIn();
        var thief = device.Copy();
        var stolen = await TestSession.ReadTokens(await thief.Refresh());
        _api.Time.Advance(TimeSpan.FromSeconds(secondsSince));

        await LogOut(device, "only the token");

        Assert.Equal(HttpStatusCode.Unauthorized, (await thief.CallApi(stolen)).StatusCode);
        await AssertInvalidGrant(await thief.Refresh(stolen));
        await AssertAskedForPassword(thief);
    }

    [Fact]
    public async Task LoggingOut_EndsTokensFromEveryEarlierRenewal()
    {
        var device = await SignIn();
        var first = device.Tokens;
        var second = await TestSession.ReadTokens(await device.Refresh(first));
        var third = await TestSession.ReadTokens(await device.Refresh(second));

        await device.Revoke(third.RefreshToken);

        foreach (var tokens in new[] { first, second, third })
            Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi(tokens)).StatusCode);
    }

    [Fact]
    public async Task LoggingOut_EndsTokensFromASecondPassThroughTheCookie()
    {
        var device = await SignIn();
        var second = await TestSession.ReadTokens(await device.Exchange(await device.GetCode()));

        await device.Revoke(device.Tokens.RefreshToken);

        Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi(second)).StatusCode);
        await AssertInvalidGrant(await device.Refresh(second));
    }

    [Fact]
    public async Task RevokingTheAccessToken_EndsTheSessionToo()
    {
        var device = await SignIn();

        await device.Revoke(device.Tokens.AccessToken);

        await AssertInvalidGrant(await device.Refresh());
        await AssertAskedForPassword(device);
    }

    [Fact]
    public async Task ARenewalFinishingAfterLogout_GetsNothingThatWorks()
    {
        var device = await SignIn();
        var logout = device.Copy();
        _beforeIssuing = async () =>
        {
            _beforeIssuing = null;
            await logout.VisitLogout();
        };

        var response = await device.Refresh();

        if (response.IsSuccessStatusCode)
        {
            var late = await TestSession.ReadTokens(response);
            Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi(late)).StatusCode);
            await AssertInvalidGrant(await device.Refresh(late));
        }
        else
        {
            await AssertInvalidGrant(response);
        }
    }

    [Theory]
    [MemberData(nameof(Ways))]
    public async Task LoggingOut_LandsOnTheFrontendWithoutTheCookie(string way)
    {
        var device = await SignIn();
        await LogOut(device, way);

        // The navigation also follows a revocation that got there first.
        var response = await device.VisitLogout();

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.StartsWith($"{TestApi.Spa}/logout-page", response.Headers.Location!.OriginalString);
        Assert.False(device.HasLoginCookie);
    }

    [Fact]
    public async Task TheFormPostLogout_EndsTheSessionToo()
    {
        var device = await SignIn();
        var copy = device.Copy();

        await device.Post("/logout");

        Assert.Equal(HttpStatusCode.Unauthorized, (await copy.CallApi()).StatusCode);
        await AssertAskedForPassword(copy);
    }

    [Fact]
    public async Task SigningInAfterLogout_StartsAWorkingSession()
    {
        var device = await SignIn();
        await LogOut(device, "both");

        await device.SignInAgain(Ann, Password);

        await AssertSignedIn(device);
    }

    [Theory]
    [InlineData(Ann)]
    [InlineData(Ben)]
    public async Task SigningInAgainOnABrowser_EndsItsPreviousSession(string next)
    {
        var device = await SignIn();
        var previous = device.Copy();

        await device.SignInAgain(next, Password);

        Assert.Equal(HttpStatusCode.Unauthorized, (await previous.CallApi()).StatusCode);
        await AssertInvalidGrant(await previous.Refresh());
        await AssertSignedIn(device);
    }

    [Fact]
    public async Task AFailedSignIn_LeavesTheBrowsersSessionAlone()
    {
        var device = await SignIn();

        await Assert.ThrowsAnyAsync<Xunit.Sdk.XunitException>(() => device.SignInAgain(Ann, "Wrong!1Password"));

        await AssertSignedIn(device);
    }

    [Fact]
    public async Task Revoking_CanBeRepeated()
    {
        var device = await SignIn();

        Assert.Equal(HttpStatusCode.OK, (await device.Revoke(device.Tokens.RefreshToken)).StatusCode);
        var again = await device.Revoke(device.Tokens.RefreshToken);

        Assert.True((int)again.StatusCode < 500, $"Revoking again gave {(int)again.StatusCode}.");
        await AssertInvalidGrant(await device.Refresh());
    }

    [Fact]
    public async Task Revoking_CanBeSentFromTheFrontend()
    {
        var device = await SignIn();

        var response = await device.Revoke(device.Tokens.RefreshToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(TestApi.Spa, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
    }

    [Theory]
    [InlineData("junk")]
    [InlineData("tampered")]
    public async Task AMadeUpToken_EndsNoSession(string kind)
    {
        var device = await SignIn();
        var real = device.Tokens.RefreshToken;
        var middle = real.Length / 2;
        var token = kind == "tampered"
            ? real[..middle] + (real[middle] == 'A' ? 'B' : 'A') + real[(middle + 1)..]
            : kind;

        var response = await device.Revoke(token);

        Assert.True((int)response.StatusCode < 500, $"Revoking gave {(int)response.StatusCode}.");
        await AssertSignedIn(device);
    }

    [Theory]
    [InlineData("swagger")]
    [InlineData("no-such-client")]
    [InlineData(null)]
    public async Task AnotherClient_CannotEndAFrontendSession(string? clientId)
    {
        var device = await SignIn();

        var response = await device.Revoke(device.Tokens.RefreshToken, clientId);

        Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
        await AssertSignedIn(device);
    }

    [Fact]
    public async Task AnotherClientThatMayRevoke_CannotEndAFrontendSession()
    {
        var device = await SignIn();
        await using (var scope = _api.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>().CreateAsync(
                new OpenIddictApplicationDescriptor
                {
                    ClientId = "another-app",
                    ClientType = OpenIddictConstants.ClientTypes.Public,
                    Permissions = { OpenIddictConstants.Permissions.Endpoints.Revocation }
                });
        }

        await device.Revoke(device.Tokens.RefreshToken, "another-app");

        // The status says nothing here: OpenIddict refuses it, but answers 200 as
        // RFC 7009 does for a token that's invalid. What matters is the session.
        await AssertSignedIn(device);
    }

    [Fact]
    public async Task AClientWithoutPermissionToRevoke_CannotEndEvenItsOwnSession()
    {
        var swagger = await TestSession.SignInAsync(_api, Ann, Password, clientId: "swagger");

        var response = await swagger.Revoke(swagger.Tokens.RefreshToken, "swagger");

        Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
        await AssertSignedIn(swagger);
    }

    [Fact]
    public async Task Swagger_CanStillSignIn()
    {
        var swagger = await TestSession.SignInAsync(_api, Ann, Password, clientId: "swagger");

        await AssertSignedIn(swagger);
    }

    [Fact]
    public async Task AReplayedRefreshToken_EndsTheSuccessorsAccessTokenAtOnce()
    {
        var device = await SignIn();
        var successor = await TestSession.ReadTokens(await device.Refresh());
        _api.Time.Advance(TimeSpan.FromSeconds(31));

        await AssertInvalidGrant(await device.Refresh());

        Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi(successor)).StatusCode);
    }

    [Fact]
    public async Task SignInsFromBeforeSessions_HaveToSignInAgain()
    {
        var device = await SignIn();
        // As OpenIddict made them by itself, one for each pass through authorize.
        await Sql("""UPDATE "OpenIddictAuthorizations" SET "Type" = 'ad-hoc' """);

        Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi()).StatusCode);
        await AssertInvalidGrant(await device.Refresh());
        await AssertAskedForPassword(device);
    }

    [Fact]
    public async Task ASessionBelongingToSomeoneElse_IsRefused()
    {
        var device = await SignIn();
        await Sql("""UPDATE "OpenIddictAuthorizations" SET "Subject" = 'someone-else' """);

        Assert.Equal(HttpStatusCode.Unauthorized, (await device.CallApi()).StatusCode);
        await AssertAskedForPassword(device);
    }

    [Fact]
    public async Task WhenSessionsCannotBeRead_RequestsFailWithoutEndingThem()
    {
        var device = await SignIn();
        await Sql("""ALTER TABLE "OpenIddictAuthorizations" RENAME TO "Unavailable" """);

        var api = await device.CallApi();
        var refresh = await device.Refresh();
        await Sql("""ALTER TABLE "Unavailable" RENAME TO "OpenIddictAuthorizations" """);

        // A 401 or 400 would tell the frontend to throw the session away.
        Assert.Equal(HttpStatusCode.InternalServerError, api.StatusCode);
        Assert.Equal(HttpStatusCode.InternalServerError, refresh.StatusCode);
        await AssertSignedIn(device);
    }

    private Task<TestSession> SignIn(string email = Ann) => TestSession.SignInAsync(_api, email, Password);

    private static async Task LogOut(TestSession device, string way)
    {
        if (way is "both" or "only the token") await device.Revoke(device.Tokens.RefreshToken);
        if (way is "both" or "only the cookie") await device.VisitLogout();
    }

    private static async Task AssertSignedIn(TestSession device)
    {
        Assert.Equal(HttpStatusCode.OK, (await device.CallApi()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await device.Refresh()).StatusCode);
        Assert.Contains("code=", (await device.Authorize()).Response.Headers.Location!.OriginalString);
    }

    private static async Task AssertAskedForPassword(TestSession device)
    {
        var (response, _) = await device.Authorize();
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("/login", response.Headers.Location!.OriginalString);
    }

    private static async Task AssertInvalidGrant(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("invalid_grant", body.RootElement.GetProperty("error").GetString());
    }

    private async Task Sql(string statement)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync(statement);
    }
}
