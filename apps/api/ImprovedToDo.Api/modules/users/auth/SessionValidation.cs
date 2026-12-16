using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using OpenIddict.Server;
using OpenIddict.Validation;
using static OpenIddict.Abstractions.OpenIddictConstants;

// A session lasts only as long as the security stamp it started with, which
// Identity changes with the password or email. LoginCookieValidation checks the
// cookie, and this checks the tokens.

public interface ISessionValidator
{
    /// <summary>The user's security stamp as it is now, or null if there's no such user.</summary>
    Task<string?> GetCurrentStamp(string? userId, CancellationToken ct);
}

public sealed class SessionValidator(AppDbContext context) : ISessionValidator
{
    // Not through UserManager, which would load and track the whole user on every request.
    public async Task<string?> GetCurrentStamp(string? userId, CancellationToken ct)
    {
        if (userId is null) return null;

        return await context.Users
            .Where(user => user.Id == userId)
            .Select(user => user.SecurityStamp)
            .SingleOrDefaultAsync(ct);
    }
}

public static class SessionFingerprint
{
    public const string ClaimType = "session_fingerprint";

    // Access tokens get a hash, as Identity makes reset codes from the stamp itself.
    public static string Of(string stamp) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(stamp)));
}

/// <summary>Checks the session whenever a code or refresh token is exchanged for new tokens.</summary>
public sealed class CheckSessionOnTokenExchange(ISessionValidator sessions, IOptions<IdentityOptions> identity)
    : IOpenIddictServerHandler<OpenIddictServerEvents.HandleTokenRequestContext>
{
    // Late, as OpenIddict has to attach the code's or refresh token's principal first.
    public static OpenIddictServerHandlerDescriptor Descriptor { get; } =
        OpenIddictServerHandlerDescriptor.CreateBuilder<OpenIddictServerEvents.HandleTokenRequestContext>()
            .UseScopedHandler<CheckSessionOnTokenExchange>()
            .SetOrder(int.MaxValue - 1000)
            .Build();

    public async ValueTask HandleAsync(OpenIddictServerEvents.HandleTokenRequestContext context)
    {
        var principal = context.Principal;

        // Both codes and refresh tokens carry the stamp, as only the server can read them.
        var issued = principal?.GetClaim(identity.Value.ClaimsIdentity.SecurityStampClaimType);
        var current = await sessions.GetCurrentStamp(principal?.GetClaim(Claims.Subject), context.CancellationToken);

        if (principal is null || issued is null || issued != current)
        {
            context.Reject(Errors.InvalidGrant, "The session has ended.");
            return;
        }

        principal.SetClaim(SessionFingerprint.ClaimType, SessionFingerprint.Of(current));
        foreach (var claim in principal.FindAll(SessionFingerprint.ClaimType))
            claim.SetDestinations(Destinations.AccessToken);
    }
}

/// <summary>Checks the session on every API request.</summary>
public sealed class CheckSessionOnApiRequest(ISessionValidator sessions)
    : IOpenIddictValidationHandler<OpenIddictValidationEvents.ProcessAuthenticationContext>
{
    // Late, as OpenIddict has to validate the token first.
    public static OpenIddictValidationHandlerDescriptor Descriptor { get; } =
        OpenIddictValidationHandlerDescriptor.CreateBuilder<OpenIddictValidationEvents.ProcessAuthenticationContext>()
            .UseScopedHandler<CheckSessionOnApiRequest>()
            .SetOrder(int.MaxValue - 1000)
            .Build();

    public async ValueTask HandleAsync(OpenIddictValidationEvents.ProcessAuthenticationContext context)
    {
        if (context.AccessTokenPrincipal is not { } principal) return;

        var issued = principal.GetClaim(SessionFingerprint.ClaimType);
        var current = await sessions.GetCurrentStamp(principal.GetClaim(Claims.Subject), context.CancellationToken);

        // A token from before this check has no fingerprint, and gets one by refreshing.
        if (issued is null || current is null || issued != SessionFingerprint.Of(current))
            context.Reject(Errors.InvalidToken, "The session has ended.");
    }
}
