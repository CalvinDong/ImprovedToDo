using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.RateLimiting;

namespace ImprovedToDo.Pages;

[EnableRateLimiting(AuthModule.RegistrationLimit)]
public class RegisterModel(IAuthService authService) : PageModel
{
    [BindProperty]
    public InputModel Input { get; set; } = new();

    /// <summary>Shown whether the address was new or already had an account.</summary>
    public bool Accepted { get; private set; }

    public List<string> Errors { get; } = [];

    public class InputModel
    {
        [StringLength(100)]
        public string? DisplayName { get; set; }

        [Required, StringLength(256)]
        public string Email { get; set; } = string.Empty;

        // Capped, as hashing takes as long as the password does.
        [Required, StringLength(128)]
        public string Password { get; set; } = string.Empty;

        public string? ConfirmPassword { get; set; }
    }

    public void OnGet()
    {
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (!ModelState.IsValid)
        {
            Errors.Add("Enter an email and a password, with the password under 128 characters.");
            return Page();
        }

        if (Input.Password != Input.ConfirmPassword)
        {
            Errors.Add("The passwords don't match.");
            return Page();
        }

        var result = await authService.RegisterAsync(new RegisterRequest
        {
            DisplayName = Input.DisplayName?.Trim() ?? "",
            Email = Input.Email.Trim(),
            Password = Input.Password
        });

        if (!result.Succeeded)
        {
            Errors.AddRange(result.Errors.Select(error => error.Description));
            return Page();
        }

        Accepted = true;
        return Page();
    }
}
