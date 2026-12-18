using System.Security.Claims;
using Microsoft.AspNetCore.Identity;

public enum LoginResultStatus
{
    Authenticated,
    InvalidInput,
    AccessDenied,
    LoginRequired,
    ExternalLoginRequired
}

public sealed class LoginResult
{
    public LoginResultStatus Status { get; init; }
    public ClaimsPrincipal? Principal { get; init; }
    public string? Error { get; init; }
    public string? AuthenticationScheme { get; init; }
}

public static class AuthErrors
{
    /// <summary>A link from an email that is wrong, used or expired. Which it is isn't said.</summary>
    public static IdentityResult InvalidToken { get; } = IdentityResult.Failed(new IdentityError
    {
        Code = nameof(IdentityErrorDescriber.InvalidToken),
        Description = "This link is no longer valid."
    });

    /// <summary>The current password given when changing it was wrong. Identity's own code for it.</summary>
    public static IdentityResult WrongPassword { get; } = IdentityResult.Failed(new IdentityError
    {
        Code = nameof(IdentityErrorDescriber.PasswordMismatch),
        Description = "That isn't your current password."
    });

    public static IdentityResult PasswordUnchanged { get; } = IdentityResult.Failed(new IdentityError
    {
        Code = "PasswordUnchanged",
        Description = "Choose a password that is different from your current one."
    });
}
