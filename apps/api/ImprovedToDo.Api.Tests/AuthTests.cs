using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenIddict.Validation.AspNetCore;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Api.Dtos.Tasks;

namespace ImprovedToDo.Api.Tests;

public sealed class AuthTests : IAsyncLifetime
{
    private readonly TestDatabase _database = new();
    private ServiceProvider _services = null!;
    private IAuthService _authService = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthentication(IdentityConstants.ApplicationScheme)
            .AddCookie(IdentityConstants.ApplicationScheme);
        services.AddDbContext<AppDbContext>(options =>
            options.UseSqlite(_database.Context.Database.GetDbConnection()));
        services.AddDataProtection();
        services.AddIdentityServices();
        services.AddScoped<IUserClaimsPrincipalFactory<ApplicationUser>, ApplicationUserClaimsPrincipalFactory>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IAccountEmails, AccountEmails>();
        services.AddSingleton<AuthLinks>();
        services.AddSingleton<IMailThrottle, MailThrottle>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ApplicationUrls:Api"] = "https://api.test",
            ["ApplicationUrls:Spa"] = "https://app.test"
        }).Build());
        services.AddSingleton<CapturedEmails>();
        services.AddSingleton<IEmailQueue>(provider => provider.GetRequiredService<CapturedEmails>());

        _services = services.BuildServiceProvider();
        _authService = _services.GetRequiredService<IAuthService>();
    }

    public async Task DisposeAsync()
    {
        await _services.DisposeAsync();
        await _database.DisposeAsync();
    }

    [Fact]
    public async Task Register_WithValidDetails_CreatesUser()
    {
        var result = await _authService.RegisterAsync(new RegisterRequest
        {
            Email = "new@example.com",
            Password = "Strong!1Password",
            DisplayName = "New User"
        });

        Assert.True(result.Succeeded);
        var stored = await _services.GetRequiredService<UserManager<ApplicationUser>>()
            .FindByEmailAsync("new@example.com");
        Assert.NotNull(stored);
        Assert.Equal("New User", stored.DisplayName);
    }

    [Fact]
    public async Task Register_RecordsWhenTheAccountWasMade()
    {
        var before = DateTimeOffset.UtcNow;

        await _authService.RegisterAsync(new RegisterRequest
        {
            Email = "dated@example.com",
            Password = "Strong!1Password"
        });

        var stored = await _services.GetRequiredService<UserManager<ApplicationUser>>()
            .FindByEmailAsync("dated@example.com");
        Assert.NotNull(stored!.CreatedAt);
        Assert.InRange(stored.CreatedAt!.Value, before, DateTimeOffset.UtcNow);
    }

    [Theory]
    [InlineData("invalid user@example.com", "Strong!1Password")]
    [InlineData("weak@example.com", "weak")]
    public async Task Register_WithInvalidCredentials_ReturnsIdentityErrors(string email, string password)
    {
        var result = await _authService.RegisterAsync(new RegisterRequest
        {
            Email = email,
            Password = password
        });

        Assert.False(result.Succeeded);
        Assert.NotEmpty(result.Errors);
    }

    [Fact]
    public async Task Login_WithCorrectCredentials_ReturnsAuthenticatedPrincipal()
    {
        await RegisterUser("login@example.com", "Strong!1Password");

        var principal = await _authService.LoginAsync(new LoginRequest
        {
            Email = "login@example.com",
            Password = "Strong!1Password"
        });

        Assert.NotNull(principal);
        Assert.True(principal.Identity?.IsAuthenticated);
        Assert.NotNull(principal.FindFirstValue(ClaimTypes.NameIdentifier));
    }

    [Theory]
    [InlineData("login@example.com", "Wrong!1Password")]
    [InlineData("missing@example.com", "Strong!1Password")]
    public async Task Login_WithWrongCredentials_ReturnsNull(string email, string password)
    {
        await RegisterUser("login@example.com", "Strong!1Password");

        var principal = await _authService.LoginAsync(new LoginRequest
        {
            Email = email,
            Password = password
        });

        Assert.Null(principal);
    }

    [Fact]
    public async Task Login_BeforeTheEmailIsConfirmed_ReturnsNull()
    {
        await _authService.RegisterAsync(new RegisterRequest
        {
            Email = "unconfirmed@example.com",
            Password = "Strong!1Password"
        });

        var principal = await _authService.LoginAsync(new LoginRequest
        {
            Email = "unconfirmed@example.com",
            Password = "Strong!1Password"
        });

        Assert.Null(principal);
    }

    [Fact]
    public async Task RestrictedTasksEndpoint_WithoutToken_ReturnsUnauthorized()
    {
        await using var app = await CreateRestrictedTasksApp();

        var response = await app.GetTestClient().GetAsync("/tasks/");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task RestrictedTasksEndpoint_WithValidToken_ReturnsUsersTasks()
    {
        await using var app = await CreateRestrictedTasksApp();
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "valid-token");

        var response = await client.GetAsync("/tasks/");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadAsStringAsync();
        Assert.Contains("Authenticated user's task", json);
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("PATCH")]
    public async Task SettingsEndpoint_WithoutToken_ReturnsUnauthorized(string method)
    {
        await using var app = await CreateRestrictedTasksApp();

        var response = await app.GetTestClient().SendAsync(
            new HttpRequestMessage(new HttpMethod(method), "/settings/")
            {
                Content = method == "PATCH" ? JsonContent.Create(new { }) : null
            });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public void EveryEndpointOutsideSigningIn_RequiresALogin()
    {
        var builder = WebApplication.CreateBuilder();
        var modules = typeof(IModule).Assembly.GetTypes()
            .Where(type => type.IsClass && type.IsAssignableTo(typeof(IModule)) && type != typeof(AuthModule))
            .Select(type => (IModule)Activator.CreateInstance(type)!)
            .ToList();
        modules.ForEach(module => module.RegisterModule(builder.Services));
        builder.Services.AddDbContext<AppDbContext>();
        var app = builder.Build();
        modules.ForEach(module => module.MapEndpoints(app));

        var endpoints = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .ToList();

        Assert.Contains(endpoints, x => x.DisplayName!.Contains("/tasks"));
        Assert.Empty(endpoints
            .Where(x => x.Metadata.GetMetadata<IAuthorizeData>() is null
                || x.Metadata.GetMetadata<IAllowAnonymous>() is not null)
            .Select(x => x.DisplayName));
    }

    private async Task RegisterUser(string email, string password)
    {
        var result = await _authService.RegisterAsync(new RegisterRequest
        {
            Email = email,
            Password = password,
            DisplayName = "Test User"
        });
        Assert.True(result.Succeeded);

        // Signing in needs a confirmed email.
        var users = _services.GetRequiredService<UserManager<ApplicationUser>>();
        var user = (await users.FindByEmailAsync(email))!;
        Assert.True((await users.ConfirmEmailAsync(user, await users.GenerateEmailConfirmationTokenAsync(user))).Succeeded);
    }

    private static async Task<WebApplication> CreateRestrictedTasksApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddLogging();
        builder.Services.AddAuthentication(TestTokenHandler.SchemeName)
            .AddScheme<AuthenticationSchemeOptions, TestTokenHandler>(TestTokenHandler.SchemeName, null);
        builder.Services.AddAuthorization(options =>
        {
            options.AddPolicy("ApiPolicy", policy =>
            {
                policy.AuthenticationSchemes.Add(TestTokenHandler.SchemeName);
                policy.RequireAuthenticatedUser();
            });
        });
        builder.Services.AddSingleton<ITaskService, EndpointTaskService>();
        builder.Services.AddSingleton<FluentValidation.IValidator<CreateTaskRequest>, CreateTaskValidator>();
        builder.Services.AddSingleton<FluentValidation.IValidator<UpdateTaskRequest>, UpdateTaskValidator>();
        builder.Services.AddScoped<ISubtaskService, SubtaskService>();
        builder.Services.AddSingleton<FluentValidation.IValidator<CreateSubtaskRequest>, CreateSubtaskValidator>();
        builder.Services.AddSingleton<FluentValidation.IValidator<UpdateSubtaskRequest>, UpdateSubtaskValidator>();

        new SettingsModule().RegisterModule(builder.Services);
        builder.Services.AddDbContext<AppDbContext>();

        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        new TasksModule().MapEndpoints(app);
        new SettingsModule().MapEndpoints(app);
        await app.StartAsync();
        return app;
    }

    private sealed class TestTokenHandler : AuthenticationHandler<AuthenticationSchemeOptions>
    {
        public const string SchemeName = OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme;

        public TestTokenHandler(
            IOptionsMonitor<AuthenticationSchemeOptions> options,
            ILoggerFactory logger,
            UrlEncoder encoder) : base(options, logger, encoder) { }

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (Request.Headers.Authorization != "Bearer valid-token")
                return Task.FromResult(AuthenticateResult.NoResult());

            var identity = new ClaimsIdentity(
                new[] { new Claim(ClaimTypes.NameIdentifier, "authenticated-user") },
                SchemeName);
            return Task.FromResult(AuthenticateResult.Success(
                new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
        }
    }

    private sealed class EndpointTaskService : ITaskService
    {
        public Task<IEnumerable<TaskResponse>> GetTasks(GetTasksQuery query, string userId, CancellationToken ct)
        {
            Assert.Equal("authenticated-user", userId);
            return Task.FromResult<IEnumerable<TaskResponse>>(new[]
            {
                new TaskResponse { Id = Guid.NewGuid(), Title = "Authenticated user's task", LexoRank = "n" }
            });
        }

        public Task<TaskResponse> CreateTask(CreateTaskRequest request, string userId, CancellationToken ct) => throw new NotSupportedException();
        public Task<TaskResponse> GetTaskById(Guid id, string userId, CancellationToken ct) => throw new NotSupportedException();
        public Task<TaskResponse> UpdateTasks(UpdateTaskRequest request, Guid id, string userId, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteTasks(Guid id, string userId, CancellationToken ct) => throw new NotSupportedException();
        public Task<TaskResponse> SetTasksComplete(SetTaskCompleteRequest request, Guid id, string userId, CancellationToken ct) => throw new NotSupportedException();
        public Task<TaskResponse> UpdateTasksPosition(UpdateTaskPositionRequest request, Guid id, string userId, CancellationToken ct) => throw new NotSupportedException();
    }
}
