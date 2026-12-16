using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Server;

namespace ImprovedToDo.Api.Tests;

public sealed class OpenIddictCertificateTests
{
    private const string Password = "test-password";
    private const string Signing = "OpenIddict:SigningCertificate";
    private const string Encryption = "OpenIddict:EncryptionCertificate";

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void OutsideDevelopment_UsesTheConfiguredCertificatesAndNoOthers(string environment)
    {
        var (settings, signing, encryption) = ValidSettings();

        using var services = Start(settings, environment);

        var options = services.GetRequiredService<IOptionsMonitor<OpenIddictServerOptions>>().CurrentValue;
        Assert.Equal(signing, Thumbprint(Assert.Single(options.SigningCredentials).Key));
        Assert.Equal(encryption, Thumbprint(Assert.Single(options.EncryptionCredentials).Key));
    }

    [Theory]
    [InlineData(Signing, null)]
    [InlineData(Signing, "")]
    [InlineData(Signing, "   ")]
    [InlineData(Encryption, null)]
    [InlineData(Encryption, "")]
    public void AMissingCertificate_StopsStartupNamingItsSetting(string section, string? value)
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{section}:Base64"] = value;

        AssertRefused(settings, $"{section}:Base64");
    }

    [Theory]
    [InlineData(Signing, "not base64!")]
    [InlineData(Encryption, "bm90IGEgY2VydGlmaWNhdGU=")]
    public void AnUnreadableCertificate_StopsStartupNamingItsSetting(string section, string value)
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{section}:Base64"] = value;

        AssertRefused(settings, section);
    }

    [Theory]
    [InlineData(Signing)]
    [InlineData(Encryption)]
    public void AWrongPassword_StopsStartupNamingItsSettingWithoutRepeatingIt(string section)
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{section}:Password"] = "wrong-password";

        var error = AssertRefused(settings, section);

        Assert.DoesNotContain("wrong-password", error.ToString());
    }

    [Theory]
    [InlineData(Signing, X509KeyUsageFlags.DigitalSignature)]
    [InlineData(Encryption, X509KeyUsageFlags.KeyEncipherment)]
    public void AnExpiredCertificate_StopsStartupNamingItsSetting(string section, X509KeyUsageFlags usage)
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{section}:Base64"] = CreateCertificate(usage, validFromDays: -30, validToDays: -1).Base64;

        AssertRefused(settings, section);
    }

    [Fact]
    public void ACertificateNotYetValid_StopsStartupNamingItsSetting()
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{Signing}:Base64"] =
            CreateCertificate(X509KeyUsageFlags.DigitalSignature, validFromDays: 2, validToDays: 30).Base64;

        AssertRefused(settings, Signing);
    }

    [Theory]
    [InlineData(Signing, X509KeyUsageFlags.KeyEncipherment)]
    [InlineData(Encryption, X509KeyUsageFlags.DigitalSignature)]
    public void ACertificateMadeForTheOtherJob_StopsStartupNamingItsSetting(string section, X509KeyUsageFlags usage)
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{section}:Base64"] = CreateCertificate(usage).Base64;

        AssertRefused(settings, section);
    }

    [Fact]
    public void ACertificateWithoutItsPrivateKey_StopsStartupNamingItsSetting()
    {
        var (settings, _, _) = ValidSettings();
        settings[$"{Signing}:Base64"] =
            CreateCertificate(X509KeyUsageFlags.DigitalSignature, withPrivateKey: false).Base64;

        AssertRefused(settings, Signing);
    }

    private static InvalidOperationException AssertRefused(Dictionary<string, string?> settings, string named)
    {
        var error = Assert.Throws<InvalidOperationException>(() => Start(settings, "Production").Dispose());
        Assert.Contains(named, error.Message);
        return error;
    }

    private static ServiceProvider Start(Dictionary<string, string?> settings, string environment)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddOpenIddictServices(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),
            new TestEnvironment { EnvironmentName = environment });
        return services.BuildServiceProvider();
    }

    private static (Dictionary<string, string?> Settings, string Signing, string Encryption) ValidSettings()
    {
        var signing = CreateCertificate(X509KeyUsageFlags.DigitalSignature);
        var encryption = CreateCertificate(X509KeyUsageFlags.KeyEncipherment);
        var settings = new Dictionary<string, string?>
        {
            [$"{Signing}:Base64"] = signing.Base64,
            [$"{Signing}:Password"] = Password,
            [$"{Encryption}:Base64"] = encryption.Base64,
            [$"{Encryption}:Password"] = Password
        };
        return (settings, signing.Thumbprint, encryption.Thumbprint);
    }

    private static (string Base64, string Thumbprint) CreateCertificate(
        X509KeyUsageFlags usage,
        int validFromDays = -1,
        int validToDays = 365,
        bool withPrivateKey = true)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest("CN=Test", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        request.CertificateExtensions.Add(new X509KeyUsageExtension(usage, critical: true));
        using var certificate = request.CreateSelfSigned(
            DateTimeOffset.UtcNow.AddDays(validFromDays),
            DateTimeOffset.UtcNow.AddDays(validToDays));
        using var publicOnly = X509CertificateLoader.LoadCertificate(certificate.Export(X509ContentType.Cert));

        var exported = (withPrivateKey ? certificate : publicOnly).Export(X509ContentType.Pfx, Password)!;
        return (Convert.ToBase64String(exported), certificate.Thumbprint);
    }

    private static string Thumbprint(SecurityKey key) =>
        Assert.IsType<X509SecurityKey>(key).Certificate.Thumbprint;

    private sealed class TestEnvironment : IWebHostEnvironment
    {
        public string EnvironmentName { get; set; } = "";
        public string ApplicationName { get; set; } = "ImprovedToDo.Api";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = "";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
    }
}
