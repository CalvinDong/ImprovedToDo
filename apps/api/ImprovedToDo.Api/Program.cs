using Microsoft.AspNetCore.Identity;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);


builder.Services
    .AddAuthentication(options =>
    {
        options.DefaultScheme = IdentityConstants.ApplicationScheme;
    })
    .AddCookie(IdentityConstants.ApplicationScheme, options =>
    {
        options.LoginPath = "/login";
        options.LogoutPath = "/logout";
        options.Events.OnValidatePrincipal = LoginCookieValidation.ValidateAsync;
    });

builder.Services.AddScoped<IUserClaimsPrincipalFactory<ApplicationUser>, ApplicationUserClaimsPrincipalFactory>();
builder.Services.AddRazorPages();

// Limits on guessing passwords and on signing up. The README has the trade-offs.
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ILoginThrottle, LoginThrottle>();
builder.Services.AddSingleton<IKnownBrowsers, KnownBrowsers>();

// Ends sessions when the password or email changes.
builder.Services.AddScoped<ISessionValidator, SessionValidator>();

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = (context, _) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait))
            context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();

        return ValueTask.CompletedTask;
    };

    options.AddPolicy(AuthModule.RegistrationLimit, context => RateLimitPartition.GetFixedWindowLimiter(
        ClientNetwork.Of(context.Connection.RemoteIpAddress),
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromHours(1)
        }));
});

builder.Services
    .AddDatabase(builder.Configuration)
    .AddAuthorization()
    .AddIdentityServices()
    .AddOpenIddictServices(builder.Configuration, builder.Environment)
    .AddValidation()
    .AddSwaggerDocs()
    .RegisterModules()
    .AddCors(builder.Configuration);


var app = builder.Build();

app.UseGlobalExceptionHandling();

using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    await DbSeeder.SeedAsync(services);
}

if (app.Environment.IsDevelopment())
{
  app.UseSwagger();

  app.UseSwaggerUI(options =>
  {
    options.OAuthClientId("swagger");
    options.OAuthScopes("api", "offline_access");
    options.OAuthUsePkce();
  });
}

app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRouting();

app.UseCors("SpaCors");
// After CORS, so that the frontend can read a refusal.
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapRazorPages();

app.MapGet("/", () => "Server running");

app.MapEndpoints();

app.Run();
