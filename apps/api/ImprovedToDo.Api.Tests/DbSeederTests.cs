using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace ImprovedToDo.Api.Tests;

// The development account has a published password, so no other environment gets it.
public sealed class DbSeederTests : IAsyncLifetime
{
    private const string DevelopmentAccount = "admin@test.com";
    private readonly SqliteConnection _connection = new("Data Source=:memory:");

    public Task InitializeAsync() => _connection.OpenAsync();

    public async Task DisposeAsync() => await _connection.DisposeAsync();

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    [InlineData("Developmnet")]
    [InlineData("")]
    public async Task OutsideDevelopment_CreatesNoAccounts(string environment)
    {
        await using var services = await StartApi(environment);

        Assert.Empty(await services.GetRequiredService<AppDbContext>().Users.ToListAsync());
    }

    [Fact]
    public async Task OutsideDevelopment_StillRegistersTheClientsNeededToSignIn()
    {
        await using var services = await StartApi("Production");

        var clients = services.GetRequiredService<OpenIddict.Abstractions.IOpenIddictApplicationManager>();
        Assert.NotNull(await clients.FindByClientIdAsync("react-client"));
    }

    [Fact]
    public async Task InDevelopment_CreatesAnAccountThatCanSignIn()
    {
        await using var services = await StartApi("Development");

        var users = services.GetRequiredService<UserManager<ApplicationUser>>();
        var account = await users.FindByEmailAsync(DevelopmentAccount);
        Assert.NotNull(account);
        Assert.True(await users.CheckPasswordAsync(account, "Admin123!"));
    }

    [Fact]
    public async Task InDevelopment_RestartingKeepsTheOneAccount()
    {
        await using (await StartApi("Development")) { }

        await using var services = await StartApi("Development");

        Assert.Single(await services.GetRequiredService<AppDbContext>().Users.ToListAsync());
    }

    [Fact]
    public async Task OutsideDevelopment_LeavesAnExistingAccountAlone()
    {
        await using (await StartApi("Development")) { }

        await using var services = await StartApi("Production");

        var account = Assert.Single(await services.GetRequiredService<AppDbContext>().Users.ToListAsync());
        Assert.Equal(DevelopmentAccount, account.Email);
    }

    private async Task<ServiceProvider> StartApi(string environment)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        var host = new TestEnvironment { EnvironmentName = environment };
        services.AddSingleton<IHostEnvironment>(host);
        services.AddSingleton<IWebHostEnvironment>(host);
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ApplicationUrls:Api"] = "https://api.test",
                ["ApplicationUrls:Spa"] = "https://app.test"
            })
            .Build());
        // The migrations are Postgres's, so SQLite gets the tables from the model.
        services.AddDbContext<AppDbContext>(options => options
            .UseSqlite(_connection)
            .UseOpenIddict()
            .ReplaceService<IMigrator, ModelMigrator>());
        services.AddOpenIddict()
            .AddCore(options => options.UseEntityFrameworkCore().UseDbContext<AppDbContext>());
        // Which the real host always has, and the token providers need.
        services.AddDataProtection();
        services.AddIdentityServices();

        var provider = services.BuildServiceProvider();
        await DbSeeder.SeedAsync(provider);
        return provider;
    }

    private sealed class ModelMigrator(ICurrentDbContext current) : IMigrator
    {
        public Task MigrateAsync(string? targetMigration = null, CancellationToken cancellationToken = default) =>
            current.Context.Database.EnsureCreatedAsync(cancellationToken);

        public void Migrate(string? targetMigration = null) => throw new NotSupportedException();

        public string GenerateScript(
            string? fromMigration = null,
            string? toMigration = null,
            MigrationsSqlGenerationOptions options = MigrationsSqlGenerationOptions.Default) =>
            throw new NotSupportedException();

        public bool HasPendingModelChanges() => false;
    }

    private sealed class TestEnvironment : IWebHostEnvironment
    {
        public string EnvironmentName { get; set; } = "";
        public string ApplicationName { get; set; } = "ImprovedToDo.Api";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = "";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
    }
}
