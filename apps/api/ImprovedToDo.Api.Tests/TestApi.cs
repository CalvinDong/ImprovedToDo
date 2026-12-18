using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace ImprovedToDo.Api.Tests;

/// <summary>
/// The real API, started by its Program.cs with its own services and pipeline.
/// Only the database, the clock and the keys are the tests' own.
/// </summary>
internal sealed class TestApi : WebApplicationFactory<Program>
{
    public const string Spa = "https://app.test";
    public const string ClientAddressHeader = "Test-Client-Address";
    public const string DefaultAddress = "203.0.113.7";

    private static readonly Lazy<string> SigningCertificate = new(() => CreateCertificate(X509KeyUsageFlags.DigitalSignature));
    private static readonly Lazy<string> EncryptionCertificate = new(() => CreateCertificate(X509KeyUsageFlags.KeyEncipherment));
    private const string CertificatePassword = "test-password";

    // Shared by name, as simultaneous requests each need their own connection.
    private readonly string _connectionString = $"Data Source=api-{Guid.NewGuid():N};Mode=Memory;Cache=Shared";
    private readonly SqliteConnection _keepAlive;
    private readonly string _keys = Path.Combine(Path.GetTempPath(), $"improved-todo-keys-{Guid.NewGuid():N}");
    private readonly Action<IServiceCollection>? _configureServices;

    private TestApi(Action<IServiceCollection>? configureServices)
    {
        _configureServices = configureServices;
        _keepAlive = new SqliteConnection(_connectionString);
    }

    public ManualTime Time { get; } = new();

    /// <summary>What the API would have emailed.</summary>
    internal CapturedEmails Emails { get; } = new();

    public HttpClient Client { get; private set; } = null!;

    public static async Task<TestApi> StartAsync(Action<IServiceCollection>? configureServices = null)
    {
        var api = new TestApi(configureServices);
        await api._keepAlive.OpenAsync();
        api.Client = api.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            AllowAutoRedirect = false,
            HandleCookies = false
        });
        return api;
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _keepAlive.DisposeAsync();
        if (Directory.Exists(_keys)) Directory.Delete(_keys, recursive: true);
    }

    /// <summary>Signs up and confirms, as someone who can sign in. What's emailed along the way isn't kept.</summary>
    public async Task CreateUser(string email, string password, bool confirmed = true)
    {
        await using var scope = Services.CreateAsyncScope();
        var result = await scope.ServiceProvider.GetRequiredService<IAuthService>()
            .RegisterAsync(new RegisterRequest { Email = email, Password = password });
        Assert.True(result.Succeeded);

        if (confirmed)
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = (await users.FindByEmailAsync(email))!;
            Assert.True((await users.ConfirmEmailAsync(user, await users.GenerateEmailConfirmationTokenAsync(user))).Succeeded);
        }

        Emails.Clear();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Production");
        // Can't connect, so that a mistake here can't reach a developer's database.
        builder.UseSetting("ConnectionStrings:DefaultConnection", "Host=database.invalid;Database=none");
        builder.UseSetting("ApplicationUrls:Api", "https://localhost");
        builder.UseSetting("ApplicationUrls:Spa", Spa);
        // Required outside Development. The tests then swap in keys of their own that go nowhere.
        builder.UseSetting("DataProtection:KeysPath", _keys);
        // Nothing is sent: the emails go to the queue the tests read.
        builder.UseSetting("Email:Provider", "Smtp");
        builder.UseSetting("Email:From", "no-reply@theweek.test");
        builder.UseSetting("Email:Smtp:Host", "smtp.invalid");
        builder.UseSetting("OpenIddict:SigningCertificate:Base64", SigningCertificate.Value);
        builder.UseSetting("OpenIddict:SigningCertificate:Password", CertificatePassword);
        builder.UseSetting("OpenIddict:EncryptionCertificate:Base64", EncryptionCertificate.Value);
        builder.UseSetting("OpenIddict:EncryptionCertificate:Password", CertificatePassword);

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(options => options
                .UseSqlite(_connectionString)
                .UseOpenIddict()
                .ReplaceService<IMigrator, ModelMigrator>());

            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Time);

            services.RemoveAll<IEmailQueue>();
            services.AddSingleton<IEmailQueue>(Emails);

            services.AddDataProtection().UseEphemeralDataProtectionProvider();
            // Fewer rounds, for speed. The real hasher still does the work.
            services.Configure<PasswordHasherOptions>(options => options.IterationCount = 1000);
            services.AddSingleton<IStartupFilter, ClientAddressFilter>();

            _configureServices?.Invoke(services);
        });
    }

    private static string CreateCertificate(X509KeyUsageFlags usage)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest("CN=Test", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        request.CertificateExtensions.Add(new X509KeyUsageExtension(usage, critical: true));
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(5));
        return Convert.ToBase64String(certificate.Export(X509ContentType.Pfx, CertificatePassword)!);
    }

    /// <summary>The test server has no connection to take an address from.</summary>
    private sealed class ClientAddressFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(
                    context.Request.Headers[ClientAddressHeader].FirstOrDefault() ?? DefaultAddress);
                return following(context);
            });
            next(app);
        };
    }

    // The migrations are Postgres's, so SQLite gets the tables from the model.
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
}

