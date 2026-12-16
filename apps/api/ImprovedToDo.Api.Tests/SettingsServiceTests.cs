using Api.Dtos.Settings;

namespace ImprovedToDo.Api.Tests;

public sealed class SettingsServiceTests : IAsyncLifetime
{
    private readonly TestDatabase _database = new();
    private SettingsService _service = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _service = new SettingsService(_database.Context);

        foreach (var id in new[] { "user-1", "user-2" })
            _database.Context.Users.Add(new ApplicationUser { Id = id, UserName = id });
        await _database.Context.SaveChangesAsync();
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    [Fact]
    public async Task FinishedTasksStayInTheWeek_UntilTheUserChoosesOtherwise()
    {
        Assert.True((await Reload("user-1")).KeepFinishedTasksInWeek);
    }

    [Fact]
    public async Task UpdateSettings_SavesEachChange()
    {
        var result = await Update("user-1", false);
        Assert.False(result.KeepFinishedTasksInWeek);
        Assert.False((await Reload("user-1")).KeepFinishedTasksInWeek);

        await Update("user-1", true);
        Assert.True((await Reload("user-1")).KeepFinishedTasksInWeek);
    }

    [Fact]
    public async Task UpdateSettings_LeavesOutSettingsThatAreNotGiven()
    {
        await Update("user-1", false);

        await Update("user-1", null);

        Assert.False((await Reload("user-1")).KeepFinishedTasksInWeek);
    }

    [Fact]
    public async Task UpdateSettings_DoesNotAffectOtherUsers()
    {
        await Update("user-1", false);

        Assert.True((await Reload("user-2")).KeepFinishedTasksInWeek);
    }

    [Fact]
    public async Task SubtasksAreNotCompletedWithTheirTask_UntilTheUserChoosesOtherwise()
    {
        Assert.False((await Reload("user-1")).CompleteSubtasksWithTask);
    }

    [Fact]
    public async Task UpdateSettings_SavesCompletingSubtasksWithTheirTask_WithoutChangingOtherSettings()
    {
        await Update("user-1", false);

        var result = await _service.UpdateSettings(
            new UpdateSettingsRequest { CompleteSubtasksWithTask = true }, "user-1", default);

        Assert.True(result.CompleteSubtasksWithTask);
        var stored = await Reload("user-1");
        Assert.True(stored.CompleteSubtasksWithTask);
        Assert.False(stored.KeepFinishedTasksInWeek);
        Assert.False((await Reload("user-2")).CompleteSubtasksWithTask);

        await _service.UpdateSettings(
            new UpdateSettingsRequest { CompleteSubtasksWithTask = false }, "user-1", default);
        Assert.False((await Reload("user-1")).CompleteSubtasksWithTask);
    }

    [Fact]
    public async Task UpdateSettings_ChangingAnotherSetting_KeepsCompletingSubtasksWithTheirTask()
    {
        await _service.UpdateSettings(
            new UpdateSettingsRequest { CompleteSubtasksWithTask = true }, "user-1", default);

        await Update("user-1", false);

        Assert.True((await Reload("user-1")).CompleteSubtasksWithTask);
    }

    [Fact]
    public async Task EmptyFoldersAreRemovedAndFoldersAreDeletedWithoutTheirLists_UntilTheUserChoosesOtherwise()
    {
        var settings = await Reload("user-1");

        Assert.True(settings.RemoveEmptyFolders);
        Assert.False(settings.DeleteListsWithFolder);
    }

    [Fact]
    public async Task UpdateSettings_SavesTheFolderSettingsOnTheirOwn()
    {
        await Update("user-1", false);

        var result = await _service.UpdateSettings(
            new UpdateSettingsRequest { RemoveEmptyFolders = false }, "user-1", default);
        Assert.False(result.RemoveEmptyFolders);

        await _service.UpdateSettings(
            new UpdateSettingsRequest { DeleteListsWithFolder = true }, "user-1", default);

        var stored = await Reload("user-1");
        Assert.False(stored.RemoveEmptyFolders);
        Assert.True(stored.DeleteListsWithFolder);
        Assert.False(stored.KeepFinishedTasksInWeek);

        var other = await Reload("user-2");
        Assert.True(other.RemoveEmptyFolders);
        Assert.False(other.DeleteListsWithFolder);
    }

    private Task<SettingsResponse> Update(string userId, bool? keepFinished) =>
        _service.UpdateSettings(
            new UpdateSettingsRequest { KeepFinishedTasksInWeek = keepFinished }, userId, default);

    private Task<SettingsResponse> Reload(string userId)
    {
        _database.Context.ChangeTracker.Clear();
        return _service.GetSettings(userId, default);
    }
}
