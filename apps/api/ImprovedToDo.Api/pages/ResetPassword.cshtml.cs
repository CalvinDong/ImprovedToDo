using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace ImprovedToDo.Pages;

public class ResetPasswordModel(IAuthService authService, AuthLinks links) : PageModel
{
    [BindProperty]
    public InputModel Input { get; set; } = new();

    [BindProperty(SupportsGet = true)]
    public string? UserId { get; set; }

    [BindProperty(SupportsGet = true)]
    public string? Token { get; set; }

    public bool Done { get; private set; }

    public bool LinkIsInvalid { get; private set; }

    public List<string> Errors { get; } = [];

    public string SignInUrl => links.SignIn();

    public class InputModel
    {
        // Capped, as hashing takes as long as the password does.
        [Required, StringLength(128)]
        public string Password { get; set; } = string.Empty;

        public string? ConfirmPassword { get; set; }
    }

    // Opening the link only shows the form. The link is used up by choosing a password,
    // so a mail program that opens it to check it doesn't spoil it.
    public void OnGet()
    {
        LinkIsInvalid = string.IsNullOrEmpty(UserId) || string.IsNullOrEmpty(Token);
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (!ModelState.IsValid)
        {
            Errors.Add("Enter a new password of under 128 characters.");
            return Page();
        }

        if (Input.Password != Input.ConfirmPassword)
        {
            Errors.Add("The passwords don't match.");
            return Page();
        }

        var result = await authService.ResetPasswordAsync(UserId, Token, Input.Password);

        if (result.Succeeded)
        {
            Done = true;
            return Page();
        }

        if (result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.InvalidToken)))
        {
            LinkIsInvalid = true;
            return Page();
        }

        Errors.AddRange(result.Errors.Select(error => error.Description));
        return Page();
    }
}
