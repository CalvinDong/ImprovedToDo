// When the user intends to work on a task, as opposed to when it is due. A task
// that isn't planned has no plan. The dates are calendar dates in the user's own
// time zone.
public class TaskPlan
{
    public Guid TaskId { get; set; }

    public DateOnly WeekStart { get; set; } // Always a Monday
    public DateOnly? PlannedDate { get; set; } // Null when planned for the week but no specific day

    // The task's place among those planned for the same week. Its place in the list
    // of all tasks is TodoItem.LexoRank.
    public string LexoRank { get; set; } = "";
}
