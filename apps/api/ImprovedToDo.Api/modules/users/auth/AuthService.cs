using System.Security.Claims;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using OpenIddict.Abstractions;
using OpenIddict.Core;

public class AuthService : IAuthService
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly IAccountEmails _emails;

    public AuthService(
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        IAccountEmails emails)
    {
        _userManager = userManager;
        _signInManager = signInManager;
        _emails = emails;
    }

    public async Task<IdentityResult> RegisterAsync(RegisterRequest request)
    {
        var user = new ApplicationUser
        {
            DisplayName = request.DisplayName,
            Email = request.Email,
            UserName = request.Email,
            CreatedAt = DateTimeOffset.UtcNow
        };
        
        if (string.IsNullOrEmpty(user.DisplayName)){
            user.DisplayName = request.Email;
        }

        // First, so that a weak password is refused the same for any address.
        var passwordProblems = await PasswordProblems(user, request.Password);
        if (passwordProblems.Count > 0)
            return IdentityResult.Failed([.. passwordProblems]);

        if (await _userManager.FindByEmailAsync(request.Email) is { } existing)
        {
            await Remind(existing, request.Password);
            return IdentityResult.Success;
        }

        var result = await _userManager.CreateAsync(user, request.Password);
        if (result.Succeeded)
        {
            await _emails.SendConfirmation(user);
            return result;
        }

        // Someone else signed up with it between the two checks.
        if (result.Errors.All(error => error.Code is nameof(IdentityErrorDescriber.DuplicateEmail)
                or nameof(IdentityErrorDescriber.DuplicateUserName))
            && await _userManager.FindByEmailAsync(request.Email) is { } raced)
        {
            await Remind(raced, request.Password);
            return IdentityResult.Success;
        }

        return result;
    }

    public async Task ForgotPasswordAsync(string email)
    {
        if (await _userManager.FindByEmailAsync(email) is not { } user) return;

        // A reset link is for the owner of an address that has been confirmed.
        if (user.EmailConfirmed) await _emails.SendPasswordReset(user);
        else await _emails.SendConfirmation(user);
    }

    public async Task ResendConfirmationAsync(string email)
    {
        if (await _userManager.FindByEmailAsync(email) is not { } user) return;

        if (user.EmailConfirmed) await _emails.SendAlreadyRegistered(user);
        else await _emails.SendConfirmation(user);
    }

    public async Task<IdentityResult> ChangePasswordAsync(ApplicationUser user, string currentPassword, string newPassword)
    {
        // First, so that a wrong current password is the one failure that was a guess at it.
        if (!await _userManager.CheckPasswordAsync(user, currentPassword))
            return AuthErrors.WrongPassword;

        if (currentPassword == newPassword)
            return AuthErrors.PasswordUnchanged;

        // Changes the security stamp, which ends every session of the user, this one too.
        var result = await _userManager.ChangePasswordAsync(user, currentPassword, newPassword);
        if (result.Succeeded) await _emails.SendPasswordChanged(user);

        return result;
    }

    public async Task<IdentityResult> ConfirmEmailAsync(string? userId, string? encodedToken)
    {
        var token = AuthLinks.Decode(encodedToken);
        if (userId is null || token is null || await _userManager.FindByIdAsync(userId) is not { } user)
            return AuthErrors.InvalidToken;

        var result = await _userManager.ConfirmEmailAsync(user, token);
        return result.Succeeded ? result : AuthErrors.InvalidToken;
    }

    public async Task<IdentityResult> ResetPasswordAsync(string? userId, string? encodedToken, string newPassword)
    {
        var token = AuthLinks.Decode(encodedToken);
        if (userId is null || token is null || await _userManager.FindByIdAsync(userId) is not { } user)
            return AuthErrors.InvalidToken;

        // Identity checks the link before the password, and only a change of password
        // uses it up, so a weak one can be corrected without asking for another email.
        var result = await _userManager.ResetPasswordAsync(user, token, newPassword);
        if (!result.Succeeded)
        {
            return result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.InvalidToken))
                ? AuthErrors.InvalidToken
                : result;
        }

        // Reading the email to get the link shows the address is theirs.
        if (!user.EmailConfirmed)
        {
            user.EmailConfirmed = true;
            await _userManager.UpdateAsync(user);
        }

        return result;
    }

    public async Task<ClaimsPrincipal> LoginAsync(LoginRequest request)
    {
        var user = await _userManager.FindByNameAsync(request.Email);
        
        if (user == null || !await _userManager.CheckPasswordAsync(user, request.Password) || !user.EmailConfirmed)
        {
            return null;
        }

        var principal = await _signInManager.CreateUserPrincipalAsync(user);
        
        return principal;
    }

    public async Task<LoginResult> Auth(HttpContext context){
        var request = context.GetOpenIddictServerRequest();

        if (request is null)
        {
            return new LoginResult
            {
                Status = LoginResultStatus.InvalidInput,
                Error = "OppenIddict Request could not be retrieved."
            };
        }

        // Check whether the user already has an Identity auth cookie.
        var authenticationResult = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);

        // If the user is not logged in, send them to the login page.
        if (!authenticationResult.Succeeded)
        {
            return new LoginResult
            {
                Status = LoginResultStatus.LoginRequired,
            };
        }

        // Retrieve the user represented by the cookie principal.
        var user = await _userManager.GetUserAsync(authenticationResult.Principal!);

        if (user is null)
        {
            return new LoginResult
            {
                Status = LoginResultStatus.AccessDenied,
            };
        }

        // Create the principal that OpenIddict will use to generate tokens/code.
        var principal = await _signInManager.CreateUserPrincipalAsync(user);
        
        principal.SetClaim(OpenIddictConstants.Claims.Subject, user.Id);
        principal.SetClaim(OpenIddictConstants.Claims.Name, user.DisplayName);

        // The session is the cookie's, so going through here again doesn't lengthen it.
        var loginCookie = authenticationResult.Principal!;
        principal.SetClaim(Sessions.EndsClaim, loginCookie.FindFirstValue(Sessions.EndsClaim));

        // Copy the scopes requested by the client, e.g. "api".
        principal.SetScopes(request.GetScopes());

        // Optional but strongly recommended: control which claims go where.
        foreach (var claim in principal.Claims)
        {
            claim.SetDestinations(ClaimsHelper.GetDestinations(claim, principal));
        }

        // Given one, OpenIddict uses it rather than making an authorization of its own.
        principal.SetAuthorizationId(loginCookie.FindFirstValue(Sessions.IdClaim));

        return new LoginResult
        {
            Status = LoginResultStatus.Authenticated,
            Principal = principal
        };
    }

    private async Task<List<IdentityError>> PasswordProblems(ApplicationUser user, string password)
    {
        var problems = new List<IdentityError>();
        foreach (var validator in _userManager.PasswordValidators)
        {
            var result = await validator.ValidateAsync(_userManager, user, password);
            if (!result.Succeeded) problems.AddRange(result.Errors);
        }

        return problems;
    }

    // Sent to an address that has an account. Hashing the password too is the work
    // that making an account takes, so that how long this took doesn't say which it was.
    private async Task Remind(ApplicationUser existing, string password)
    {
        _userManager.PasswordHasher.HashPassword(existing, password);

        if (existing.EmailConfirmed) await _emails.SendAlreadyRegistered(existing);
        else await _emails.SendConfirmation(existing);
    }
}