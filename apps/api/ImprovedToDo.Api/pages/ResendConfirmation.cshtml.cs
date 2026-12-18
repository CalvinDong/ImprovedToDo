using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.RateLimiting;

namespace ImprovedToDo.Pages;

[EnableRateLimiting(AuthModule.EmailLimit)]
public class ResendConfirmationModel(IAuthService authService) : PageModel
{
    [BindProperty]
    public InputModel Input { get; set; } = new();

    /// <summary>Shown whether or not the address has an account to confirm.</summary>
    public bool Asked { get; private set; }

    public class InputModel
    {
        [Required, StringLength(256)]
        public string Email { get; set; } = string.Empty;
    }

    public void OnGet()
    {
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (!ModelState.IsValid) return Page();

        await authService.ResendConfirmationAsync(Input.Email.Trim());
        Asked = true;
        return Page();
    }
}
