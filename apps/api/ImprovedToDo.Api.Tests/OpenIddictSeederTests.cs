using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.Abstractions;

namespace ImprovedToDo.Api.Tests;

// The seeder runs each time the API starts, so it must leave sessions be.
public sealed class OpenIddictSeederTests : IAsyncLifetime
{
    private readonly SqliteConnection _connection = new("Data Source=:memory:");

    public async Task InitializeAsync()
    {
        await _connection.OpenAsync();
        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreatedAsync();
    }

    public async Task DisposeAsync() => await _connection.DisposeAsync();

    [Fact]
    public async Task FirstStart_RegistersBothClientsAsPublic()
    {
        await StartApi();

        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        var clients = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
        foreach (var id in new[] { "react-client", "swagger" })
        {
            var client = await clients.FindByClientIdAsync(id);
            Assert.NotNull(client);
            Assert.True(await clients.HasClientTypeAsync(client, OpenIddictConstants.ClientTypes.Public));
            Assert.True(await clients.HasPermissionAsync(client, OpenIddictConstants.Permissions.GrantTypes.RefreshToken));
            Assert.True(await clients.HasRequirementAsync(client, OpenIddictConstants.Requirements.Features.ProofKeyForCodeExchange));
        }
    }

    [Theory]
    [InlineData("react-client")]
    [InlineData("swagger")]
    public async Task Restarting_KeepsTheTokensAndAuthorizationsAlreadyIssued(string clientId)
    {
        await StartApi();
        var (tokenId, authorizationId) = await SignIn(clientId);

        await StartApi();
        await StartApi();

        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        var tokens = scope.ServiceProvider.GetRequiredService<IOpenIddictTokenManager>();
        var token = await tokens.FindByIdAsync(tokenId);
        Assert.NotNull(token);
        Assert.True(await tokens.HasStatusAsync(token, OpenIddictConstants.Statuses.Valid));
        Assert.Equal(authorizationId, await tokens.GetAuthorizationIdAsync(token));
        Assert.NotNull(await scope.ServiceProvider
            .GetRequiredService<IOpenIddictAuthorizationManager>()
            .FindByIdAsync(authorizationId));
    }

    [Fact]
    public async Task RestartingWithNewUrls_ReplacesTheOldOnesAndKeepsSessions()
    {
        await StartApi();
        var (tokenId, _) = await SignIn("react-client");

        await StartApi(api: "https://api.moved.test", spa: "https://app.moved.test");

        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        var clients = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
        var react = await clients.FindByClientIdAsync("react-client");
        var swagger = await clients.FindByClientIdAsync("swagger");
        Assert.Equal("https://app.moved.test/auth/callback", Assert.Single(await clients.GetRedirectUrisAsync(react!)));
        Assert.Equal("https://app.moved.test/logout-page", Assert.Single(await clients.GetPostLogoutRedirectUrisAsync(react!)));
        Assert.Equal("https://api.moved.test/swagger/oauth2-redirect.html", Assert.Single(await clients.GetRedirectUrisAsync(swagger!)));
        Assert.NotNull(await scope.ServiceProvider.GetRequiredService<IOpenIddictTokenManager>().FindByIdAsync(tokenId));
    }

    private ServiceProvider CreateServices(string api = "https://api.test", string spa = "https://app.test")
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ApplicationUrls:Api"] = api,
                ["ApplicationUrls:Spa"] = spa
            })
            .Build());
        services.AddDbContext<AppDbContext>(options => options.UseSqlite(_connection).UseOpenIddict());
        services.AddOpenIddict()
            .AddCore(options => options.UseEntityFrameworkCore().UseDbContext<AppDbContext>());
        return services.BuildServiceProvider();
    }

    /// <summary>Seeds with new services, as a newly started process would.</summary>
    private async Task StartApi(string api = "https://api.test", string spa = "https://app.test")
    {
        await using var services = CreateServices(api, spa);
        await using var scope = services.CreateAsyncScope();
        await OpenIddictSeeder.SeedClients(scope.ServiceProvider);
    }

    private async Task<(string TokenId, string AuthorizationId)> SignIn(string clientId)
    {
        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        var clients = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
        var authorizations = scope.ServiceProvider.GetRequiredService<IOpenIddictAuthorizationManager>();
        var tokens = scope.ServiceProvider.GetRequiredService<IOpenIddictTokenManager>();

        var applicationId = await clients.GetIdAsync((await clients.FindByClientIdAsync(clientId))!);
        var authorization = await authorizations.CreateAsync(new OpenIddictAuthorizationDescriptor
        {
            ApplicationId = applicationId,
            Subject = "user",
            Status = OpenIddictConstants.Statuses.Valid,
            Type = OpenIddictConstants.AuthorizationTypes.AdHoc
        });
        var authorizationId = await authorizations.GetIdAsync(authorization);
        var token = await tokens.CreateAsync(new OpenIddictTokenDescriptor
        {
            ApplicationId = applicationId,
            AuthorizationId = authorizationId,
            Subject = "user",
            Status = OpenIddictConstants.Statuses.Valid,
            Type = "refresh_token"
        });
        return ((await tokens.GetIdAsync(token))!, authorizationId!);
    }
}
