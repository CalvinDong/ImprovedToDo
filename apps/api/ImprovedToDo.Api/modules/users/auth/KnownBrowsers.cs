using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;

public interface IKnownBrowsers
{
    /// <summary>What the browser's cookie for this account says, if it's genuine and in date.</summary>
    /// <param name="request">The request with the browser's cookies.</param>
    /// <param name="account">The normalized email being signed in to.</param>
    KnownBrowser? Read(HttpRequest request, string account);

    /// <summary>Gives the browser a cookie for an account it has just signed in to.</summary>
    void Remember(HttpContext context, ApplicationUser user, string account);
}

public sealed record KnownBrowser(string Id, string UserId, string? SecurityStamp, DateTimeOffset ExpiresAt)
{
    /// <summary>Not once the password or email has changed, as each changes the security stamp.</summary>
    public bool IsFor(ApplicationUser? user) =>
        user is not null && user.Id == UserId && user.SecurityStamp == SecurityStamp;
}

// A browser that has signed in to an account gets its own limit on attempts, so
// that other people's wrong passwords can't lock its owner out. The cookie only
// chooses the limit. It never signs anyone in.
public sealed class KnownBrowsers(IDataProtectionProvider protection, TimeProvider time) : IKnownBrowsers
{
    // __Host- stops another subdomain from setting or replacing it.
    private const string CookiePrefix = "__Host-known-browser-";
    private const string Purpose = "KnownBrowser.v1";
    // Each is about 400 bytes on every request to the API's pages, and Kestrel
    // refuses requests with more than 32 KB of headers.
    private const int MostAccountsPerBrowser = 10;
    private static readonly TimeSpan Lifetime = TimeSpan.FromDays(365);

    public KnownBrowser? Read(HttpRequest request, string account)
    {
        var accountKey = KeyFor(account);
        if (!request.Cookies.TryGetValue(NameFor(accountKey), out var cookie) || string.IsNullOrEmpty(cookie))
            return null;

        try
        {
            var browser = JsonSerializer.Deserialize<KnownBrowser>(ProtectorFor(accountKey).Unprotect(cookie));
            return browser?.ExpiresAt > time.GetUtcNow() ? browser : null;
        }
        catch (CryptographicException)
        {
            // Made up, altered, another account's, or from keys the API no longer has.
            return null;
        }
    }

    public void Remember(HttpContext context, ApplicationUser user, string account)
    {
        var accountKey = KeyFor(account);
        var name = NameFor(accountKey);

        ForgetOldest(context, keeping: name);

        // A new id each time, so an old copy can't use up this browser's attempts.
        var browser = new KnownBrowser(
            Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
            user.Id,
            user.SecurityStamp,
            time.GetUtcNow() + Lifetime);

        context.Response.Cookies.Append(
            name,
            ProtectorFor(accountKey).Protect(JsonSerializer.Serialize(browser)),
            CookieOptions(Lifetime));
    }

    private static void ForgetOldest(HttpContext context, string keeping)
    {
        // Browsers send cookies oldest first.
        var others = context.Request.Cookies.Keys
            .Where(name => name.StartsWith(CookiePrefix, StringComparison.Ordinal) && name != keeping)
            .ToList();

        foreach (var name in others.Take(others.Count - (MostAccountsPerBrowser - 1)))
            context.Response.Cookies.Delete(name, CookieOptions());
    }

    private static CookieOptions CookieOptions(TimeSpan? maxAge = null) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = "/",
        IsEssential = true,
        MaxAge = maxAge
    };

    // Part of the key, so one account's cookie can't be read as another's.
    private IDataProtector ProtectorFor(string accountKey) => protection.CreateProtector(Purpose, accountKey);

    private static string KeyFor(string account) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(account)));

    private static string NameFor(string accountKey) => CookiePrefix + accountKey[..16];
}
