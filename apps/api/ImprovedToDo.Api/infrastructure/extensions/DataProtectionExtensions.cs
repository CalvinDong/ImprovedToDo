using Microsoft.AspNetCore.DataProtection;

/// <summary>
/// Where the keys behind the login cookie, anti-forgery tokens, the known-browser
/// cookie and the links in emails are kept. Left to itself the API keeps them
/// somewhere that a deploy, a restart or a second instance doesn't share, and
/// every one of those then stops working.
/// </summary>
public static class DataProtectionExtensions
{
    private const string KeysPath = "DataProtection:KeysPath";

    // The same on every instance, whatever folder each runs from, or they couldn't read each other's.
    public const string ApplicationName = "theweek.today";

    public static IServiceCollection AddDataProtectionKeys(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var protection = services.AddDataProtection().SetApplicationName(ApplicationName);

        var path = configuration[KeysPath];
        if (string.IsNullOrWhiteSpace(path))
        {
            // Development keeps ASP.NET's own place for them, in the developer's profile.
            if (environment.IsDevelopment()) return services;

            throw new InvalidOperationException(
                $"{KeysPath} must be set to a folder that keeps its files between restarts outside Development. See the README.");
        }

        // Checked as the API starts, as the keys are otherwise only written when first
        // needed, and a folder that can't be written to would fail the first sign-in.
        try
        {
            var folder = Directory.CreateDirectory(path);
            var probe = Path.Combine(folder.FullName, $".write-check-{Guid.NewGuid():N}");
            File.WriteAllText(probe, "");
            File.Delete(probe);

            protection.PersistKeysToFileSystem(folder);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            throw new InvalidOperationException($"{KeysPath} ({path}) can't be written to. {ex.Message}", ex);
        }

        return services;
    }
}
