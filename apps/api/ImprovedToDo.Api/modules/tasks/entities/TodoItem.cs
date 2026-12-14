public class TodoItem
{
    public Guid Id { get; set; }

    public Guid? TodoListId { get; set; }
    public TodoList? TodoList { get; set; } = null!;

    public string Title { get; set; } = "";
    public string? Description { get; set; }

    public string LexoRank { get; set; }
    public bool Completed { get; set; }

    // A due date the user chose themselves. When null, the plan below implies one:
    // the planned day, or the Sunday of the planned week.
    public DateOnly? DueDate { get; set;}

    // When the user intends to work on the task, as opposed to when it is due.
    // Like DueDate, these are calendar dates in the user's own time zone.
    public DateOnly? PlannedWeekStart { get; set; } // Always a Monday
    public DateOnly? PlannedDate { get; set; } // Null when planned for the week but no specific day

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public List<TodoSubItem> SubItems { get; set; } = new();
    public List<TodoItemTag> TodoItemTags { get; set; } = new();

    public string UserId { get; set; } = "";
    public ApplicationUser User { get; set; } = null!;
}
