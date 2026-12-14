using System.Linq.Expressions;

namespace Api.Dtos.Tasks;

public sealed class TaskResponse
{
    public Guid Id { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public bool Completed { get; set; }
    public DateTimeOffset? CompletedAtUtc { get; set; }
    public DateOnly? DueDate { get; set; }
    public DateOnly? PlannedWeekStart { get; set; }
    public DateOnly? PlannedDate { get; set; }
    public string? WeekLexoRank { get; set; }
    public Guid? TodoListId { get; set; }
    public string LexoRank { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset? UpdatedAtUtc { get; set; }
    public List<SubTaskDto> Subtasks { get; set; } = new();

    public static Expression<Func<TodoItem, TaskResponse>> Projection =>
        task => new TaskResponse
        {
            Id = task.Id,
            Title = task.Title,
            Description = task.Description,
            Completed = task.Completed,
            CompletedAtUtc = task.CompletedAt,
            DueDate = task.DueDate,
            PlannedWeekStart = task.Plan == null ? null : task.Plan.WeekStart,
            PlannedDate = task.Plan == null ? null : task.Plan.PlannedDate,
            WeekLexoRank = task.Plan == null ? null : task.Plan.LexoRank,
            TodoListId = task.TodoListId,
            LexoRank = task.LexoRank,
            CreatedAtUtc = task.CreatedAt,
            UpdatedAtUtc = task.UpdatedAt,
            // Not yet in order: see SubTaskDto.InOrder
            Subtasks = task.SubItems
                .Select(s => new SubTaskDto
                {
                    Id = s.Id,
                    Title = s.Name,
                    Completed = s.Completed,
                    DueDate = s.DueDate,
                    LexoRank = s.LexoRank
                })
                .ToList()
        };

    public static TaskResponse FromEntity(TodoItem task)
    {
        return new TaskResponse
        {
            Id = task.Id,
            Title = task.Title,
            Description = task.Description,
            Completed = task.Completed,
            CompletedAtUtc = task.CompletedAt,
            DueDate = task.DueDate,
            PlannedWeekStart = task.Plan?.WeekStart,
            PlannedDate = task.Plan?.PlannedDate,
            WeekLexoRank = task.Plan?.LexoRank,
            TodoListId = task.TodoListId,
            LexoRank = task.LexoRank,
            CreatedAtUtc = task.CreatedAt,
            UpdatedAtUtc = task.UpdatedAt,
            Subtasks = SubTaskDto.InOrder(task.SubItems.Select(SubTaskDto.FromEntity))
        };
    }
}
