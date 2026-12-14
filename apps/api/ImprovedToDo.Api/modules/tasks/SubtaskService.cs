using Api.Dtos.Tasks;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

public class SubtaskService : ISubtaskService
{
    private readonly AppDbContext _context;

    public SubtaskService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<TaskResponse> CreateSubtask(
        CreateSubtaskRequest request, Guid taskId, string userId, CancellationToken ct)
    {
        var task = await GetTask(taskId, userId, ct);

        var lastRank = task.SubItems
            .Select(x => x.LexoRank)
            .Max(StringComparer.Ordinal);

        var subtask = new TodoSubItem
        {
            Id = Guid.NewGuid(),
            TodoItemId = task.Id,
            Name = request.Title,
            DueDate = request.DueDate,
            LexoRank = LexoRankCalculator.Between(lastRank, null)
        };

        // Added through the set so that EF inserts it rather than looking for it.
        _context.TodoSubItems.Add(subtask);
        task.UpdatedAt = DateTimeOffset.UtcNow;

        await Save(ct);
        return TaskResponse.FromEntity(task);
    }

    public async Task<TaskResponse> UpdateSubtask(
        UpdateSubtaskRequest request, Guid taskId, Guid subtaskId, string userId, CancellationToken ct)
    {
        var task = await GetTask(taskId, userId, ct);
        var subtask = GetSubtask(task, subtaskId);

        if (request.Title is not null)
            subtask.Name = request.Title;

        if (request.Completed.HasValue)
            subtask.Completed = request.Completed.Value;

        if (request.DueDateSet)
            subtask.DueDate = request.DueDate;

        task.UpdatedAt = DateTimeOffset.UtcNow;

        await Save(ct);
        return TaskResponse.FromEntity(task);
    }

    public async Task<TaskResponse> UpdateSubtaskPosition(
        UpdateSubtaskPositionRequest request, Guid taskId, Guid subtaskId, string userId, CancellationToken ct)
    {
        var task = await GetTask(taskId, userId, ct);
        var subtask = GetSubtask(task, subtaskId);

        if (request.BeforeSubtaskId == subtaskId || request.AfterSubtaskId == subtaskId)
            throw new ValidationException("A subtask cannot be positioned relative to itself.");

        if (request.BeforeSubtaskId is not null && request.BeforeSubtaskId == request.AfterSubtaskId)
            throw new ValidationException("Before and after subtasks must be different subtasks.");

        // Only subtasks of the same task are found, so a subtask can't be moved
        // next to one belonging to another task.
        var beforeRank = request.BeforeSubtaskId is null
            ? null
            : GetSubtask(task, request.BeforeSubtaskId.Value, "Before subtask not found.").LexoRank;

        var afterRank = request.AfterSubtaskId is null
            ? null
            : GetSubtask(task, request.AfterSubtaskId.Value, "After subtask not found.").LexoRank;

        if (beforeRank is not null && afterRank is not null &&
            string.CompareOrdinal(beforeRank, afterRank) >= 0)
            throw new ValidationException("Before subtask must be ordered before the after subtask.");

        subtask.LexoRank = (beforeRank, afterRank) switch
        {
            (null, null) => LexoRankCalculator.InitialRank(),
            _ => LexoRankCalculator.Between(beforeRank, afterRank)
        };
        task.UpdatedAt = DateTimeOffset.UtcNow;

        await Save(ct);
        return TaskResponse.FromEntity(task);
    }

    public async Task<TaskResponse> DeleteSubtask(
        Guid taskId, Guid subtaskId, string userId, CancellationToken ct)
    {
        var task = await GetTask(taskId, userId, ct);
        var subtask = GetSubtask(task, subtaskId);

        task.SubItems.Remove(subtask);
        _context.TodoSubItems.Remove(subtask);
        task.UpdatedAt = DateTimeOffset.UtcNow;

        await Save(ct);
        return TaskResponse.FromEntity(task);
    }

    // Another user's task is reported as not found, so as not to reveal it exists.
    private async Task<TodoItem> GetTask(Guid taskId, string userId, CancellationToken ct)
    {
        var task = await _context.TodoItems
            .FirstOrDefaultAsync(x => x.Id == taskId && x.UserId == userId, ct);

        return task ?? throw new NotFoundException("Task not found.");
    }

    private static TodoSubItem GetSubtask(
        TodoItem task, Guid subtaskId, string message = "Subtask not found.")
    {
        return task.SubItems.FirstOrDefault(x => x.Id == subtaskId)
            ?? throw new NotFoundException(message);
    }

    private async Task Save(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The task was modified by another request.");
        }
    }
}
