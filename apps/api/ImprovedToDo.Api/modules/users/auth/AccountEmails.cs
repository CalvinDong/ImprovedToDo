using Microsoft.AspNetCore.Identity;

public interface IAccountEmails
{
    /// <summary>Asks the owner of the address to confirm it.</summary>
    Task SendConfirmation(ApplicationUser user);

    /// <summary>Tells the owner someone tried to sign up with an address that has an account.</summary>
    Task SendAlreadyRegistered(ApplicationUser user);

    /// <summary>Gives the owner a link to choose a new password.</summary>
    Task SendPasswordReset(ApplicationUser user);
}

// Each is queued, not sent, and only if the address hasn't had too many.
public sealed class AccountEmails(
    UserManager<ApplicationUser> userManager,
    IEmailQueue queue,
    IMailThrottle throttle,
    AuthLinks links) : IAccountEmails
{
    private const string Confirmation = "confirmation";
    private const string Reset = "reset";

    public async Task SendConfirmation(ApplicationUser user)
    {
        if (!Allowed(Confirmation, user)) return;

        var token = await userManager.GenerateEmailConfirmationTokenAsync(user);
        queue.Enqueue(new EmailMessage(
            user.Email!,
            "Confirm your email for theweek.today",
            $"""
            Welcome to theweek.today.

            Confirm your email address to finish creating your account:

            {links.ConfirmEmail(user.Id, token)}

            The link works for 24 hours. If it has expired, you can ask for a new one at {links.ResendConfirmation()}

            If you didn't sign up, you can ignore this email and nothing will happen.
            """));
    }

    public Task SendAlreadyRegistered(ApplicationUser user)
    {
        if (!Allowed(Confirmation, user)) return Task.CompletedTask;

        queue.Enqueue(new EmailMessage(
            user.Email!,
            "You already have an account at theweek.today",
            $"""
            Someone, possibly you, tried to sign up to theweek.today with this email address, which already has an account.

            To sign in, go to {links.SignIn()}

            If you've forgotten your password, you can choose a new one at {links.ForgotPassword()}

            If it wasn't you, you can ignore this email. Your account and password haven't changed.
            """));
        return Task.CompletedTask;
    }

    public async Task SendPasswordReset(ApplicationUser user)
    {
        if (!Allowed(Reset, user)) return;

        var token = await userManager.GeneratePasswordResetTokenAsync(user);
        queue.Enqueue(new EmailMessage(
            user.Email!,
            "Reset your theweek.today password",
            $"""
            Someone, possibly you, asked to reset the password for this theweek.today account.

            Choose a new password here:

            {links.ResetPassword(user.Id, token)}

            The link works once, for 1 hour. Choosing a new password signs you out everywhere.

            If it wasn't you, you can ignore this email. Your password hasn't changed.
            """));
    }

    private bool Allowed(string kind, ApplicationUser user) =>
        throttle.TryTake(kind, userManager.NormalizeEmail(user.Email)!);
}
