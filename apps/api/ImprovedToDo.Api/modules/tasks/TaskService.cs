using Api.Dtos.Tasks;
using Microsoft.EntityFrameworkCore;
using Api.Exceptions;

public class TaskService : ITaskService
{
    private readonly AppDbContext _context;

    public TaskService(AppDbContext context) 
    {
        _context = context;    
    }

    public async Task<TaskResponse> CreateTask(CreateTaskRequest request, string userId, CancellationToken ct)
    {
        if (_context.TodoLists.Any())
        {
            var todoList = await _context.TodoLists
            .AnyAsync(x => x.Id == request.TodoListId && x.UserId == userId, ct);

            if (!todoList)
            {
                throw new NotFoundException("Todo list not found.");
            }
        }
        
        var taskItem = new TodoItem
        {
            Id = Guid.NewGuid(),
            TodoListId = request.TodoListId,
            Title = request.Title,
            Description = request.Description,
            LexoRank = request.LexoRank,
            Completed = false,
            DueDate = request.DueDate,
            CreatedAt = DateTimeOffset.UtcNow,
            UserId = userId
        };

        await SetPlan(
            taskItem, request.PlannedWeekStart, request.PlannedDate, request.WeekLexoRank, ct);

        _context.TodoItems.Add(taskItem);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw new ConflictException("Unable to create the task due to a database conflict.");
        }

