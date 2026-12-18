using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace ImprovedToDo.Api.Tests;

// The keys behind cookies and email links have to outlast a restart, and be the
// same on every instance, or each deploy signs everyone out and breaks links
// already emailed.
public sealed class DataProtectionTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("improved-todo-keys-");

    public void Dispose() => _folder.Delete(recursive: true);

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void ADataProtectedValue_CanBeReadAfterARestart(string environment)
    {
        var protectedValue = Start(Settings(_folder.FullName), environment).Protect("a login cookie");

        // A new process, with the same setting and none of the first one's memory.
        var afterRestart = Start(Settings(_folder.FullName), environment);

        Assert.Equal("a login cookie", afterRestart.Unprotect(protectedValue));
    }

    [Fact]
    public void ASecondInstance_ReadsWhatTheFirstProtected_AndTheOtherWayRound()
    {
        var first = Start(Settings(_folder.FullName), "Production");
        var second = Start(Settings(_folder.FullName), "Production");

        Assert.Equal("one", second.Unprotect(first.Protect("one")));
        Assert.Equal("two", first.Unprotect(second.Protect("two")));
    }

    [Fact]
    public void TheKeys_AreWrittenToTheFolder()
    {
        Start(Settings(_folder.FullName), "Production").Protect("anything");

        Assert.Contains(_folder.GetFiles("key-*.xml"), file => file.Length > 0);
    }

    [Fact]
    public void AnotherFolder_HasOtherKeys_SoTheSettingIsWhatDecidesWhoCanReadWhat()
    {
        var elsewhere = Directory.CreateTempSubdirectory("improved-todo-keys-");
        try
        {
            var protectedValue = Start(Settings(_folder.FullName), "Production").Protect("secret");

            Assert.ThrowsAny<System.Security.Cryptography.CryptographicException>(() =>
                Start(Settings(elsewhere.FullName), "Production").Unprotect(protectedValue));
        }
        finally
        {
            elsewhere.Delete(recursive: true);
        }
    }

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void OutsideDevelopment_WithoutAFolder_StopsStartupNamingTheSetting(string environment)
    {
        var error = Assert.Throws<InvalidOperationException>(() => Start(new(), environment));

        Assert.Contains("DataProtection:KeysPath", error.Message);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void OutsideDevelopment_ABlankFolder_IsTakenAsNone(string blank)
    {
        var error = Assert.Throws<InvalidOperationException>(() => Start(Settings(blank), "Production"));

        Assert.Contains("DataProtection:KeysPath", error.Message);
    }

    [Fact]
    public void InDevelopment_WithoutAFolder_StartsAndWritesNothingHere()
    {
        var protection = Start(new(), "Development");

        Assert.Equal("x", protection.Unprotect(protection.Protect("x")));
        Assert.Empty(_folder.GetFiles());
    }

    [Fact]
    public void AFolderThatCantBeWrittenTo_StopsStartupNamingTheSetting()
    {
        // A folder can't be made inside a file.
        var file = Path.Combine(_folder.FullName, "a-file");
        File.WriteAllText(file, "");

        var error = Assert.Throws<InvalidOperationException>(() => Start(Settings(Path.Combine(file, "keys")), "Production"));

        Assert.Contains("DataProtection:KeysPath", error.Message);
        Assert.Contains(file, error.Message);
    }

    [Fact]
    public void ACheckOfTheFolder_LeavesNothingBehind()
    {
        Start(Settings(_folder.FullName), "Production");

        Assert.Empty(_folder.GetFiles(".write-check-*"));
    }

    [Fact]
    public void AFolderThatDoesntExistYet_IsMade()
    {
        var nested = Path.Combine(_folder.FullName, "new", "keys");

        Start(Settings(nested), "Production").Protect("anything");

        Assert.NotEmpty(new DirectoryInfo(nested).GetFiles("key-*.xml"));
    }

    private static Dictionary<string, string?> Settings(string path) => new() { ["DataProtection:KeysPath"] = path };

    private static IDataProtector Start(Dictionary<string, string?> settings, string environment)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDataProtectionKeys(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),
            new TestEnvironment { EnvironmentName = environment });
        return services.BuildServiceProvider().GetRequiredService<IDataProtectionProvider>().CreateProtector("test");
    }

    private sealed class TestEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "";
        public string ApplicationName { get; set; } = "ImprovedToDo.Api";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
