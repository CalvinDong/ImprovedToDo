using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace ImprovedToDo.Api.Tests;

// Email:Provider says how emails are sent. A wrong setting stops the API
// starting, as it would otherwise only show when someone never got their email.
public sealed class EmailProviderTests
{
    [Fact]
    public void InDevelopment_WithNothingSet_WritesEmailsToTheLog()
    {
        using var services = Start(new(), "Development");

        Assert.IsType<LoggingEmailSender>(services.GetRequiredService<IAppEmailSender>());
    }

    [Fact]
    public void InDevelopment_SmtpSendsThroughTheMailServer()
    {
        using var services = Start(ValidSmtp(), "Development");

        Assert.IsType<SmtpEmailSender>(services.GetRequiredService<IAppEmailSender>());
    }

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void OutsideDevelopment_SmtpSendsThroughTheMailServer(string environment)
    {
        using var services = Start(ValidSmtp(), environment);

        Assert.IsType<SmtpEmailSender>(services.GetRequiredService<IAppEmailSender>());
    }

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void OutsideDevelopment_WithNothingSet_StopsStartup(string environment) =>
        AssertRefused(new(), environment, "Email:Provider");

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void OutsideDevelopment_TheLogIsRefused_AsNoOneWouldGetTheirEmail(string environment) =>
        AssertRefused(new() { ["Email:Provider"] = "Log" }, environment, "Email:Provider");

    [Theory]
    [InlineData("Email:Smtp:Host")]
    [InlineData("Email:From")]
    public void SmtpWithoutWhatItNeeds_StopsStartupNamingTheSetting(string missing)
    {
        var settings = ValidSmtp();
        settings[missing] = " ";

        AssertRefused(settings, "Production", missing);
    }

    [Fact]
    public void AnUnknownProvider_StopsStartupSayingWhichOnes()
    {
        var error = AssertRefused(new() { ["Email:Provider"] = "Pigeon" }, "Development", "Pigeon");

        Assert.Contains("Smtp", error.Message);
    }

    [Fact]
    public void TheProviderName_IsNotCaseSensitive()
    {
        var settings = ValidSmtp();
        settings["Email:Provider"] = "SMTP";

        using var services = Start(settings, "Production");

        Assert.IsType<SmtpEmailSender>(services.GetRequiredService<IAppEmailSender>());
    }

    [Fact]
    public async Task TheRealApi_StartsOutsideDevelopmentOnlyWithAProvider()
    {
        await using var api = await TestApi.StartAsync(); // Sets Smtp, as a deployment must.

        Assert.IsType<SmtpEmailSender>(api.Services.GetRequiredService<IAppEmailSender>());
    }

    private static Dictionary<string, string?> ValidSmtp() => new()
    {
        ["Email:Provider"] = "Smtp",
        ["Email:From"] = "no-reply@example.com",
        ["Email:Smtp:Host"] = "smtp.example.com"
    };

    private static InvalidOperationException AssertRefused(Dictionary<string, string?> settings, string environment, string named)
    {
        var error = Assert.Throws<InvalidOperationException>(() => Start(settings, environment).Dispose());
        Assert.Contains(named, error.Message);
        return error;
    }

    private static ServiceProvider Start(Dictionary<string, string?> settings, string environment)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddEmailServices(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),
            new TestEnvironment { EnvironmentName = environment });
        return services.BuildServiceProvider();
    }

    private sealed class TestEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "";
        public string ApplicationName { get; set; } = "ImprovedToDo.Api";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
