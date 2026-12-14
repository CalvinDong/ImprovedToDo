// A step within a task. How far along a task is comes from how many of its
// subtasks are completed; a task is never completed by its subtasks alone.
public class TodoSubItem
{
    public Guid Id { get; set; }

    public Guid TodoItemId { get; set; }
    public TodoItem TodoItem { get; set; } = null!;

    public string Name { get; set; } = "";
    public bool Completed { get; set; }

    // A calendar date in the user's own time zone, like TodoItem.DueDate.
    public DateOnly? DueDate { get; set; }

    // The subtask's place among the other subtasks of its task.
    public string LexoRank { get; set; } = "";
}
