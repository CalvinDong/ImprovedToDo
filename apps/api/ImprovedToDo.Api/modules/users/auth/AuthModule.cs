using Microsoft.AspNetCore.Identity;
using OpenIddict.Server.AspNetCore;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;

public class AuthModule : IModule
{
  /// <summary>The rate limit on signing up, set in Program.cs.</summary>
  public const string RegistrationLimit = "registration";

  /// <summary>The rate limit on asking for emails to be sent, set in Program.cs.</summary>
  public const string EmailLimit = "email";

  public IServiceCollection RegisterModule(IServiceCollection services)
  {
    services.AddScoped<IAuthService, AuthService>();
    services.AddScoped<IAccountEmails, AccountEmails>();
    services.AddSingleton<AuthLinks>();
    services.AddSingleton<IMailThrottle, MailThrottle>();
    services.AddScoped<SignInManager<ApplicationUser>, SignInManager<ApplicationUser>>();
    return services;
  }

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
      var group = endpoints.MapGroup("/auth");

      // REGISTER
      group.MapPost("/register", async (RegisterRequest request, IAuthService authService) =>
      {
        var result = await authService.RegisterAsync(request);

        if (!result.Succeeded) 
          return Results.BadRequest(result.Errors);

        // The same for an address that already has an account, which mustn't be told.
        return Results.Ok("Check your email to finish creating your account.");
      }).RequireRateLimiting(RegistrationLimit);
        
      endpoints.MapMethods("/connect/authorize", new[] { "GET", "POST" }, async (IAuthService authService, HttpContext context) =>
      {
        var result = await authService.Auth(context);
        
        return result.Status switch {
          LoginResultStatus.Authenticated => 
            Results.SignIn(result.Principal!, authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme),

          LoginResultStatus.InvalidInput => 
            Results.BadRequest(new { error = result.Error}),

          LoginResultStatus.AccessDenied => 
            Results.Forbid(authenticationSchemes: new[] { OpenIddictServerAspNetCoreDefaults.AuthenticationScheme }),

          LoginResultStatus.LoginRequired => 
            Results.Challenge(
                authenticationSchemes: new[] { IdentityConstants.ApplicationScheme },
                properties: new AuthenticationProperties
                {
                  RedirectUri = context.Request.PathBase +
                                context.Request.Path +
                                context.Request.QueryString
              }
            ),

            LoginResultStatus.ExternalLoginRequired => 
                Results.Challenge(
                authenticationSchemes: new[]
                {
                    result.AuthenticationScheme!
                }),

            _ => Results.Problem("Unexpected result.")
          };
        });
        
        endpoints.MapPost("/logout", async (HttpContext context, ISessions sessions) =>
        {
            await sessions.EndCurrent(context.User, context.RequestAborted);
            await context.SignOutAsync(IdentityConstants.ApplicationScheme);
            return Results.Redirect("/");
        });

        endpoints.MapMethods("/connect/logout", new[] { "GET", "POST" }, async (HttpContext context, ISessions sessions) =>
        {
          var request = context.GetOpenIddictServerRequest();

          await sessions.EndCurrent(context.User, context.RequestAborted);
          await context.SignOutAsync(IdentityConstants.ApplicationScheme);

          if (!string.IsNullOrWhiteSpace(request?.PostLogoutRedirectUri))
          {
              return Results.Redirect(request.PostLogoutRedirectUri);
          }

          return Results.Redirect("/");
        });

        endpoints.MapGet("/secure", async(HttpContext context) =>
        {
          return Results.Ok(new
          {
            context.Request.Path,
            Authenticated = context.User.Identity?.IsAuthenticated ?? false,
            username = context.User.Identity?.Name,
            Claims = context.User.Claims.Select(c => new { c.Type, c.Value })
          });
        }).RequireAuthorization();

        return endpoints;
    }
}