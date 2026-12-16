using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace ImprovedToDo.Api.Tests;

public sealed class ListServiceTests : IAsyncLifetime
{
    private readonly TestDatabase _database = new();
    private ListService _service = null!;
    private FolderService _folders = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _service = new ListService(_database.Context);
        _folders = new FolderService(_database.Context);
        await EnsureUserExists("user-1");
        await EnsureUserExists("intruder");
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    [Fact]
    public async Task CreateList_PersistsItForTheUserWithItsNameTrimmed()
    {
        var result = await _service.CreateList(new CreateListRequest { Name = "  Groceries " }, "user-1", default);

        var stored = await _database.Context.TodoLists.SingleAsync();
        Assert.Equal(result.Id, stored.Id);
        Assert.Equal("Groceries", stored.Name);
        Assert.Equal("Groceries", result.Name);
        Assert.Equal("user-1", stored.UserId);
    }

    [Fact]
    public async Task CreatedLists_AreListedInTheOrderTheyWereMade()
    {
        await _service.CreateList(new CreateListRequest { Name = "Work" }, "user-1", default);
        await _service.CreateList(new CreateListRequest { Name = "Groceries" }, "user-1", default);
        await _service.CreateList(new CreateListRequest { Name = "Home" }, "user-1", default);

        var lists = await _service.GetLists("user-1", default);

        Assert.Equal(["Work", "Groceries", "Home"], lists.Lists.Select(x => x.Name));
    }

    [Fact]
    public async Task NewList_GoesAfterTheLastFolderOrListAtTheTopLevel_AndOutsideFolders()
    {
        var a = await _service.CreateList(new CreateListRequest { Name = "A" }, "user-1", default);
        var b = await _service.CreateList(new CreateListRequest { Name = "B" }, "user-1", default);
        await _folders.CreateFolder(new CreateFolderRequest { Name = "Folder", TargetListId = a.Id, ListId = b.Id }, "user-1", default);

        var c = await _service.CreateList(new CreateListRequest { Name = "C" }, "user-1", default);

        Assert.Null(c.FolderId);
        Assert.Equal(["Folder", "C"], TopLevel(await _service.GetLists("user-1", default)));
    }

    [Fact]
    public async Task NewList_IsPlacedAmongOnlyTheUsersOwnItems()
    {
        // Another user's later ranks don't push this user's lists apart.
        await _service.CreateList(new CreateListRequest { Name = "Theirs 1" }, "intruder", default);
        await _service.CreateList(new CreateListRequest { Name = "Theirs 2" }, "intruder", default);

        var mine = await _service.CreateList(new CreateListRequest { Name = "Mine" }, "user-1", default);
        var theirs = await _service.GetLists("intruder", default);

        Assert.Equal(theirs.Lists[0].LexoRank, mine.LexoRank);
    }

    [Fact]
    public async Task GetLists_ReturnsOnlyTheUsersOwnLists()
    {
        await _service.CreateList(new CreateListRequest { Name = "Mine" }, "user-1", default);
        await _service.CreateList(new CreateListRequest { Name = "Theirs" }, "intruder", default);

        var lists = await _service.GetLists("user-1", default);

        Assert.Equal(["Mine"], lists.Lists.Select(x => x.Name));
    }

    [Fact]
    public async Task UpdateList_RenamesItAndKeepsItsPlace()
    {
        await _service.CreateList(new CreateListRequest { Name = "First" }, "user-1", default);
        var list = await _service.CreateList(new CreateListRequest { Name = "Old name" }, "user-1", default);

        var result = await _service.UpdateList(new UpdateListRequest { Name = " New name " }, list.Id, "user-1", default);

        Assert.Equal("New name", result.Name);
        Assert.Equal(["First", "New name"], (await _service.GetLists("user-1", default)).Lists.Select(x => x.Name));
    }

    [Fact]
    public async Task UpdateList_LeavingTheNameOut_KeepsIt()
    {
        var list = await _service.CreateList(new CreateListRequest { Name = "Keep me" }, "user-1", default);

        var result = await _service.UpdateList(new UpdateListRequest(), list.Id, "user-1", default);

        Assert.Equal("Keep me", result.Name);
    }

    [Fact]
    public async Task DeleteList_RemovesItAndOnlyItsTasks()
    {
        var list = await _service.CreateList(new CreateListRequest { Name = "Doomed" }, "user-1", default);
        var other = await _service.CreateList(new CreateListRequest { Name = "Kept" }, "user-1", default);
        var inList = await SeedTask("user-1", "In list", list.Id);
        var inOther = await SeedTask("user-1", "In other list", other.Id);
        var inNoList = await SeedTask("user-1", "In no list", null);

        await _service.DeleteList(list.Id, "user-1", default);

        _database.Context.ChangeTracker.Clear();
        Assert.Equal(["Kept"], await _database.Context.TodoLists.Select(x => x.Name).ToListAsync());
        var remaining = await _database.Context.TodoItems.Select(x => x.Id).ToListAsync();
        Assert.DoesNotContain(inList.Id, remaining);
        Assert.Contains(inOther.Id, remaining);
        Assert.Contains(inNoList.Id, remaining);
    }

    [Fact]
    public async Task MissingList_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(
            () => _service.UpdateList(new UpdateListRequest { Name = "x" }, Guid.NewGuid(), "user-1", default));
        await Assert.ThrowsAsync<NotFoundException>(
            () => _service.DeleteList(Guid.NewGuid(), "user-1", default));
    }

    [Theory]
    [InlineData("rename")]
    [InlineData("delete")]
    public async Task ChangingAnotherUsersList_IsNotFoundAndLeavesItAndItsTasksAlone(string operation)
    {
        var list = await _service.CreateList(new CreateListRequest { Name = "Private" }, "user-1", default);
        var task = await SeedTask("user-1", "Private task", list.Id);

        Task action = operation == "rename"
            ? _service.UpdateList(new UpdateListRequest { Name = "Hacked" }, list.Id, "intruder", default)
            : _service.DeleteList(list.Id, "intruder", default);

        await Assert.ThrowsAsync<NotFoundException>(() => action);
        _database.Context.ChangeTracker.Clear();
        Assert.Equal("Private", (await _database.Context.TodoLists.SingleAsync()).Name);
        Assert.True(await _database.Context.TodoItems.AnyAsync(x => x.Id == task.Id));
    }

    // The names at the top level, folders and lists outside them, in order.
    private static List<string> TopLevel(ListsResponse tree) =>
        tree.Folders.Select(x => (x.LexoRank, x.Name))
            .Concat(tree.Lists.Where(x => x.FolderId is null).Select(x => (x.LexoRank, x.Name)))
            .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
            .Select(x => x.Name)
            .ToList();

    private async Task<TodoItem> SeedTask(string userId, string title, Guid? listId)
    {
        var task = new TodoItem
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = title,
            LexoRank = "n",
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
