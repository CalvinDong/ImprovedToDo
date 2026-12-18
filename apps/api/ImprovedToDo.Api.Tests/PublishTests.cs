using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;

namespace ImprovedToDo.Api.Tests;

// Settings are each machine's own and can hold passwords, so none is deployed.
// These run a real dotnet publish of what the test run built.
public sealed class PublishTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("improved-todo-publish-");

    public void Dispose() => _folder.Delete(recursive: true);

    [Fact]
    public async Task Publishing_LeavesOutEverySettingsFile()
    {
        var (exitCode, output) = await Publish(_folder.FullName);

        Assert.True(exitCode == 0, output);
        Assert.Empty(_folder.GetFiles("appsettings*", SearchOption.AllDirectories).Select(file => file.Name));
    }

    [Fact]
    public async Task Publishing_StillIncludesWhatTheApiNeedsToRun()
    {
        var (exitCode, output) = await Publish(_folder.FullName);

        Assert.True(exitCode == 0, output);
        foreach (var file in new[] { "ImprovedToDo.Api.dll", "ImprovedToDo.Api.deps.json", "ImprovedToDo.Api.runtimeconfig.json", "web.config" })
            Assert.True(File.Exists(Path.Combine(_folder.FullName, file)), $"{file} wasn't published.");
    }

    [Fact]
    public async Task Publishing_IncludesTheFilesTheSignInPagesLoad()
    {
        var (exitCode, output) = await Publish(_folder.FullName);

        Assert.True(exitCode == 0, output);
        foreach (var file in new[] { "auth.css", "login.js" })
            Assert.True(File.Exists(Path.Combine(_folder.FullName, "wwwroot", file)), $"wwwroot/{file} wasn't published.");
    }

    [Theory]
    [InlineData("appsettings.json")]
    [InlineData("appsettings.Development.json")]
    [InlineData("appsettings.Production.json")]
    [InlineData("appsettings.Staging.json")]
    public async Task PublishingOverAnOldSettingsFile_FailsAndLeavesItAlone(string name)
    {
        var old = Path.Combine(_folder.FullName, name);
        await File.WriteAllTextAsync(old, "{}");

        var (exitCode, output) = await Publish(_folder.FullName);

        Assert.NotEqual(0, exitCode);
        Assert.Contains("The publish folder has settings files", output);
        Assert.Contains(name, output);
        Assert.Equal("{}", await File.ReadAllTextAsync(old));
    }

    [Fact]
    public async Task PublishingToTheSameFolderAgain_Works()
    {
        Assert.Equal(0, (await Publish(_folder.FullName)).ExitCode);

        var (exitCode, output) = await Publish(_folder.FullName);

        Assert.True(exitCode == 0, output);
    }

    [Fact]
    public async Task PublishingToAFolderWithSpacesInItsName_IsStillGuarded()
    {
        var folder = _folder.CreateSubdirectory("publish output").FullName;
        Assert.Equal(0, (await Publish(folder)).ExitCode);
        await File.WriteAllTextAsync(Path.Combine(folder, "appsettings.json"), "{}");

        var (exitCode, output) = await Publish(folder);

        Assert.NotEqual(0, exitCode);
        Assert.Contains("The publish folder has settings files", output);
    }

    private static async Task<(int ExitCode, string Output)> Publish(string folder)
    {
        var configuration = typeof(PublishTests).Assembly.GetCustomAttribute<AssemblyConfigurationAttribute>()!.Configuration;

        var start = new ProcessStartInfo(DotnetPath())
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        foreach (var argument in new[]
        {
            "publish", ProjectPath(), "--no-build", "--configuration", configuration, "--output", folder,
            "--disable-build-servers"
        })
        {
            start.ArgumentList.Add(argument);
        }
        // A node left running would hold the output open, and the test with it.
        start.Environment["MSBUILDDISABLENODEREUSE"] = "1";

        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var errors = process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();

        return (process.ExitCode, await output + await errors);
    }

    private static string ProjectPath()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            var project = Path.Combine(folder.FullName, "ImprovedToDo.Api", "ImprovedToDo.Api.csproj");
            if (File.Exists(project)) return project;
        }

        throw new InvalidOperationException("The API's project wasn't found above the tests.");
    }

    // The one running the tests, as an IDE's may not be on the PATH.
    private static string DotnetPath() => Path.GetFullPath(Path.Combine(
        RuntimeEnvironment.GetRuntimeDirectory(), "..", "..", "..",
        OperatingSystem.IsWindows() ? "dotnet.exe" : "dotnet"));
}