/// <summary>Stands still until moved. Starts now, as cookies need.</summary>
internal sealed class ManualTime : TimeProvider
{
    private readonly DateTimeOffset _start = DateTimeOffset.UtcNow;
    private TimeSpan _ahead;

    public override DateTimeOffset GetUtcNow() => _start + _ahead;

    public void Advance(TimeSpan by) => _ahead += by;
}

/// <summary>A browser at the login page, keeping its cookies.</summary>
internal sealed partial class TestBrowser
{
    public const string KnownBrowserPrefix = "__Host-known-browser-";
    private const string SignedInPrefix = ".AspNetCore.Identity.Application";

    private readonly TestApi _api;
    private readonly List<KeyValuePair<string, string>> _cookies = [];
    private string _formToken = "";

    private TestBrowser(TestApi api) => _api = api;

    public static async Task<TestBrowser> OpenAsync(TestApi api)
    {
        var browser = new TestBrowser(api);
        var form = await api.Client.GetAsync("/login");
        browser.Keep(form);
        browser._formToken = FormToken().Match(await form.Content.ReadAsStringAsync()).Groups[1].Value;
        return browser;
    }

    public IReadOnlyList<KeyValuePair<string, string>> KnownCookies =>
        _cookies.Where(cookie => cookie.Key.StartsWith(KnownBrowserPrefix)).ToList();

    public void SetCookie(string name, string value)
    {
        var index = _cookies.FindIndex(cookie => cookie.Key == name);
        if (index >= 0) _cookies[index] = new(name, value);
        else _cookies.Add(new(name, value));
    }

    public async Task<HttpResponseMessage> SignIn(string email, string password, string from = TestApi.DefaultAddress)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/login")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["Input.Email"] = email,
                ["Input.Password"] = password,
                ["__RequestVerificationToken"] = _formToken
            })
        };
        request.Headers.Add("Cookie", CookieHeader());
        request.Headers.Add(TestApi.ClientAddressHeader, from);

        var response = await _api.Client.SendAsync(request);
        Keep(response);
        return response;
    }

    public async Task<HttpResponseMessage> Get(string path)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("Cookie", CookieHeader());

        var response = await _api.Client.SendAsync(request);
        Keep(response);
        return response;
    }

    private string CookieHeader() => string.Join("; ", _cookies.Select(cookie => $"{cookie.Key}={cookie.Value}"));

    private void Keep(HttpResponseMessage response)
    {
        if (!response.Headers.TryGetValues("Set-Cookie", out var changes)) return;

        foreach (var change in changes)
        {
            var pair = change.Split(';')[0].Split('=', 2);
            // The browser is as it would be after signing out, back at the login form.
            if (pair[0].StartsWith(SignedInPrefix)) continue;

            if (pair[1].Length == 0) _cookies.RemoveAll(cookie => cookie.Key == pair[0]);
            else SetCookie(pair[0], pair[1]);
        }
    }

    [GeneratedRegex("__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)")]
    private static partial Regex FormToken();
}
