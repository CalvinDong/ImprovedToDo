using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace ImprovedToDo.Pages;

public class ConfirmEmailModel(IAuthService authService, AuthLinks links) : PageModel
{
    public bool Confirmed { get; private set; }

    public string SignInUrl => links.SignIn();

    // A GET, as the link in the email is one. Confirming twice does no harm, which
    // is as well, as some mail programs open links to check them before the user does.
    public async Task OnGetAsync(string? userId, string? token)
    {
        Confirmed = (await authService.ConfirmEmailAsync(userId, token)).Succeeded;
    }
}
