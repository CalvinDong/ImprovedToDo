using Api.Dtos.Tasks;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace ImprovedToDo.Api.Tests;

public sealed class SubtaskServiceTests : IAsyncLifetime
{
    private readonly TestDatabase _database = new();
    private SubtaskService _subtasks = null!;
    private TaskService _tasks = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _subtasks = new SubtaskService(_database.Context);
        _tasks = new TaskService(_database.Context);

        foreach (var id in new[] { "user-1", "user-2" })
            _database.Context.Users.Add(new ApplicationUser { Id = id, UserName = id });
        await _database.Context.SaveChangesAsync();
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    // Adding

    [Fact]
    public async Task CreateSubtask_SavesItIncompleteWithItsDueDate()
    {
        var task = await SeedTask("Plan trip");

        var result = await _subtasks.CreateSubtask(new CreateSubtaskRequest
        {
            Title = "Book flights",
            DueDate = new DateOnly(2026, 12, 20)
        }, task.Id, "user-1", default);

        var returned = Assert.Single(result.Subtasks);
        Assert.Equal("Book flights", returned.Title);
        Assert.False(returned.Completed);
        Assert.Equal(new DateOnly(2026, 12, 20), returned.DueDate);

        var stored = Assert.Single(await Reload(task.Id));
        Assert.Equal(returned.Id, stored.Id);
        Assert.Equal("Book flights", stored.Title);
        Assert.Equal(new DateOnly(2026, 12, 20), stored.DueDate);
    }

    [Fact]
    public async Task CreateSubtask_PutsEachNewSubtaskLast()
    {
        var task = await SeedTask("Plan trip");

        await AddSubtask(task.Id, "First");
        await AddSubtask(task.Id, "Second");
        var result = await AddSubtask(task.Id, "Third");

        Assert.Equal(["First", "Second", "Third"], result.Subtasks.Select(x => x.Title));
        Assert.Equal(["First", "Second", "Third"], (await Reload(task.Id)).Select(x => x.Title));
    }

    [Fact]
    public async Task CreateSubtask_GoesAfterSubtasksWhoseRanksStartWithCapitals()
    {
        var task = await SeedTask("Plan trip", ("Lower", "j"), ("Upper", "U"));

        var result = await AddSubtask(task.Id, "New");

        Assert.Equal(["Upper", "Lower", "New"], result.Subtasks.Select(x => x.Title));
    }

    [Fact]
    public async Task CreateSubtask_MarksTheTaskAsEdited()
    {
        var task = await SeedTask("Plan trip");
        var before = task.UpdatedAt;

        var result = await AddSubtask(task.Id, "Book flights");

        Assert.True(result.UpdatedAtUtc > before);
    }

    // Reading

    [Fact]
    public async Task GetTasks_ReturnsEachTasksSubtasksInOrder_WithCapitalsBeforeLowercase()
    {
        await SeedTask("Plan trip", ("Third", "j"), ("Second", "U"), ("First", "9"));
        await SeedTask("Unrelated", ("Other", "n"));

        var tasks = await _tasks.GetTasks(new GetTasksQuery(), "user-1", default);

        var trip = tasks.Single(x => x.Title == "Plan trip");
        Assert.Equal(["First", "Second", "Third"], trip.Subtasks.Select(x => x.Title));
        Assert.Equal(["Other"], tasks.Single(x => x.Title == "Unrelated").Subtasks.Select(x => x.Title));
    }

    [Fact]
    public async Task ChangingTheTaskItself_StillReturnsItsSubtasks()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        _database.Context.ChangeTracker.Clear();

