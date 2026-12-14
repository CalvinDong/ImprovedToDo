public class TodoItem
{
    public Guid Id { get; set; }

    public Guid? TodoListId { get; set; }
    public TodoList? TodoList { get; set; } = null!;

    public string Title { get; set; } = "";
    public string? Description { get; set; }

    public string LexoRank { get; set; }
    public bool Completed { get; set; }
    // Null when not completed, or completed before this was recorded
    public DateTimeOffset? CompletedAt { get; set; }

    // A due date the user chose themselves, as a calendar date in their own time zone.
    // When null, the plan below implies one: the planned day, or the Sunday of the
    // planned week.
    public DateOnly? DueDate { get; set;}

    public TaskPlan? Plan { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public List<TodoSubItem> SubItems { get; set; } = new();
    public List<TodoItemTag> TodoItemTags { get; set; } = new();

    public string UserId { get; set; } = "";
    public ApplicationUser User { get; set; } = null!;
}
