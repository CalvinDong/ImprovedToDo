namespace Api.Dtos.Settings;

public sealed class SettingsResponse
{
    public bool KeepFinishedTasksInWeek { get; set; }
    public bool CompleteSubtasksWithTask { get; set; }
    public bool RemoveEmptyFolders { get; set; }
    public bool DeleteListsWithFolder { get; set; }

    public static SettingsResponse FromEntity(UserSettings settings)
    {
        return new SettingsResponse
        {
            KeepFinishedTasksInWeek = settings.KeepFinishedTasksInWeek,
            CompleteSubtasksWithTask = settings.CompleteSubtasksWithTask,
            RemoveEmptyFolders = settings.RemoveEmptyFolders,
            DeleteListsWithFolder = settings.DeleteListsWithFolder
        };
    }
}
