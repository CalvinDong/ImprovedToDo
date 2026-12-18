using System.Text;
using Microsoft.AspNetCore.WebUtilities;

/// <summary>
/// The links in emails. Built from the configured address, never from the
/// request's Host header, which whoever asks for an email could set to their own
/// site and so get the victim's reset link sent there.
/// </summary>
public sealed class AuthLinks
{
    private readonly Uri _api;
    private readonly Uri _spa;

    public AuthLinks(IConfiguration configuration)
    {
        _api = Base(configuration, "ApplicationUrls:Api");
        _spa = Base(configuration, "ApplicationUrls:Spa");
    }

    public string ConfirmEmail(string userId, string token) => Token("/confirm-email", userId, token);

    public string ResetPassword(string userId, string token) => Token("/reset-password", userId, token);

    public string ForgotPassword() => new Uri(_api, "/forgot-password").ToString();

    public string ResendConfirmation() => new Uri(_api, "/resend-confirmation").ToString();

    /// <summary>The app, which starts signing in when opened.</summary>
    public string SignIn() => new Uri(_spa, "/login").ToString();

    /// <summary>The app's page about the account.</summary>
    public string Profile() => new Uri(_spa, "/profile").ToString();

    public static string Encode(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    /// <summary>The token an email's link carried, or null if it isn't one.</summary>
    public static string? Decode(string? encoded)
    {
        if (string.IsNullOrEmpty(encoded)) return null;

        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(encoded));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private string Token(string path, string userId, string token) =>
        QueryHelpers.AddQueryString(new Uri(_api, path).ToString(), new Dictionary<string, string?>
        {
            ["userId"] = userId,
            ["token"] = Encode(token)
        });

    private static Uri Base(IConfiguration configuration, string key) =>
        Uri.TryCreate(configuration[key], UriKind.Absolute, out var uri)
            ? uri
            : throw new InvalidOperationException($"{key} must be configured as an absolute URL.");
}
