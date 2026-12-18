using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using OpenIddict.EntityFrameworkCore.Models;
using OpenIddict.Server;
using OpenIddict.Validation;
using static OpenIddict.Abstractions.OpenIddictConstants;

// A session lasts until it runs out of time, is logged out, or the user's
// security stamp changes, as it does with the password or email.
// LoginCookieValidation checks the cookie, and this checks the tokens.

public interface ISessionValidator
{
    /// <summary>The user's security stamp as it is now, or null if they or the session are gone.</summary>
    Task<string?> GetCurrentStamp(string? userId, string? sessionId, CancellationToken ct);

    /// <summary>The same for an access token, and null too if that token was revoked.</summary>
    Task<string?> GetCurrentStampForToken(string? userId, string? sessionId, string? tokenId, CancellationToken ct);
}

public sealed class SessionValidator(AppDbContext context) : ISessionValidator
{
    public async Task<string?> GetCurrentStamp(string? userId, string? sessionId, CancellationToken ct)
    {
        if (userId is null || sessionId is null) return null;

        return await UsersInSession(userId, sessionId)
            .Select(user => user.SecurityStamp)
            .SingleOrDefaultAsync(ct);
    }

    // A token is revoked on its own when an older refresh token is replayed.
    public async Task<string?> GetCurrentStampForToken(
        string? userId, string? sessionId, string? tokenId, CancellationToken ct)
    {
        if (userId is null || sessionId is null || tokenId is null) return null;

        return await UsersInSession(userId, sessionId)
            .Where(user => context.Set<OpenIddictEntityFrameworkCoreToken>()
                .Any(token => token.Id == tokenId && token.Status == Statuses.Valid))
            .Select(user => user.SecurityStamp)
            .SingleOrDefaultAsync(ct);
    }

    // One query, as it runs on every request. Not through UserManager, which
    // would load and track the whole user.
    private IQueryable<ApplicationUser> UsersInSession(string userId, string sessionId) =>
        context.Users.Where(user => user.Id == userId
            && context.Set<OpenIddictEntityFrameworkCoreAuthorization>().Any(session =>
                session.Id == sessionId
                && session.Subject == userId
                && session.Type == AuthorizationTypes.Permanent
                && session.Status == Statuses.Valid));
}

public static class SessionFingerprint
{
    public const string ClaimType = "session_fingerprint";

    // Access tokens get a hash, as Identity makes reset codes from the stamp itself.
    public static string Of(string stamp) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(stamp)));
}

/// <summary>Checks the session whenever a code or refresh token is exchanged for new tokens.</summary>
public sealed class CheckSessionOnTokenExchange(
    ISessionValidator sessions,
    IOptions<IdentityOptions> identity,
    TimeProvider time)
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
        var current = await sessions.GetCurrentStamp(
            principal?.GetClaim(Claims.Subject), principal?.GetAuthorizationId(), context.CancellationToken);
        var timeLeft = Sessions.TimeLeft(principal, time.GetUtcNow());

        if (principal is null || issued is null || issued != current || timeLeft <= TimeSpan.Zero)
        {
            context.Reject(Errors.InvalidGrant, "The session has ended.");
            return;
        }

        principal.SetClaim(SessionFingerprint.ClaimType, SessionFingerprint.Of(current));
        foreach (var claim in principal.FindAll(SessionFingerprint.ClaimType))
            claim.SetDestinations(Destinations.AccessToken);

        // Until the session's end, so that being idle doesn't end it sooner.
        principal.SetRefreshTokenLifetime(timeLeft);
    }
}

/// <summary>Checks the session on every API request.</summary>
public sealed class CheckSessionOnApiRequest(ISessionValidator sessions, TimeProvider time)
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
        var current = await sessions.GetCurrentStampForToken(
            principal.GetClaim(Claims.Subject),
            principal.GetAuthorizationId(),
            principal.GetTokenId(),
            context.CancellationToken);
        var hasTimeLeft = Sessions.TimeLeft(principal, time.GetUtcNow()) > TimeSpan.Zero;

        // A token without a fingerprint gets one by refreshing.
        if (issued is null || current is null || issued != SessionFingerprint.Of(current) || !hasTimeLeft)
            context.Reject(Errors.InvalidToken, "The session has ended.");
    }
}
