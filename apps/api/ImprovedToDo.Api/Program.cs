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

// Sessions end on logging out, on running out of time, and when the password or email changes.
builder.Services.AddScoped<ISessionValidator, SessionValidator>();
builder.Services.AddScoped<ISessions, Sessions>();

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = (context, _) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait))
            context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();

        return ValueTask.CompletedTask;
    };

    // Shared by the sign-up page and endpoint. Only what is submitted counts, not opening the form.
    options.AddPolicy(AuthModule.RegistrationLimit, context => PerHour(context, 10));

    // Asking for a confirmation or reset email. Each address that is asked about has a limit too.
    options.AddPolicy(AuthModule.EmailLimit, context => PerHour(context, 10));
});

builder.Services.AddHsts(options =>
{
    options.MaxAge = TimeSpan.FromDays(30);
    options.IncludeSubDomains = false;
    options.Preload = false;
});

builder.Services
    .AddDataProtectionKeys(builder.Configuration, builder.Environment)
    .AddEmailServices(builder.Configuration, builder.Environment)
    .AddDatabase(builder.Configuration)
    .AddAuthorization()
    .AddIdentityServices()
    .AddOpenIddictServices(builder.Configuration, builder.Environment)
    .AddValidation()
    .AddSwaggerDocs()
    .RegisterModules()
    .AddCors(builder.Configuration);


var app = builder.Build();

// First, so that error responses have them too.
app.UseSecurityHeaders(new Uri(app.Configuration["ApplicationUrls:Spa"]!).GetLeftPart(UriPartial.Authority));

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

// Tells browsers to use only HTTPS for the API from then on. Not on a developer's
// machine, and not for subdomains or the preload list, which are hard to take back.
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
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


static RateLimitPartition<string> PerHour(HttpContext context, int permits) =>
    HttpMethods.IsPost(context.Request.Method)
        ? RateLimitPartition.GetFixedWindowLimiter(
            ClientNetwork.Of(context.Connection.RemoteIpAddress),
            _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromHours(1) })
        : RateLimitPartition.GetNoLimiter("not-submitted");
