using Api.Dtos.Tasks;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace ImprovedToDo.Api.Tests;

public sealed class TaskServiceTests : IAsyncLifetime
{
    private static readonly DateOnly Monday = new(2026, 12, 14);

    private readonly TestDatabase _database = new();
    private TaskService _service = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _service = new TaskService(_database.Context);
        await EnsureUserExists("user-1");
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    [Fact]
    public async Task CreateTask_PersistsTaskForUserAsIncomplete()
    {
        var result = await _service.CreateTask(new CreateTaskRequest
        {
            Title = "Write tests",
            Description = "Backend coverage",
            LexoRank = "n"
        }, "user-1", default);

        var stored = await _database.Context.TodoItems.SingleAsync();
        Assert.Equal(result.Id, stored.Id);
        Assert.Equal("Write tests", stored.Title);
        Assert.Equal("user-1", stored.UserId);
        Assert.False(stored.Completed);
    }

    [Fact]
    public async Task UpdateTask_ChangesProvidedFieldsAndPersistsThem()
    {
        var task = await SeedTask("user-1", "Original", "n");

        var result = await _service.UpdateTasks(new UpdateTaskRequest
        {
            Title = "Edited",
            Description = "Changed",
            Completed = true
        }, task.Id, "user-1", default);

        Assert.Equal("Edited", result!.Title);
        Assert.Equal("Changed", result.Description);
        Assert.True(result.Completed);
        Assert.NotNull(result.UpdatedAtUtc);
        Assert.Equal("Edited", (await _database.Context.TodoItems.FindAsync(task.Id))!.Title);
    }

    [Fact]
    public async Task DeleteTask_RemovesTaskFromDatabase()
    {
        var task = await SeedTask("user-1", "Delete me", "n");

        await _service.DeleteTasks(task.Id, "user-1", default);

        Assert.False(await _database.Context.TodoItems.AnyAsync(x => x.Id == task.Id));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SetTaskComplete_PersistsRequestedState(bool completed)
    {
        var task = await SeedTask("user-1", "Toggle", "n", !completed);

        var result = await _service.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = completed }, task.Id, "user-1", default);

