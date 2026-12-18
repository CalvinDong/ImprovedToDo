using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace ImprovedToDo.Pages;

public class LoginModel : PageModel
{
    // The hash of a random password, for when no one has the email.
    private static string? _unknownUserHash;

    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly ILoginThrottle _throttle;
    private readonly IKnownBrowsers _knownBrowsers;
    private readonly ISessions _sessions;

    public LoginModel(
        SignInManager<ApplicationUser> signInManager,
        UserManager<ApplicationUser> userManager,
        ILoginThrottle throttle,
        IKnownBrowsers knownBrowsers,
        ISessions sessions)
    {
        _signInManager = signInManager;
        _userManager = userManager;
        _throttle = throttle;
        _knownBrowsers = knownBrowsers;
        _sessions = sessions;
        // Made as the form first opens, so that no sign-in waits for it.
        _unknownUserHash ??= userManager.PasswordHasher.HashPassword(new ApplicationUser(), Guid.NewGuid().ToString());
    }

    [BindProperty]
    public InputModel Input { get; set; } = new();

    [BindProperty(SupportsGet = true)]
    public string? ReturnUrl { get; set; }

    public string? ErrorMessage { get; set; }

    /// <summary>The password was right, but the email isn't confirmed yet.</summary>
    public bool NeedsConfirmation { get; set; }

    public class InputModel
    {
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public bool RememberMe { get; set; }
    }

    public void OnGet(string? returnUrl = null)
    {
        ReturnUrl = returnUrl;
    }

    public async Task<IActionResult> OnPostAsync(string? returnUrl = null)
    {
        ReturnUrl = returnUrl;

        if (string.IsNullOrWhiteSpace(Input.Email) || string.IsNullOrWhiteSpace(Input.Password))
        {
            ErrorMessage = "Email and password are required.";
            return Page();
        }

        // Normalized as the lookup does, so changing capitals doesn't start a new count.
        var account = _userManager.NormalizeEmail(Input.Email)!;

        // Only a genuine cookie costs a lookup before the limits are checked.
        var browser = _knownBrowsers.Read(Request, account);
        var user = browser is null ? null : await _userManager.FindByEmailAsync(Input.Email);

        var attempt = browser is not null && browser.IsFor(user)
            ? _throttle.BeginFromKnownBrowser(browser.Id)
            : _throttle.Begin(account, HttpContext.Connection.RemoteIpAddress);
        if (attempt.RetryAfter is { } wait)
            return TooManyAttempts(wait);

        user ??= await _userManager.FindByEmailAsync(Input.Email);

        // An unknown email takes exactly the same path, with a user no password fits.
        // Doing only similar work took up to 8 ms more or less, which timing could
        // use to find who has an account.
        var result = await _signInManager.CheckPasswordSignInAsync(
            user ?? new ApplicationUser { PasswordHash = _unknownUserHash, LockoutEnabled = true },
            Input.Password,
            lockoutOnFailure: false); // The throttle's job, as lockout misses simultaneous guesses.

        if (user is null || !result.Succeeded)
        {
            ErrorMessage = "Invalid email or password.";
            return Page();
        }

        attempt.Succeeded();

        // Only now, as the password is right, so this tells no one but the owner. Identity's
        // RequireConfirmedEmail would say it first, to anyone, for any address.
        if (!await _userManager.IsEmailConfirmedAsync(user))
        {
            ErrorMessage = "Confirm your email to sign in. We sent a link when you signed up.";
            NeedsConfirmation = true;
            return Page();
        }

        await _sessions.EndCurrent(User, HttpContext.RequestAborted);
        var session = await _sessions.Start(user.Id, Input.RememberMe, HttpContext.RequestAborted);
        await _signInManager.SignInWithClaimsAsync(user, session.CookieProperties, session.Claims);
        _knownBrowsers.Remember(HttpContext, user, account);

        // Important: only allow local return URLs
        if (!string.IsNullOrEmpty(returnUrl) && Url.IsLocalUrl(returnUrl))
            return LocalRedirect(returnUrl);

        return Redirect("/");
    }

    private PageResult TooManyAttempts(TimeSpan wait)
    {
        var minutes = (int)Math.Ceiling(wait.TotalMinutes);

        Response.StatusCode = StatusCodes.Status429TooManyRequests;
        Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();
        ErrorMessage = $"Too many sign-in attempts. Try again in {minutes} {(minutes == 1 ? "minute" : "minutes")}.";
        return Page();
    }
}