        return TaskResponse.FromEntity(taskItem);
    }


    public async Task<IEnumerable<TaskResponse>> GetTasks(GetTasksQuery query, string userId, CancellationToken ct)
    {
        var tasksQuery = _context.TodoItems
            .AsNoTracking()
            .Where(x => x.UserId == userId);
        
        if (query.TodoListId.HasValue)
            tasksQuery = tasksQuery.Where(x => x.TodoListId == query.TodoListId);
        
        if (query.Completed.HasValue)
            tasksQuery = tasksQuery.Where(x => x.Completed == query.Completed.Value);

        if (!string.IsNullOrWhiteSpace(query.Search))
            tasksQuery = tasksQuery.Where(x => x.Title.Contains(query.Search) || 
                                               (x.Description != null && x.Description.Contains(query.Search)));
        
        var tasks = await tasksQuery
            .Select(TaskResponse.Projection)
            .ToListAsync(ct);

        foreach (var task in tasks)
            task.Subtasks = SubTaskDto.InOrder(task.Subtasks);

        // Sorted here because ranks need an ordinal comparison, and the database's
        // collation may not put capitals before lowercase letters.
        return tasks
            .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
            .ThenBy(x => x.CreatedAtUtc)
            .ToList();
    }

    public async Task<TaskResponse> GetTaskById(Guid id, string userId, CancellationToken ct)
    {
        var task = await _context.TodoItems
        .AsNoTracking()
        .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        if (task is null)
            throw new NotFoundException("Task not found.");

        return TaskResponse.FromEntity(task);
    }

    public async Task<TaskResponse?> UpdateTasks(UpdateTaskRequest request, Guid id, string userId, CancellationToken ct)
    {
        var task = await _context.TodoItems
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        

        if (task is null) 
            throw new NotFoundException("Task not found.");

        if (request.Title is not null)
            task.Title = request.Title;

        if (request.Description is not null)
            task.Description = request.Description;

        if (request.DueDateSet)
            task.DueDate = request.DueDate;

        if (request.PlanSet)
            await SetPlan(
                task, request.PlannedWeekStart, request.PlannedDate, request.WeekLexoRank, ct);

        if (request.Completed.HasValue)
            await SetCompleted(task, request.Completed.Value, ct);

        if (request.TodoListId.HasValue)
        {
            var todoListExists = await _context.TodoLists
                .AnyAsync(x => x.Id == request.TodoListId.Value && x.UserId == userId, ct);

            if (!todoListExists)
                throw new NotFoundException("Todo list not found.");

            task.TodoListId = request.TodoListId.Value;
        }

        task.UpdatedAt = DateTimeOffset.UtcNow;

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The task was modified by another request.");
        }

        return TaskResponse.FromEntity(task);
    }

    public async Task DeleteTasks(Guid id, string userId, CancellationToken ct)
    {
        var task = await _context.TodoItems
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        
        if (task is null)
            throw new NotFoundException("Task not found.");

        _context.TodoItems.Remove(task);

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The task was modified by another request.");
        }
    }

    public async Task<TaskResponse> SetTasksComplete(SetTaskCompleteRequest request, Guid id, string userId, CancellationToken ct)
    {
        var task = await _context.TodoItems
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        
        if (task is null)
            throw new NotFoundException("Task not found.");

        await SetCompleted(task, request.Completed, ct);
        task.UpdatedAt = DateTimeOffset.UtcNow;

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The task was modified by another request.");
        }

        return TaskResponse.FromEntity(task);
    }

    public async Task<TaskResponse> UpdateTasksPosition(UpdateTaskPositionRequest request, Guid id, string userId, CancellationToken ct)
{
    var task = await _context.TodoItems
        .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

    if (task is null)
        throw new NotFoundException("Task not found.");

    if (request.BeforeTaskId == id || request.AfterTaskId == id)
        throw new ValidationException("A task cannot be positioned relative to itself.");

    if (request.BeforeTaskId is not null && request.BeforeTaskId == request.AfterTaskId)
        throw new ValidationException("Before and after tasks must be different tasks.");

    var beforeTask = request.BeforeTaskId is null
        ? null
        : await _context.TodoItems.FirstOrDefaultAsync(
            x => x.Id == request.BeforeTaskId && x.UserId == userId,
            ct);

    var afterTask = request.AfterTaskId is null
        ? null
        : await _context.TodoItems.FirstOrDefaultAsync(
            x => x.Id == request.AfterTaskId && x.UserId == userId,
            ct);

    if (request.BeforeTaskId is not null && beforeTask is null)
        throw new NotFoundException("Before task not found.");

    if (request.AfterTaskId is not null && afterTask is null)
        throw new NotFoundException("After task not found.");

    if (beforeTask is not null && beforeTask.TodoListId != task.TodoListId)
        throw new ValidationException("Before task must belong to the same list.");

    if (afterTask is not null && afterTask.TodoListId != task.TodoListId)
        throw new ValidationException("After task must belong to the same list.");

    if (request.Order == TaskOrder.Week)
    {
        if (task.Plan is null)
            throw new ValidationException("Only a planned task can be moved within a week.");

        if (beforeTask is not null && beforeTask.Plan?.WeekStart != task.Plan.WeekStart)
            throw new ValidationException("Before task must be planned for the same week.");

        if (afterTask is not null && afterTask.Plan?.WeekStart != task.Plan.WeekStart)
            throw new ValidationException("After task must be planned for the same week.");
    }

    var beforeRank = GetRank(beforeTask, request.Order);
    var afterRank = GetRank(afterTask, request.Order);

    if (beforeRank is not null && afterRank is not null &&
        string.CompareOrdinal(beforeRank, afterRank) >= 0)
        throw new ValidationException("Before task must be ordered before the after task.");

    var newRank = (beforeRank, afterRank) switch
    {
        (null, null) => LexoRankCalculator.InitialRank(),

        (null, not null) => LexoRankCalculator.Before(afterRank),

        (not null, null) => LexoRankCalculator.After(beforeRank),

        (not null, not null) => LexoRankCalculator.Between(
            beforeRank,
            afterRank)
    };

    if (request.Order == TaskOrder.Week)
        task.Plan!.LexoRank = newRank;
    else
        task.LexoRank = newRank;

    try
    {
        await _context.SaveChangesAsync(ct);
    }
    catch (DbUpdateConcurrencyException)
    {
        throw new ConflictException("The task was modified by another request.");
    }

    return TaskResponse.FromEntity(task);
}

    private async Task SetCompleted(TodoItem task, bool completed, CancellationToken ct)
    {
        // Completing a task again doesn't change when it was first completed.
        if (task.Completed == completed) return;

        task.Completed = completed;
        task.CompletedAt = completed ? DateTimeOffset.UtcNow : null;

        // Subtasks are only ever completed along with their task, and only when the
        // user has asked for that. Reopening the task leaves them as they are.
        if (completed && await CompletesSubtasksWithTask(task.UserId, ct))
        {
            foreach (var subtask in task.SubItems)
                subtask.Completed = true;
        }
    }

    private async Task<bool> CompletesSubtasksWithTask(string userId, CancellationToken ct)
    {
        var setting = await _context.UserSettings
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .Select(x => (bool?)x.CompleteSubtasksWithTask)
            .FirstOrDefaultAsync(ct);

        return setting ?? new UserSettings().CompleteSubtasksWithTask;
    }

    private static string? GetRank(TodoItem? task, TaskOrder order) =>
        order == TaskOrder.Week ? task?.Plan?.LexoRank : task?.LexoRank;

    private async Task SetPlan(
        TodoItem task, DateOnly? weekStart, DateOnly? date, string? rank, CancellationToken ct)
    {
        if (weekStart is null)
        {
            task.Plan = null;
            return;
        }

        if (rank is null)
            rank = task.Plan?.WeekStart == weekStart
                ? task.Plan.LexoRank
                : await GetRankAtEndOfWeek(task.UserId, weekStart.Value, ct);

        task.Plan ??= new TaskPlan();
        task.Plan.WeekStart = weekStart.Value;
        task.Plan.PlannedDate = date;
        task.Plan.LexoRank = rank;
    }

    private async Task<string> GetRankAtEndOfWeek(
        string userId, DateOnly weekStart, CancellationToken ct)
    {
        var ranks = await _context.TodoItems
            .Where(x => x.UserId == userId && x.Plan!.WeekStart == weekStart)
            .Select(x => x.Plan!.LexoRank)
            .ToListAsync(ct);

        // Compared here for the same reason as in GetTasks.
        return LexoRankCalculator.Between(ranks.Max(StringComparer.Ordinal), null);
    }
}
