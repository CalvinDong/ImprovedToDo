namespace Api.Dtos.Tasks;

public sealed class SubTaskDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public bool Completed { get; set; } = false;
    public DateOnly? DueDate { get; set; }
    public string LexoRank { get; set; } = string.Empty;

    public static SubTaskDto FromEntity(TodoSubItem subtask)
    {
        return new SubTaskDto
        {
            Id = subtask.Id,
            Title = subtask.Name,
            Completed = subtask.Completed,
            DueDate = subtask.DueDate,
            LexoRank = subtask.LexoRank
        };
    }

    // Sorted in code because ranks need an ordinal comparison, and the database's
    // collation may not put capitals before lowercase letters.
    public static List<SubTaskDto> InOrder(IEnumerable<SubTaskDto> subtasks) =>
        subtasks.OrderBy(x => x.LexoRank, StringComparer.Ordinal).ToList();
}
