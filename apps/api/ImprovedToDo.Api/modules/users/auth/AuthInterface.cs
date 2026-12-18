using System.Security.Claims;
using Microsoft.AspNetCore.Identity;

public interface IAuthService
{
    /// <summary>
    /// Succeeds, whether the address is new or has an account, as which it is
    /// mustn't be told. Fails only for what doesn't depend on that, as a weak password does.
    /// </summary>
    Task<IdentityResult> RegisterAsync(RegisterRequest request);

    /// <summary>Emails what the address needs, if it has an account. Says nothing either way.</summary>
    Task ForgotPasswordAsync(string email);

    /// <summary>Emails a new confirmation link to an account that hasn't confirmed, if there is one.</summary>
    Task ResendConfirmationAsync(string email);

    /// <summary>
    /// Changes the password of a signed-in user, who has to give the current one. Fails with
    /// <see cref="AuthErrors.WrongPassword"/> for a wrong current password, which is the only
    /// failure that was a guess at it. Ends every session of the user, and emails them.
    /// </summary>
    Task<IdentityResult> ChangePasswordAsync(ApplicationUser user, string currentPassword, string newPassword);

    /// <summary>Fails with <see cref="AuthErrors.InvalidToken"/> for a link that is wrong, used or expired.</summary>
    Task<IdentityResult> ConfirmEmailAsync(string? userId, string? encodedToken);

    /// <summary>
    /// Fails with <see cref="AuthErrors.InvalidToken"/> for a link that is wrong, used or
    /// expired, and otherwise with the password's problems, which leave the link usable.
    /// </summary>
    Task<IdentityResult> ResetPasswordAsync(string? userId, string? encodedToken, string newPassword);
    Task<ClaimsPrincipal> LoginAsync(LoginRequest request);
    Task<LoginResult> Auth(HttpContext context);
}