        Assert.Equal(completed, result.Completed);
        Assert.Equal(completed, (await _database.Context.TodoItems.FindAsync(task.Id))!.Completed);
    }

    [Fact]
    public async Task UpdatePosition_BetweenTwoTasks_AssignsRankBetweenNeighbours()
    {
        var before = await SeedTask("user-1", "Before", "a");
        var moving = await SeedTask("user-1", "Moving", "z");
        var after = await SeedTask("user-1", "After", "y");

        var result = await _service.UpdateTasksPosition(new UpdateTaskPositionRequest
        {
            BeforeTaskId = before.Id,
            AfterTaskId = after.Id
        }, moving.Id, "user-1", default);

        Assert.True(string.CompareOrdinal(before.LexoRank, result.LexoRank) < 0);
        Assert.True(string.CompareOrdinal(result.LexoRank, after.LexoRank) < 0);
        Assert.Equal(result.LexoRank, (await _database.Context.TodoItems.FindAsync(moving.Id))!.LexoRank);
    }

    [Fact]
    public async Task UpdatePosition_BeforeFirstTask_AssignsLowerRank()
    {
        var moving = await SeedTask("user-1", "Moving", "z");
        var after = await SeedTask("user-1", "First", "n");

        var result = await _service.UpdateTasksPosition(
            new UpdateTaskPositionRequest { AfterTaskId = after.Id }, moving.Id, "user-1", default);

        Assert.True(string.CompareOrdinal(result.LexoRank, after.LexoRank) < 0);
    }

    [Fact]
    public async Task UpdatePosition_AfterLastTask_AssignsHigherRank()
    {
        var before = await SeedTask("user-1", "Last", "n");
        var moving = await SeedTask("user-1", "Moving", "a");

        var result = await _service.UpdateTasksPosition(
            new UpdateTaskPositionRequest { BeforeTaskId = before.Id }, moving.Id, "user-1", default);

        Assert.True(string.CompareOrdinal(result.LexoRank, before.LexoRank) > 0);
    }

    [Fact]
    public async Task UpdatePosition_RelativeToItself_IsRejected()
    {
        var task = await SeedTask("user-1", "Task", "n");

        await Assert.ThrowsAsync<ValidationException>(() => _service.UpdateTasksPosition(
            new UpdateTaskPositionRequest { BeforeTaskId = task.Id }, task.Id, "user-1", default));
    }

    [Fact]
    public async Task GetTasks_ReturnsOnlyCurrentUsersTasks()
    {
        await SeedTask("user-1", "Mine", "a");
        await SeedTask("user-2", "Theirs", "b");

        var results = (await _service.GetTasks(new GetTasksQuery(), "user-1", default)).ToList();

        var task = Assert.Single(results);
        Assert.Equal("Mine", task.Title);
    }

    [Fact]
    public async Task GetTasks_OrdersRanksWithCapitalsBeforeLowercase()
    {
        await SeedTask("user-1", "Third", "j");
        await SeedTask("user-1", "Second", "U");
        await SeedTask("user-1", "First", "9");

        var results = await _service.GetTasks(new GetTasksQuery(), "user-1", default);

        Assert.Equal(["First", "Second", "Third"], results.Select(x => x.Title));
    }

    [Fact]
    public async Task UpdatePosition_IsReflectedInTheOrderTasksAreListed()
    {
        var first = await SeedTask("user-1", "First", "U");
        var second = await SeedTask("user-1", "Second", "j");
        var moving = await SeedTask("user-1", "Moving", "r");

        await _service.UpdateTasksPosition(new UpdateTaskPositionRequest
        {
            BeforeTaskId = first.Id,
            AfterTaskId = second.Id
        }, moving.Id, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        var results = await _service.GetTasks(new GetTasksQuery(), "user-1", default);
        Assert.Equal(["First", "Moving", "Second"], results.Select(x => x.Title));
    }

    [Fact]
    public async Task GetAnotherUsersTask_ReturnsNotFoundWithoutLeakingIt()
    {
        var task = await SeedTask("owner", "Private", "n");

        await Assert.ThrowsAsync<NotFoundException>(
            () => _service.GetTaskById(task.Id, "intruder", default));
    }

    [Theory]
    [InlineData("update")]
    [InlineData("delete")]
    [InlineData("complete")]
    [InlineData("move")]
    public async Task MutatingAnotherUsersTask_ReturnsNotFoundAndLeavesTaskUnchanged(string operation)
    {
        var task = await SeedTask("owner", "Private", "n");

        Task action = operation switch
        {
            "update" => _service.UpdateTasks(new UpdateTaskRequest { Title = "Hacked" }, task.Id, "intruder", default),
            "delete" => _service.DeleteTasks(task.Id, "intruder", default),
            "complete" => _service.SetTasksComplete(new SetTaskCompleteRequest { Completed = true }, task.Id, "intruder", default),
            _ => _service.UpdateTasksPosition(new UpdateTaskPositionRequest(), task.Id, "intruder", default)
        };

        await Assert.ThrowsAsync<NotFoundException>(() => action);
        _database.Context.ChangeTracker.Clear();
        var unchanged = await _database.Context.TodoItems.SingleAsync(x => x.Id == task.Id);
        Assert.Equal("Private", unchanged.Title);
        Assert.False(unchanged.Completed);
        Assert.Equal("n", unchanged.LexoRank);
    }

    [Fact]
    public async Task GetTasks_CanFilterByCompletionAndSearchText()
    {
        await SeedTask("user-1", "Matching completed task", "b", true);
        await SeedTask("user-1", "Matching open task", "a", false);
        await SeedTask("user-1", "Unrelated", "c", true);

        var results = (await _service.GetTasks(new GetTasksQuery
        {
            Completed = true,
            Search = "Matching"
        }, "user-1", default)).ToList();

        var task = Assert.Single(results);
        Assert.Equal("Matching completed task", task.Title);
    }

    [Fact]
    public async Task CreateTask_WithPlan_IsReturnedWithThatPlanWhenListed()
    {
        await _service.CreateTask(new CreateTaskRequest
        {
            Title = "Planned",
            LexoRank = "n",
            PlannedWeekStart = new DateOnly(2026, 12, 14),
            PlannedDate = new DateOnly(2026, 12, 16)
        }, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        var task = Assert.Single(await _service.GetTasks(new GetTasksQuery(), "user-1", default));
        Assert.Equal(new DateOnly(2026, 12, 14), task.PlannedWeekStart);
        Assert.Equal(new DateOnly(2026, 12, 16), task.PlannedDate);
    }

    [Fact]
    public async Task CreateTask_WithoutPlan_IsUnplanned()
    {
        var result = await _service.CreateTask(
            new CreateTaskRequest { Title = "Someday", LexoRank = "n" }, "user-1", default);

        Assert.Null(result.PlannedWeekStart);
        Assert.Null(result.PlannedDate);
    }

    [Fact]
    public async Task UpdateTask_MovesPlanFromWeekToDayAndBackThenClearsIt()
    {
        var task = await SeedTask("user-1", "Task", "n");
        var monday = new DateOnly(2026, 12, 14);
        var wednesday = new DateOnly(2026, 12, 16);

        await AssertPlanPersists(task.Id, monday, null);
        await AssertPlanPersists(task.Id, monday, wednesday);
        await AssertPlanPersists(task.Id, monday, null);
        await AssertPlanPersists(task.Id, null, null);
    }

    [Fact]
    public async Task UpdateTask_WithoutPlanSet_KeepsExistingPlan()
    {
        var task = await SeedTask("user-1", "Original", "n");
        var monday = new DateOnly(2026, 12, 14);
        await AssertPlanPersists(task.Id, monday, monday);

        await _service.UpdateTasks(new UpdateTaskRequest { Title = "Renamed" }, task.Id, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        var stored = await _service.GetTaskById(task.Id, "user-1", default);
        Assert.Equal("Renamed", stored.Title);
        Assert.Equal(monday, stored.PlannedWeekStart);
        Assert.Equal(monday, stored.PlannedDate);
    }

    [Fact]
    public async Task UpdateTask_ChangingPlan_KeepsOtherFields()
    {
        var task = await SeedTask("user-1", "Keep me", "n", completed: true);

        await AssertPlanPersists(task.Id, new DateOnly(2026, 12, 14), null);

        var stored = await _service.GetTaskById(task.Id, "user-1", default);
        Assert.Equal("Keep me", stored.Title);
        Assert.True(stored.Completed);
    }

    [Fact]
    public async Task PlanningAnotherUsersTask_ReturnsNotFoundAndLeavesItUnplanned()
    {
        var task = await SeedTask("owner", "Private", "n");

        await Assert.ThrowsAsync<NotFoundException>(() => _service.UpdateTasks(
            new UpdateTaskRequest { PlanSet = true, PlannedWeekStart = new DateOnly(2026, 12, 14) },
            task.Id, "intruder", default));
        _database.Context.ChangeTracker.Clear();

        Assert.Null((await _service.GetTaskById(task.Id, "owner", default)).PlannedWeekStart);
    }

    [Fact]
    public async Task CreateTask_WithDueDate_IsReturnedWithThatDateWhenListed()
    {
        await _service.CreateTask(new CreateTaskRequest
        {
            Title = "Pay rent",
            LexoRank = "n",
            DueDate = new DateOnly(2026, 12, 31)
        }, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        var task = Assert.Single(await _service.GetTasks(new GetTasksQuery(), "user-1", default));
        Assert.Equal(new DateOnly(2026, 12, 31), task.DueDate);
    }

    [Fact]
    public async Task UpdateTask_SetsChangesAndClearsDueDate()
    {
        var task = await SeedTask("user-1", "Task", "n");

        await AssertDueDatePersists(task.Id, new DateOnly(2026, 12, 18));
        await AssertDueDatePersists(task.Id, new DateOnly(2027, 1, 1));
        await AssertDueDatePersists(task.Id, null);
    }

    [Fact]
    public async Task UpdateTask_ChangingTitleOrPlan_KeepsDueDate()
    {
        var task = await SeedTask("user-1", "Original", "n");
        var friday = new DateOnly(2026, 12, 18);
        await AssertDueDatePersists(task.Id, friday);

        await _service.UpdateTasks(new UpdateTaskRequest { Title = "Renamed" }, task.Id, "user-1", default);
        await AssertPlanPersists(task.Id, new DateOnly(2026, 12, 14), new DateOnly(2026, 12, 16));
        await AssertPlanPersists(task.Id, null, null);

        var stored = await _service.GetTaskById(task.Id, "user-1", default);
        Assert.Equal("Renamed", stored.Title);
        Assert.Equal(friday, stored.DueDate);
    }

    [Fact]
    public async Task UpdateTask_ChangingDueDateOnly_KeepsPlan()
    {
        var task = await SeedTask("user-1", "Task", "n");
        var monday = new DateOnly(2026, 12, 14);
        await AssertPlanPersists(task.Id, monday, monday);

        await AssertDueDatePersists(task.Id, new DateOnly(2026, 12, 18));

        var stored = await _service.GetTaskById(task.Id, "user-1", default);
        Assert.Equal(monday, stored.PlannedWeekStart);
        Assert.Equal(monday, stored.PlannedDate);
    }

    [Fact]
    public async Task SettingAnotherUsersDueDate_ReturnsNotFoundAndLeavesItUnchanged()
    {
        var task = await SeedTask("owner", "Private", "n");

        await Assert.ThrowsAsync<NotFoundException>(() => _service.UpdateTasks(
            new UpdateTaskRequest { DueDateSet = true, DueDate = new DateOnly(2026, 12, 18) },
            task.Id, "intruder", default));
        _database.Context.ChangeTracker.Clear();

        Assert.Null((await _service.GetTaskById(task.Id, "owner", default)).DueDate);
    }

    [Fact]
    public async Task UpdatePosition_InWeek_ChangesOnlyTheWeekOrder()
    {
        var first = await SeedPlannedTask("First", "A", Monday, "U");
        var second = await SeedPlannedTask("Second", "B", Monday, "j");
        var moving = await SeedPlannedTask("Moving", "C", Monday, "r");

        var result = await _service.UpdateTasksPosition(new UpdateTaskPositionRequest
        {
            Order = TaskOrder.Week,
            BeforeTaskId = first.Id,
            AfterTaskId = second.Id
        }, moving.Id, "user-1", default);

        Assert.Equal(["First", "Moving", "Second"], await TitlesInWeek(Monday));
        Assert.Equal(["First", "Second", "Moving"], await TitlesInAllTasks());
        Assert.Equal(Monday, result.PlannedWeekStart);
    }

    [Fact]
    public async Task UpdatePosition_InAllTasks_ChangesOnlyThatOrder()
    {
        var first = await SeedPlannedTask("First", "U", Monday, "A");
        await SeedPlannedTask("Second", "j", Monday, "B");
        var moving = await SeedPlannedTask("Moving", "r", Monday, "C");

        await _service.UpdateTasksPosition(
            new UpdateTaskPositionRequest { AfterTaskId = first.Id }, moving.Id, "user-1", default);

        Assert.Equal(["Moving", "First", "Second"], await TitlesInAllTasks());
        Assert.Equal(["First", "Second", "Moving"], await TitlesInWeek(Monday));
    }

    [Theory]
    [InlineData(true, "Moving", "First", "Second")]
    [InlineData(false, "First", "Second", "Moving")]
    public async Task UpdatePosition_InWeek_CanMoveToEitherEnd(bool toStart, params string[] expected)
    {
        var first = await SeedPlannedTask("First", "A", Monday, toStart ? "U" : "a");
        var second = await SeedPlannedTask("Second", "B", Monday, toStart ? "j" : "b");
        var moving = await SeedPlannedTask("Moving", "C", Monday, toStart ? "r" : "U");

        await _service.UpdateTasksPosition(new UpdateTaskPositionRequest
        {
            Order = TaskOrder.Week,
            BeforeTaskId = toStart ? null : second.Id,
            AfterTaskId = toStart ? first.Id : null
        }, moving.Id, "user-1", default);

        Assert.Equal(expected, await TitlesInWeek(Monday));
    }

    [Theory]
    [InlineData("the moved task is unplanned")]
    [InlineData("the task before is unplanned")]
    [InlineData("the task after is in another week")]
    [InlineData("the neighbours are the wrong way round")]
    public async Task UpdatePosition_InWeek_RejectsInvalidMovesAndKeepsTheOrder(string because)
    {
        var first = await SeedPlannedTask("First", "A", Monday, "U");
        var second = await SeedPlannedTask("Second", "B", Monday, "j");
        var third = await SeedPlannedTask("Third", "C", Monday, "r");
        var nextWeek = await SeedPlannedTask("Next week", "D", Monday.AddDays(7), "z");
        var unplanned = await SeedTask("user-1", "Unplanned", "E");

        var (moving, before, after) = because switch
        {
            "the moved task is unplanned" => (unplanned, first, second),
            "the task before is unplanned" => (third, unplanned, second),
            "the task after is in another week" => (third, first, nextWeek),
            _ => (third, second, first)
        };

        await Assert.ThrowsAsync<ValidationException>(() => _service.UpdateTasksPosition(
            new UpdateTaskPositionRequest
            {
                Order = TaskOrder.Week,
                BeforeTaskId = before.Id,
                AfterTaskId = after.Id
            }, moving.Id, "user-1", default));

        Assert.Equal(["First", "Second", "Third"], await TitlesInWeek(Monday));
    }

    [Fact]
    public async Task PlanningATask_WithoutARank_PutsItLastInThatWeek()
    {
        // "j" is last, although a case-insensitive comparison would say "U" is.
        await SeedPlannedTask("First", "A", Monday, "U");
        await SeedPlannedTask("Second", "B", Monday, "j");
        await SeedPlannedTask("Next week", "C", Monday.AddDays(7), "z");
        var existing = await SeedTask("user-1", "Existing", "0");

        await AssertPlanPersists(existing.Id, Monday, null);
        await _service.CreateTask(new CreateTaskRequest
        {
            Title = "New",
            LexoRank = "1",
            PlannedWeekStart = Monday
        }, "user-1", default);

        Assert.Equal(["First", "Second", "Existing", "New"], await TitlesInWeek(Monday));
    }

    [Fact]
    public async Task UpdateTask_ChangingTheDayWithinAWeek_KeepsItsPlaceUnlessGivenARank()
    {
        var moving = await SeedPlannedTask("Moving", "A", Monday, "U");
        await SeedPlannedTask("Other", "B", Monday, "j");

        await AssertPlanPersists(moving.Id, Monday, Monday.AddDays(4));
        Assert.Equal(["Moving", "Other"], await TitlesInWeek(Monday));

        await _service.UpdateTasks(new UpdateTaskRequest
        {
            PlanSet = true,
            PlannedWeekStart = Monday,
            PlannedDate = Monday,
            WeekLexoRank = "r"
        }, moving.Id, "user-1", default);
        Assert.Equal(["Other", "Moving"], await TitlesInWeek(Monday));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("Uz0", true)]
    [InlineData("", false)]
    [InlineData("U-1", false)]
    [InlineData("U\n", false)]
    public void WeekRank_MustOnlyContainRankCharacters(string? rank, bool isValid)
    {
        var create = new CreateTaskRequest
        {
            Title = "Task", LexoRank = "n", PlannedWeekStart = Monday, WeekLexoRank = rank
        };
        var update = new UpdateTaskRequest
        {
            PlanSet = true, PlannedWeekStart = Monday, WeekLexoRank = rank
        };

        Assert.Equal(isValid, new CreateTaskValidator().Validate(create).IsValid);
        Assert.Equal(isValid, new UpdateTaskValidator().Validate(update).IsValid);
    }

    [Fact]
    public async Task CompletingAPlannedTask_ReturnsItStillPlanned()
    {
        var task = await SeedPlannedTask("Task", "A", Monday, "U");

        var result = await _service.SetTasksComplete(
            new SetTaskCompleteRequest { Completed = true }, task.Id, "user-1", default);

        Assert.Equal(Monday, result.PlannedWeekStart);
        Assert.Equal("U", result.WeekLexoRank);
    }

    [Theory]
    [InlineData("complete")]
    [InlineData("update")]
    public async Task CompletingATask_RecordsWhen_UntilItIsReopened(string endpoint)
    {
        var task = await SeedTask("user-1", "Task", "n");
        var before = DateTimeOffset.UtcNow;

        await SetCompleted(true);
        var completedAt = (await _service.GetTaskById(task.Id, "user-1", default)).CompletedAtUtc;
        Assert.InRange(completedAt!.Value, before, DateTimeOffset.UtcNow);

        // Neither completing it again nor editing it makes it look newly finished.
        await SetCompleted(true);
        await _service.UpdateTasks(new UpdateTaskRequest { Title = "Renamed" }, task.Id, "user-1", default);
        _database.Context.ChangeTracker.Clear();
        var listed = Assert.Single(await _service.GetTasks(new GetTasksQuery(), "user-1", default));
        Assert.Equal(completedAt, listed.CompletedAtUtc);

        await SetCompleted(false);
        Assert.Null((await _service.GetTaskById(task.Id, "user-1", default)).CompletedAtUtc);

        async Task SetCompleted(bool completed)
        {
            if (endpoint == "complete")
                await _service.SetTasksComplete(
                    new SetTaskCompleteRequest { Completed = completed }, task.Id, "user-1", default);
            else
                await _service.UpdateTasks(
                    new UpdateTaskRequest { Completed = completed }, task.Id, "user-1", default);
            _database.Context.ChangeTracker.Clear();
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DeletingOrUnplanningATask_RemovesOnlyItsOwnPlan(bool delete)
    {
        var task = await SeedPlannedTask("Task", "A", Monday, "U");
        var other = await SeedPlannedTask("Other", "B", Monday, "j");

        if (delete)
            await _service.DeleteTasks(task.Id, "user-1", default);
        else
            await AssertPlanPersists(task.Id, null, null);
        _database.Context.ChangeTracker.Clear();

        Assert.Equal(other.Id, (await _database.Context.TaskPlans.SingleAsync()).TaskId);
        Assert.Equal(!delete, await _database.Context.TodoItems.AnyAsync(x => x.Id == task.Id));
    }

    private async Task AssertDueDatePersists(Guid taskId, DateOnly? dueDate)
    {
        await _service.UpdateTasks(
            new UpdateTaskRequest { DueDateSet = true, DueDate = dueDate }, taskId, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        Assert.Equal(dueDate, (await _service.GetTaskById(taskId, "user-1", default)).DueDate);
    }

    private async Task AssertPlanPersists(Guid taskId, DateOnly? weekStart, DateOnly? date)
    {
        await _service.UpdateTasks(new UpdateTaskRequest
        {
            PlanSet = true,
            PlannedWeekStart = weekStart,
            PlannedDate = date
        }, taskId, "user-1", default);
        _database.Context.ChangeTracker.Clear();

        var stored = await _service.GetTaskById(taskId, "user-1", default);
        Assert.Equal(weekStart, stored.PlannedWeekStart);
        Assert.Equal(date, stored.PlannedDate);
    }

    private async Task<List<string>> TitlesInAllTasks()
    {
        _database.Context.ChangeTracker.Clear();
        return (await _service.GetTasks(new GetTasksQuery(), "user-1", default))
            .Select(x => x.Title)
            .ToList();
    }

    private async Task<List<string>> TitlesInWeek(DateOnly weekStart)
    {
        _database.Context.ChangeTracker.Clear();
        return (await _service.GetTasks(new GetTasksQuery(), "user-1", default))
            .Where(x => x.PlannedWeekStart == weekStart)
            .OrderBy(x => x.WeekLexoRank, StringComparer.Ordinal)
            .Select(x => x.Title)
            .ToList();
    }

    /// <summary>Leaves nothing tracked, so the service has to load plans itself.</summary>
    private async Task<TodoItem> SeedPlannedTask(
        string title, string rank, DateOnly weekStart, string weekRank)
    {
        var task = await SeedTask("user-1", title, rank);
        _database.Context.TaskPlans.Add(
            new TaskPlan { TaskId = task.Id, WeekStart = weekStart, LexoRank = weekRank });
        await _database.Context.SaveChangesAsync();
        _database.Context.ChangeTracker.Clear();
        return task;
    }

    [Fact]
    public async Task CreateTask_WithNoList_WorksWhenListsExist()
    {
        // Regression: any list in the database, even another user's, used to make
        // creating a task outside a list fail.
        await SeedList("user-1", "Mine");
        await SeedList("other", "Theirs");

        var result = await _service.CreateTask(new CreateTaskRequest { Title = "Loose", LexoRank = "n" }, "user-1", default);

        Assert.Null(result.TodoListId);
        Assert.Null((await _database.Context.TodoItems.SingleAsync()).TodoListId);
    }

    [Fact]
    public async Task CreateTask_InAList_IsListedOnlyInThatList()
    {
        var groceries = await SeedList("user-1", "Groceries");
        var work = await SeedList("user-1", "Work");

        await _service.CreateTask(new CreateTaskRequest { Title = "Milk", LexoRank = "n", TodoListId = groceries.Id }, "user-1", default);
        await _service.CreateTask(new CreateTaskRequest { Title = "Report", LexoRank = "o", TodoListId = work.Id }, "user-1", default);

        var inGroceries = await _service.GetTasks(new GetTasksQuery { TodoListId = groceries.Id }, "user-1", default);

        Assert.Equal(["Milk"], inGroceries.Select(x => x.Title));
        Assert.Equal(groceries.Id, inGroceries.Single().TodoListId);
    }

    [Fact]
    public async Task CreateTask_InAnotherUsersList_IsRejected()
    {
        var theirs = await SeedList("other", "Theirs");

        await Assert.ThrowsAsync<NotFoundException>(() => _service.CreateTask(
            new CreateTaskRequest { Title = "Sneaky", LexoRank = "n", TodoListId = theirs.Id }, "user-1", default));
        Assert.False(await _database.Context.TodoItems.AnyAsync());
    }

    [Fact]
    public async Task UpdateTask_MovesTaskIntoAnotherListAndOutOfAllLists()
    {
        var groceries = await SeedList("user-1", "Groceries");
        var work = await SeedList("user-1", "Work");
        var task = await SeedTask("user-1", "Task", "n", listId: groceries.Id);

        var moved = await _service.UpdateTasks(
            new UpdateTaskRequest { TodoListIdSet = true, TodoListId = work.Id }, task.Id, "user-1", default);
        Assert.Equal(work.Id, moved!.TodoListId);

        var removed = await _service.UpdateTasks(
            new UpdateTaskRequest { TodoListIdSet = true, TodoListId = null }, task.Id, "user-1", default);
        Assert.Null(removed!.TodoListId);
        Assert.Null((await _database.Context.TodoItems.FindAsync(task.Id))!.TodoListId);
    }

    [Fact]
    public async Task UpdateTask_WithoutTodoListIdSet_KeepsItsList()
    {
        var groceries = await SeedList("user-1", "Groceries");
        var task = await SeedTask("user-1", "Task", "n", listId: groceries.Id);

        var result = await _service.UpdateTasks(new UpdateTaskRequest { Title = "Renamed" }, task.Id, "user-1", default);

        Assert.Equal(groceries.Id, result!.TodoListId);
    }

    [Fact]
    public async Task UpdateTask_IntoAnotherUsersList_IsRejectedAndKeepsItsList()
    {
        var mine = await SeedList("user-1", "Mine");
        var theirs = await SeedList("other", "Theirs");
        var task = await SeedTask("user-1", "Task", "n", listId: mine.Id);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.UpdateTasks(
            new UpdateTaskRequest { TodoListIdSet = true, TodoListId = theirs.Id }, task.Id, "user-1", default));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal(mine.Id, (await _database.Context.TodoItems.SingleAsync()).TodoListId);
    }

    [Fact]
    public async Task UpdatePosition_BetweenTasksInOtherLists_IsAllowed()
    {
        // Regression: All Tasks shows tasks from every list together, so a task
        // can be dropped between tasks of other lists.
        var groceries = await SeedList("user-1", "Groceries");
        var work = await SeedList("user-1", "Work");
        var before = await SeedTask("user-1", "Before", "a", listId: groceries.Id);
        var moving = await SeedTask("user-1", "Moving", "z");
        var after = await SeedTask("user-1", "After", "m", listId: work.Id);

        await _service.UpdateTasksPosition(new UpdateTaskPositionRequest
        {
            BeforeTaskId = before.Id,
            AfterTaskId = after.Id
        }, moving.Id, "user-1", default);

        var titles = (await _service.GetTasks(new GetTasksQuery(), "user-1", default)).Select(x => x.Title);
        Assert.Equal(["Before", "Moving", "After"], titles);
    }

    private async Task<TodoList> SeedList(string userId, string name)
    {
        await EnsureUserExists(userId);
        var list = new TodoList { Id = Guid.NewGuid(), Name = name, UserId = userId };
        _database.Context.TodoLists.Add(list);
        await _database.Context.SaveChangesAsync();
        return list;
    }

    private async Task<TodoItem> SeedTask(
        string userId,
        string title,
        string rank,
        bool completed = false,
        Guid? listId = null)
    {
        await EnsureUserExists(userId);
        var task = new TodoItem
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = title,
            LexoRank = rank,
            Completed = completed,
            TodoListId = listId,
            CreatedAt = DateTimeOffset.UtcNow
        };
        _database.Context.TodoItems.Add(task);
        await _database.Context.SaveChangesAsync();
        return task;
    }

    private async Task EnsureUserExists(string userId)
    {
        if (await _database.Context.Users.AnyAsync(x => x.Id == userId))
            return;

        _database.Context.Users.Add(new ApplicationUser
        {
            Id = userId,
            UserName = $"{userId}@example.com",
            NormalizedUserName = $"{userId}@example.com".ToUpperInvariant(),
            Email = $"{userId}@example.com",
            NormalizedEmail = $"{userId}@example.com".ToUpperInvariant(),
            DisplayName = userId
        });
        await _database.Context.SaveChangesAsync();
    }
}
