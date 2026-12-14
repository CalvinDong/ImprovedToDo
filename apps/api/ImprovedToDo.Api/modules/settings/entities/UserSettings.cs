// A user's own choices about how the app behaves. Someone who has never changed a
// setting has no row, and gets the defaults below.
public class UserSettings
{
    public string UserId { get; set; } = "";

    // Whether a task planned for a day stays in This week once it is finished and
    // that day is over.
    public bool KeepFinishedTasksInWeek { get; set; } = true;
}
