using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;

// Not Identity's SecurityStampValidator, which signs out of two-factor schemes
// this app doesn't register, and so fails with a 500.
public static class LoginCookieValidation
{
    public static async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var signInManager = context.HttpContext.RequestServices.GetRequiredService<SignInManager<ApplicationUser>>();

        // This loads the user for the whole request, so /connect/authorize acts on the
        // stamp that was checked here, even if it changes meanwhile.
        if (await signInManager.ValidateSecurityStampAsync(context.Principal) is { } user
            && await IsInSession(context, user.Id))
        {
            return;
        }

        context.RejectPrincipal();
        await context.HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
    }

    // The time limit needs no check, as the cookie itself expires at the session's end.
    private static async Task<bool> IsInSession(CookieValidatePrincipalContext context, string userId)
    {
        var sessionId = context.Principal?.FindFirst(Sessions.IdClaim)?.Value;
        return await context.HttpContext.RequestServices.GetRequiredService<ISessionValidator>()
            .GetCurrentStamp(userId, sessionId, context.HttpContext.RequestAborted) is not null;
    }
}