        var renamed = await _tasks.UpdateTasks(
            new UpdateTaskRequest { Title = "Plan holiday" }, task.Id, "user-1", default);
        _database.Context.ChangeTracker.Clear();
        var completed = await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);
        _database.Context.ChangeTracker.Clear();
        var fetched = await _tasks.GetTaskById(task.Id, "user-1", default);

        Assert.Equal(["Book flights"], renamed!.Subtasks.Select(x => x.Title));
        Assert.Equal(["Book flights"], completed.Subtasks.Select(x => x.Title));
        Assert.Equal(["Book flights"], fetched.Subtasks.Select(x => x.Title));
    }

    // Changing

    [Fact]
    public async Task UpdateSubtask_RenamesCompletesAndSetsDueDate()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        var subtaskId = task.SubItems[0].Id;

        var result = await _subtasks.UpdateSubtask(new UpdateSubtaskRequest
        {
            Title = "Book cheap flights",
            Completed = true,
            DueDateSet = true,
            DueDate = new DateOnly(2026, 12, 18)
        }, task.Id, subtaskId, "user-1", default);

        var returned = Assert.Single(result.Subtasks);
        Assert.Equal("Book cheap flights", returned.Title);
        Assert.True(returned.Completed);

        var stored = Assert.Single(await Reload(task.Id));
        Assert.Equal("Book cheap flights", stored.Title);
        Assert.True(stored.Completed);
        Assert.Equal(new DateOnly(2026, 12, 18), stored.DueDate);
    }

    [Fact]
    public async Task UpdateSubtask_KeepsFieldsThatAreLeftOut()
    {
        var task = await SeedTask("Plan trip");
        var created = await _subtasks.CreateSubtask(new CreateSubtaskRequest
        {
            Title = "Book flights",
            DueDate = new DateOnly(2026, 12, 18)
        }, task.Id, "user-1", default);
        var subtaskId = created.Subtasks[0].Id;
        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { Completed = true });

        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { Title = "Renamed" });

        var stored = Assert.Single(await Reload(task.Id));
        Assert.Equal("Renamed", stored.Title);
        Assert.True(stored.Completed);
        Assert.Equal(new DateOnly(2026, 12, 18), stored.DueDate);
    }

    [Fact]
    public async Task UpdateSubtask_ClearsDueDateOnlyWhenAskedTo()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        var subtaskId = task.SubItems[0].Id;
        await Update(task.Id, subtaskId,
            new UpdateSubtaskRequest { DueDateSet = true, DueDate = new DateOnly(2026, 12, 18) });

        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { DueDate = null });
        Assert.Equal(new DateOnly(2026, 12, 18), Assert.Single(await Reload(task.Id)).DueDate);

        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { DueDateSet = true, DueDate = null });
        Assert.Null(Assert.Single(await Reload(task.Id)).DueDate);
    }

    [Fact]
    public async Task UpdateSubtask_CanReopenACompletedSubtask()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        var subtaskId = task.SubItems[0].Id;
        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { Completed = true });

        await Update(task.Id, subtaskId, new UpdateSubtaskRequest { Completed = false });

        Assert.False(Assert.Single(await Reload(task.Id)).Completed);
    }

    [Fact]
    public async Task CompletingEverySubtask_DoesNotCompleteTheTask()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"), ("Pack", "j"));

        foreach (var subtask in task.SubItems.ToList())
            await Update(task.Id, subtask.Id, new UpdateSubtaskRequest { Completed = true });

        _database.Context.ChangeTracker.Clear();
        var stored = await _tasks.GetTaskById(task.Id, "user-1", default);
        Assert.All(stored.Subtasks, x => Assert.True(x.Completed));
        Assert.False(stored.Completed);
        Assert.Null(stored.CompletedAtUtc);
    }

    // Moving

    [Fact]
    public async Task UpdateSubtaskPosition_BetweenTwoSubtasks_PutsItThere()
    {
        var task = await SeedTask("Plan trip", ("First", "U"), ("Second", "j"), ("Moving", "r"));

        var result = await Move(task, "Moving", before: "First", after: "Second");

        Assert.Equal(["First", "Moving", "Second"], result.Subtasks.Select(x => x.Title));
        Assert.Equal(["First", "Moving", "Second"], (await Reload(task.Id)).Select(x => x.Title));
    }

    [Fact]
    public async Task UpdateSubtaskPosition_ToTheStartOrEnd_PutsItThere()
    {
        var task = await SeedTask("Plan trip", ("First", "U"), ("Second", "j"), ("Third", "r"));

        await Move(task, "Third", before: null, after: "First");
        Assert.Equal(["Third", "First", "Second"], (await Reload(task.Id)).Select(x => x.Title));

        await Move(task, "First", before: "Second", after: null);
        Assert.Equal(["Third", "Second", "First"], (await Reload(task.Id)).Select(x => x.Title));
    }

    [Theory]
    [InlineData("Moving", null)]
    [InlineData(null, "Moving")]
    [InlineData("Other", "Other")]
    [InlineData("Other", "Moving")]
    public async Task UpdateSubtaskPosition_WithImpossibleNeighbours_IsRejected(string? before, string? after)
    {
        var task = await SeedTask("Plan trip", ("Moving", "U"), ("Other", "j"));

        await Assert.ThrowsAsync<ValidationException>(() => Move(task, "Moving", before, after));

        Assert.Equal(["Moving", "Other"], (await Reload(task.Id)).Select(x => x.Title));
    }

    [Fact]
    public async Task UpdateSubtaskPosition_WithNeighboursInTheWrongOrder_IsRejected()
    {
        var task = await SeedTask("Plan trip", ("First", "U"), ("Second", "j"), ("Moving", "r"));

        await Assert.ThrowsAsync<ValidationException>(
            () => Move(task, "Moving", before: "Second", after: "First"));

        Assert.Equal("r", (await Reload(task.Id)).Single(x => x.Title == "Moving").LexoRank);
    }

    [Fact]
    public async Task UpdateSubtaskPosition_NextToAnotherTasksSubtask_IsNotFound()
    {
        var task = await SeedTask("Plan trip", ("Moving", "U"));
        var other = await SeedTask("Other task", ("Elsewhere", "j"));

        await Assert.ThrowsAsync<NotFoundException>(() => _subtasks.UpdateSubtaskPosition(
            new UpdateSubtaskPositionRequest { BeforeSubtaskId = other.SubItems[0].Id },
            task.Id, task.SubItems[0].Id, "user-1", default));

        Assert.Equal("U", Assert.Single(await Reload(task.Id)).LexoRank);
    }

    // Deleting

    [Fact]
    public async Task DeleteSubtask_RemovesOnlyThatSubtask()
    {
        var task = await SeedTask("Plan trip", ("Keep", "U"), ("Remove", "j"));
        var removeId = task.SubItems.Single(x => x.Name == "Remove").Id;

        var result = await _subtasks.DeleteSubtask(task.Id, removeId, "user-1", default);

        Assert.Equal(["Keep"], result.Subtasks.Select(x => x.Title));
        Assert.Equal(["Keep"], (await Reload(task.Id)).Select(x => x.Title));
        Assert.False(await _database.Context.TodoSubItems.AnyAsync(x => x.Id == removeId));
    }

    [Fact]
    public async Task DeletingATask_DeletesItsSubtasks()
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        await SeedTask("Other task", ("Unrelated", "U"));

        await _tasks.DeleteTasks(task.Id, "user-1", default);

        var remaining = await _database.Context.TodoSubItems.Select(x => x.Name).ToListAsync();
        Assert.Equal(["Unrelated"], remaining);
    }

    // Whose subtasks

    [Theory]
    [InlineData("create")]
    [InlineData("update")]
    [InlineData("move")]
    [InlineData("delete")]
    public async Task ChangingAnotherUsersSubtasks_IsNotFoundAndChangesNothing(string operation)
    {
        var task = await SeedTaskFor("user-1", "Private", ("Theirs", "U"));
        var subtaskId = task.SubItems[0].Id;

        await Assert.ThrowsAsync<NotFoundException>(() => Act(operation, task.Id, subtaskId, "user-2"));

        var stored = Assert.Single(await Reload(task.Id));
        Assert.Equal("Theirs", stored.Title);
        Assert.False(stored.Completed);
        Assert.Equal("U", stored.LexoRank);
    }

    [Theory]
    [InlineData("update")]
    [InlineData("move")]
    [InlineData("delete")]
    public async Task ChangingASubtaskThroughTheWrongTask_IsNotFoundAndChangesNothing(string operation)
    {
        var task = await SeedTask("Plan trip", ("Book flights", "U"));
        var other = await SeedTask("Other task");

        await Assert.ThrowsAsync<NotFoundException>(
            () => Act(operation, other.Id, task.SubItems[0].Id, "user-1"));

        var stored = Assert.Single(await Reload(task.Id));
        Assert.Equal("Book flights", stored.Title);
        Assert.False(stored.Completed);
        Assert.Empty(await Reload(other.Id));
    }

    [Fact]
    public async Task ChangingASubtaskThatDoesNotExist_IsNotFound()
    {
        var task = await SeedTask("Plan trip");

        await Assert.ThrowsAsync<NotFoundException>(
            () => Act("update", task.Id, Guid.NewGuid(), "user-1"));
    }

    // Completing the task

    [Fact]
    public async Task CompletingATask_LeavesItsSubtasksAlone_ByDefault()
    {
        var task = await SeedTaskWithProgress("Plan trip", ("Done", "U", true), ("Not done", "j", false));

        var result = await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);

        Assert.True(result.Completed);
        Assert.Equal([true, false], result.Subtasks.Select(x => x.Completed));
        Assert.Equal([true, false], (await Reload(task.Id)).Select(x => x.Completed));
    }

    [Fact]
    public async Task CompletingATask_LeavesItsSubtasksAlone_WhenTheSettingIsOff()
    {
        await SetCompleteSubtasksWithTask("user-1", false);
        var task = await SeedTask("Plan trip", ("Not done", "U"));

        await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);

        Assert.False(Assert.Single(await Reload(task.Id)).Completed);
    }

    [Theory]
    [InlineData("complete")]
    [InlineData("update")]
    public async Task CompletingATask_CompletesItsUnfinishedSubtasks_WhenTheSettingIsOn(string how)
    {
        await SetCompleteSubtasksWithTask("user-1", true);
        var task = await SeedTaskWithProgress("Plan trip", ("Done", "U", true), ("Not done", "j", false));

        var result = how == "complete"
            ? await _tasks.SetTasksComplete(
                new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default)
            : (await _tasks.UpdateTasks(
                new UpdateTaskRequest { Completed = true }, task.Id, "user-1", default))!;

        Assert.Equal([true, true], result.Subtasks.Select(x => x.Completed));
        Assert.Equal([true, true], (await Reload(task.Id)).Select(x => x.Completed));
    }

    [Fact]
    public async Task ReopeningATask_LeavesItsSubtasksAsTheyAre()
    {
        await SetCompleteSubtasksWithTask("user-1", true);
        var task = await SeedTask("Plan trip", ("Book flights", "U"), ("Pack", "j"));
        await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);

        var result = await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = false }, task.Id, "user-1", default);

        Assert.False(result.Completed);
        Assert.Equal([true, true], (await Reload(task.Id)).Select(x => x.Completed));
    }

    [Fact]
    public async Task OneUsersSetting_DoesNotAffectAnotherUsersTasks()
    {
        await SetCompleteSubtasksWithTask("user-2", true);
        var task = await SeedTask("Plan trip", ("Not done", "U"));

        await _tasks.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);

        Assert.False(Assert.Single(await Reload(task.Id)).Completed);
    }

    private Task<TaskResponse> AddSubtask(Guid taskId, string title) =>
        _subtasks.CreateSubtask(new CreateSubtaskRequest { Title = title }, taskId, "user-1", default);

    private Task<TaskResponse> Update(Guid taskId, Guid subtaskId, UpdateSubtaskRequest request) =>
        _subtasks.UpdateSubtask(request, taskId, subtaskId, "user-1", default);

    private Task<TaskResponse> Move(TodoItem task, string moving, string? before, string? after)
    {
        Guid? IdOf(string? title) => title is null ? null : task.SubItems.Single(x => x.Name == title).Id;

        return _subtasks.UpdateSubtaskPosition(new UpdateSubtaskPositionRequest
        {
            BeforeSubtaskId = IdOf(before),
            AfterSubtaskId = IdOf(after)
        }, task.Id, IdOf(moving)!.Value, "user-1", default);
    }

    private Task Act(string operation, Guid taskId, Guid subtaskId, string userId) => operation switch
    {
        "create" => _subtasks.CreateSubtask(new CreateSubtaskRequest { Title = "Sneaky" }, taskId, userId, default),
        "update" => _subtasks.UpdateSubtask(
            new UpdateSubtaskRequest { Title = "Hacked", Completed = true }, taskId, subtaskId, userId, default),
        "move" => _subtasks.UpdateSubtaskPosition(new UpdateSubtaskPositionRequest(), taskId, subtaskId, userId, default),
        _ => _subtasks.DeleteSubtask(taskId, subtaskId, userId, default)
    };

    private async Task SetCompleteSubtasksWithTask(string userId, bool value)
    {
        _database.Context.UserSettings.Add(new UserSettings { UserId = userId, CompleteSubtasksWithTask = value });
        await _database.Context.SaveChangesAsync();
    }

    /// <summary>The task's subtasks as stored, in order.</summary>
    private async Task<List<SubTaskDto>> Reload(Guid taskId)
    {
        _database.Context.ChangeTracker.Clear();
        var task = await _database.Context.TodoItems.AsNoTracking().SingleAsync(x => x.Id == taskId);
        return SubTaskDto.InOrder(task.SubItems.Select(SubTaskDto.FromEntity));
    }

    private Task<TodoItem> SeedTask(string title, params (string Title, string Rank)[] subtasks) =>
        Seed("user-1", title, subtasks.Select(x => (x.Title, x.Rank, false)));

    private Task<TodoItem> SeedTaskWithProgress(
        string title, params (string Title, string Rank, bool Completed)[] subtasks) =>
        Seed("user-1", title, subtasks);

    private Task<TodoItem> SeedTaskFor(
        string userId, string title, params (string Title, string Rank)[] subtasks) =>
        Seed(userId, title, subtasks.Select(x => (x.Title, x.Rank, false)));

    private async Task<TodoItem> Seed(
        string userId, string title, IEnumerable<(string Title, string Rank, bool Completed)> subtasks)
    {
        var task = new TodoItem
        {
            Id = Guid.NewGuid(),
            Title = title,
            LexoRank = "n",
            UserId = userId,
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-1),
            UpdatedAt = DateTimeOffset.UtcNow.AddDays(-1),
            SubItems = subtasks.Select(x => new TodoSubItem
            {
                Id = Guid.NewGuid(),
                Name = x.Title,
                LexoRank = x.Rank,
                Completed = x.Completed
            }).ToList()
        };

        _database.Context.TodoItems.Add(task);
        await _database.Context.SaveChangesAsync();
        return task;
    }
}
