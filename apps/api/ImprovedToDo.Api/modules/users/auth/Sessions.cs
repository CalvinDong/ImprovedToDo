using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using OpenIddict.Abstractions;
using OpenIddict.Server;
using static OpenIddict.Abstractions.OpenIddictConstants;

// One sign-in on one browser is one session, kept as an OpenIddict
// authorization. The login cookie and every code and token from that sign-in
// carry its id, so revoking it ends them all.

public interface ISessions
{
    /// <summary>Makes a session, and what its login cookie needs.</summary>
    Task<NewSession> Start(string userId, bool remember, CancellationToken ct);

    /// <summary>Ends the session of a login cookie, if it has one.</summary>
    Task EndCurrent(ClaimsPrincipal loginCookie, CancellationToken ct);

    Task End(string? sessionId, CancellationToken ct);
}

public sealed record NewSession(IReadOnlyList<Claim> Claims, AuthenticationProperties CookieProperties);

public sealed class Sessions(IOpenIddictAuthorizationManager authorizations, TimeProvider time) : ISessions
{
    public const string IdClaim = "session_id";
    public const string EndsClaim = "session_ends";

    private static readonly TimeSpan RememberedLength = TimeSpan.FromDays(30);
    private static readonly TimeSpan Length = TimeSpan.FromHours(24);

    public async Task<NewSession> Start(string userId, bool remember, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var endsAt = now + (remember ? RememberedLength : Length);

        // Permanent, as OpenIddict's pruning removes ad hoc ones once their tokens go.
        var session = await authorizations.CreateAsync(new OpenIddictAuthorizationDescriptor
        {
            Subject = userId,
            Status = Statuses.Valid,
            Type = AuthorizationTypes.Permanent,
            CreationDate = now
        }, ct);

        return new NewSession(
            [
                new Claim(IdClaim, (await authorizations.GetIdAsync(session, ct))!),
                new Claim(EndsClaim, endsAt.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture))
            ],
            new AuthenticationProperties
            {
                IsPersistent = remember,
                ExpiresUtc = endsAt,
                // Being used mustn't make it last any longer.
                AllowRefresh = false
            });
    }

    public Task EndCurrent(ClaimsPrincipal loginCookie, CancellationToken ct) =>
        End(loginCookie.FindFirstValue(IdClaim), ct);

    public async Task End(string? sessionId, CancellationToken ct)
    {
        if (sessionId is null) return;

        if (await authorizations.FindByIdAsync(sessionId, ct) is { } session)
            await authorizations.TryRevokeAsync(session, ct);
    }

    /// <summary>How long is left of the session a cookie or token came from. None, if it has no end.</summary>
    public static TimeSpan TimeLeft(ClaimsPrincipal? principal, DateTimeOffset now) =>
        long.TryParse(principal?.FindFirst(EndsClaim)?.Value, CultureInfo.InvariantCulture, out var endsAt)
            ? DateTimeOffset.FromUnixTimeSeconds(endsAt) - now
            : TimeSpan.Zero;
}

/// <summary>Ends the whole session when one of its tokens is revoked, as Log out does.</summary>
public sealed class EndSessionOnTokenRevocation(ISessions sessions, IOpenIddictApplicationManager clients)
    : IOpenIddictServerHandler<OpenIddictServerEvents.ValidateTokenContext>
{
    // Once the token is known to be genuine, but before OpenIddict turns down one
    // already used. A thief may have renewed it, and logging out must still work.
    public static OpenIddictServerHandlerDescriptor Descriptor { get; } =
        OpenIddictServerHandlerDescriptor.CreateBuilder<OpenIddictServerEvents.ValidateTokenContext>()
            .UseScopedHandler<EndSessionOnTokenRevocation>()
            .SetOrder(OpenIddictServerHandlers.Protection.ValidateTokenEntry.Descriptor.Order - 500)
            .Build();

    public async ValueTask HandleAsync(OpenIddictServerEvents.ValidateTokenContext context)
    {
        if (context.EndpointType != OpenIddictServerEndpointType.Revocation) return;
        if (context.Principal is not { } principal || context.Request?.ClientId is not { } clientId) return;

        // Only the client the token was issued to, and only if it may revoke.
        // OpenIddict's own checks would come too late, after the session had ended.
        if (!principal.HasPresenter(clientId)) return;
        if (await clients.FindByClientIdAsync(clientId, context.CancellationToken) is not { } client) return;
        if (!await clients.HasPermissionAsync(client, Permissions.Endpoints.Revocation, context.CancellationToken)) return;

        await sessions.End(principal.GetAuthorizationId(), context.CancellationToken);
    }
}
