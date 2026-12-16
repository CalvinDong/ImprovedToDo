namespace Api.Dtos.Settings;

/// <summary>Settings that are left out keep their current value.</summary>
public sealed class UpdateSettingsRequest
{
    public bool? KeepFinishedTasksInWeek { get; set; }
    public bool? CompleteSubtasksWithTask { get; set; }
    public bool? RemoveEmptyFolders { get; set; }
    public bool? DeleteListsWithFolder { get; set; }
}
