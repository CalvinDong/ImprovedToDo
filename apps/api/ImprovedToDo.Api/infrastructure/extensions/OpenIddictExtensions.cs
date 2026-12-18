using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using OpenIddict.Abstractions;

public static class OpenIddictExtensions
{
  private const string SigningCertificate = "OpenIddict:SigningCertificate";
  private const string EncryptionCertificate = "OpenIddict:EncryptionCertificate";

  public static IServiceCollection AddOpenIddictServices(
    this IServiceCollection services,
    IConfiguration configuration,
    IHostEnvironment environment)
  {
    services.AddOpenIddict()

    .AddCore(options =>
    {
      options.UseEntityFrameworkCore()
             .UseDbContext<AppDbContext>();
    })

    .AddServer(options =>
    {
      options.SetAuthorizationEndpointUris("/connect/authorize");
      options.SetTokenEndpointUris("/connect/token");
      options.SetEndSessionEndpointUris("/connect/logout");
      options.SetRevocationEndpointUris("/connect/revoke");
      options.AddEventHandler(EndSessionOnTokenRevocation.Descriptor);
      // Need to configure logout

      options.AllowAuthorizationCodeFlow()
             .RequireProofKeyForCodeExchange();
      
      options.AllowRefreshTokenFlow();
      options.AddEventHandler(CheckSessionOnTokenExchange.Descriptor);

      // Set token lifetimes
      options.SetAccessTokenLifetime(TimeSpan.FromMinutes(30)); // Short-lived access tokens
      options.SetRefreshTokenLifetime(TimeSpan.FromDays(7));    // Replaced on each exchange by what's left of the session

      options.RegisterScopes(
                OpenIddictConstants.Scopes.OpenId,
                OpenIddictConstants.Scopes.Profile,
                OpenIddictConstants.Scopes.OfflineAccess,
                "api"
              );

      if (environment.IsDevelopment())
      {
        options.AddDevelopmentEncryptionCertificate()
               .AddDevelopmentSigningCertificate();
      }
      else
      {
        UseCertificate(configuration, SigningCertificate, options.AddSigningCertificate);
        UseCertificate(configuration, EncryptionCertificate, options.AddEncryptionCertificate);
      }

      options.UseAspNetCore()
             .EnableAuthorizationEndpointPassthrough()
             .EnableEndSessionEndpointPassthrough();
    })

    .AddValidation(options =>
    {
      options.UseLocalServer();
      options.AddEventHandler(CheckSessionOnApiRequest.Descriptor);
      options.UseAspNetCore();
    });

    return services;
  }

  // Checked as the API starts, as OpenIddict would otherwise only find a bad
  // certificate on the first request.
  private static void UseCertificate(
    IConfiguration configuration,
    string section,
    Func<X509Certificate2, OpenIddictServerBuilder> use)
  {
    var base64 = configuration[$"{section}:Base64"];
    if (string.IsNullOrWhiteSpace(base64))
    {
      throw new InvalidOperationException(
        $"{section}:Base64 must be set to a base64-encoded PFX certificate outside Development. See the README.");
    }

    try
    {
      var certificate = X509CertificateLoader.LoadPkcs12(
        Convert.FromBase64String(base64),
        configuration[$"{section}:Password"],
        // Keeps the key off the disk, which macOS doesn't support.
        OperatingSystem.IsMacOS() ? X509KeyStorageFlags.DefaultKeySet : X509KeyStorageFlags.EphemeralKeySet);

      var now = DateTime.UtcNow;
      if (certificate.NotBefore.ToUniversalTime() > now || certificate.NotAfter.ToUniversalTime() <= now)
      {
        throw new InvalidOperationException(
          $"It is only valid from {certificate.NotBefore:u} to {certificate.NotAfter:u}.");
      }

      use(certificate);
    }
    catch (Exception ex) when (ex is FormatException or CryptographicException or ArgumentException or InvalidOperationException)
    {
      throw new InvalidOperationException($"{section} can't be used. {ex.Message}", ex);
    }
  }
}