// A user's own choices about how the app behaves. Someone who has never changed a
// setting has no row, and gets the defaults below.
public class UserSettings
{
    public string UserId { get; set; } = "";

    // Whether a task planned for a day stays in This week once it is finished and
    // that day is over.
    public bool KeepFinishedTasksInWeek { get; set; } = true;

    // Whether completing a task also completes those of its subtasks that aren't
    // done yet.
    public bool CompleteSubtasksWithTask { get; set; } = false;

    // Whether a folder goes away once the last list in it is moved out or deleted.
    public bool RemoveEmptyFolders { get; set; } = true;

    // Whether deleting a folder also deletes its lists and their tasks, rather
    // than moving the lists out of it.
    public bool DeleteListsWithFolder { get; set; } = false;
}
