using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace ImprovedToDo.Pages;

// For someone signed in, as shown by the login cookie. Without it the sign-in page
// comes first and then brings them back here, which is also asking for the password
// again before it can be changed. Tokens alone, as the app holds, don't open it.
[Authorize]
public class ChangePasswordModel(
    IAuthService authService,
    UserManager<ApplicationUser> userManager,
    ILoginThrottle throttle,
    ISessions sessions,
    AuthLinks links) : PageModel
{
    [BindProperty]
    public InputModel Input { get; set; } = new();

    public bool Done { get; private set; }

    public List<string> Errors { get; } = [];

    public string SignInUrl => links.SignIn();

    public string CancelUrl => links.Profile();

    public class InputModel
    {
        // Capped, as hashing takes as long as the password does.
        [Required, StringLength(128)]
        public string CurrentPassword { get; set; } = string.Empty;

        [Required, StringLength(128)]
        public string NewPassword { get; set; } = string.Empty;

        public string? ConfirmPassword { get; set; }
    }

    public void OnGet()
    {
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (!ModelState.IsValid)
        {
            Errors.Add("Enter your current password and a new one, each under 128 characters.");
            return Page();
        }

        if (Input.NewPassword != Input.ConfirmPassword)
        {
            Errors.Add("The new passwords don't match.");
            return Page();
        }

        // From the login cookie, never from the form, so it can only be the signed-in user's own.
        var user = await userManager.GetUserAsync(User);
        if (user is null) return Challenge();

        // Guessing the current password is guessing the password, so it has the sign-in limits.
        // The counts are shared with signing in, and this is counted before it is checked.
        var attempt = throttle.Begin(userManager.NormalizeEmail(user.Email)!, HttpContext.Connection.RemoteIpAddress);
        if (attempt.RetryAfter is { } wait)
            return TooManyAttempts(wait);

        var result = await authService.ChangePasswordAsync(user, Input.CurrentPassword, Input.NewPassword);

        // Only a wrong current password was a guess. A weak new one means the current was right.
        if (!result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.PasswordMismatch)))
            attempt.Succeeded();

        if (!result.Succeeded)
        {
            Errors.AddRange(result.Errors.Select(error => error.Description));
            return Page();
        }

        // The changed password has already ended every session. This takes this one's
        // record and cookie away too, as signing out does.
        await sessions.EndCurrent(User, HttpContext.RequestAborted);
        await HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);

        Done = true;
        return Page();
    }

    private PageResult TooManyAttempts(TimeSpan wait)
    {
        var minutes = (int)Math.Ceiling(wait.TotalMinutes);

        Response.StatusCode = StatusCodes.Status429TooManyRequests;
        Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();
        Errors.Add($"Too many attempts. Try again in {minutes} {(minutes == 1 ? "minute" : "minutes")}.");
        return Page();
    }
}
