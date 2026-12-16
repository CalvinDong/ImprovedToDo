using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace ImprovedToDo.Api.Tests;

// Folders group lists in the navigation panel. Dropping one list on another makes
// a folder in the target's place; lists move into, out of and within folders; a
// folder left empty goes away unless the user has turned that off; and deleting a
// folder moves its lists out, or deletes them too if the user has chosen that.
public sealed class ListFolderTests : IAsyncLifetime
{
    private readonly TestDatabase _database = new();
    private ListService _lists = null!;
    private FolderService _folders = null!;
    private SettingsService _settings = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _lists = new ListService(_database.Context);
        _folders = new FolderService(_database.Context);
        _settings = new SettingsService(_database.Context);
        foreach (var id in new[] { "user-1", "intruder" })
            _database.Context.Users.Add(new ApplicationUser { Id = id, UserName = id });
        await _database.Context.SaveChangesAsync();
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    [Fact]
    public async Task DroppingAListOnAnother_MakesAFolderInTheTargetsPlace_WithTheTargetFirst()
    {
        var (a, _, c, _) = await SeedLists("A", "B", "C", "D");

        var result = await Group(target: c, list: a, name: "  Errands ");

        Assert.Equal("B, Errands[C, A], D", Describe(result));
        Assert.Equal("B, Errands[C, A], D", await Tree());
    }

    [Fact]
    public async Task GroupingAListFromAnotherFolder_RemovesThatFolderOnceEmpty()
    {
        var (a, b, c, _) = await SeedLists("A", "B", "C", "D");
        var first = await Group(target: a, list: b, name: "First");
        await MoveList(b, folder: null, before: FolderId(first, "First"), after: c);

        await Group(target: c, list: a, name: "Second");

        Assert.Equal("B, Second[C, A], D", await Tree());
    }

    [Fact]
    public async Task GroupingAListFromAnotherFolder_KeepsThatFolderWhenTheUserKeepsEmptyFolders()
    {
        await _settings.UpdateSettings(new() { RemoveEmptyFolders = false }, "user-1", default);
        var (a, b, c, d) = await SeedLists("A", "B", "C", "D");
        await Group(target: a, list: b, name: "First");
        await MoveList(b, folder: null, before: d, after: null);

        await Group(target: c, list: a, name: "Second");

        Assert.Equal("First[], Second[C, A], D, B", await Tree());
    }

    [Fact]
    public async Task AListInsideAFolder_CannotBeTheTargetOfANewFolder()
    {
        var (a, b, c) = await SeedLists("A", "B", "C");
        await Group(target: a, list: b, name: "Folder");

        await Assert.ThrowsAsync<ValidationException>(() => Group(target: a, list: c, name: "Nested"));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("Folder[A, B], C", await Tree());
    }

    [Fact]
    public async Task GroupingAnotherUsersList_IsNotFoundAndChangesNothing()
    {
        var (a, _) = await SeedLists("A", "B");
        var theirs = await _lists.CreateList(new() { Name = "Theirs" }, "intruder", default);

        await Assert.ThrowsAsync<NotFoundException>(() => _folders.CreateFolder(
            new() { Name = "Folder", TargetListId = a, ListId = theirs.Id }, "user-1", default));
        await Assert.ThrowsAsync<NotFoundException>(() => _folders.CreateFolder(
            new() { Name = "Folder", TargetListId = theirs.Id, ListId = a }, "user-1", default));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("A, B", await Tree());
        Assert.Equal("Theirs", await Tree("intruder"));
    }

    [Fact]
    public async Task ListsMoveIntoAFolder_WithinIt_AndBetweenTopLevelItems()
    {
        var (a, b, c, d) = await SeedLists("A", "B", "C", "D");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");

        // Into the folder, last.
        await MoveList(d, folder, before: b, after: null);
        Assert.Equal("F[A, B, D], C", await Tree());

        // Within it, first.
        await MoveList(b, folder, before: null, after: a);
        Assert.Equal("F[B, A, D], C", await Tree());

        // Out of it, before the folder.
        await MoveList(a, folder: null, before: null, after: folder);
        Assert.Equal("A, F[B, D], C", await Tree());

        // Between the folder and a list at the top level.
        await MoveList(c, folder: null, before: a, after: folder);
        Assert.Equal("A, C, F[B, D]", await Tree());
    }

    [Fact]
    public async Task MovingTheLastListOutOfAFolder_RemovesTheFolder()
    {
        var (a, b, c) = await SeedLists("A", "B", "C");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");
        await MoveList(a, folder: null, before: null, after: folder);

        var result = await MoveList(b, folder: null, before: a, after: c);

        Assert.Empty(result.Folders);
        Assert.Equal("A, B, C", await Tree());
    }

    [Fact]
    public async Task MovingTheLastListOutOfAFolder_KeepsItWhenTheUserKeepsEmptyFolders()
    {
        await _settings.UpdateSettings(new() { RemoveEmptyFolders = false }, "user-1", default);
        var (a, b) = await SeedLists("A", "B");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");

        await MoveList(a, folder: null, before: folder, after: null);
        await MoveList(b, folder: null, before: a, after: null);

        Assert.Equal("F[], A, B", await Tree());
    }

    [Fact]
    public async Task DeletingTheLastListInAFolder_RemovesTheFolder()
    {
        var (a, b, c) = await SeedLists("A", "B", "C");
        await Group(target: a, list: b, name: "F");
        await _lists.DeleteList(a, "user-1", default);

        await _lists.DeleteList(b, "user-1", default);

        Assert.Equal("C", await Tree());
    }

    [Fact]
    public async Task MovingAList_NextToItemsThatAreNotThere_IsNotFoundAndChangesNothing()
    {
        var (a, b, c) = await SeedLists("A", "B", "C");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");

        // A is in the folder, not at the top level.
        await Assert.ThrowsAsync<NotFoundException>(() => MoveList(c, folder: null, before: a, after: null));
        // C is at the top level, not in the folder.
        await Assert.ThrowsAsync<NotFoundException>(() => MoveList(b, folder, before: c, after: null));
        // No such folder.
        await Assert.ThrowsAsync<NotFoundException>(() => MoveList(c, Guid.NewGuid(), before: null, after: null));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("F[A, B], C", await Tree());
    }

    [Fact]
    public async Task MovingAList_BetweenNeighboursInTheWrongOrder_OrNextToItself_IsRejected()
    {
        var (a, b, c) = await SeedLists("A", "B", "C");

        await Assert.ThrowsAsync<ValidationException>(() => MoveList(a, folder: null, before: c, after: b));
        await Assert.ThrowsAsync<ValidationException>(() => MoveList(a, folder: null, before: a, after: null));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("A, B, C", await Tree());
    }

    [Fact]
    public async Task MovingAListIntoAnotherUsersFolder_IsNotFound()
    {
        var (a, _) = await SeedLists("A", "B");
        var t1 = await _lists.CreateList(new() { Name = "T1" }, "intruder", default);
        var t2 = await _lists.CreateList(new() { Name = "T2" }, "intruder", default);
        var theirs = await _folders.CreateFolder(new() { Name = "Theirs", TargetListId = t1.Id, ListId = t2.Id }, "intruder", default);

        await Assert.ThrowsAsync<NotFoundException>(
            () => MoveList(a, theirs.Folders[0].Id, before: null, after: null));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("Theirs[T1, T2]", await Tree("intruder"));
        Assert.Equal("A, B", await Tree());
    }

    [Fact]
    public async Task FoldersMoveBetweenTopLevelItems()
    {
        var (a, b, c, d) = await SeedLists("A", "B", "C", "D");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");

        var result = await _folders.UpdateFolderPosition(new() { BeforeId = c, AfterId = d }, folder, "user-1", default);

        Assert.Equal("C, F[A, B], D", Describe(result));
        Assert.Equal("C, F[A, B], D", await Tree());
    }

    [Fact]
    public async Task RenamingAFolder_KeepsItsPlaceAndLists()
    {
        var (a, b, _) = await SeedLists("A", "B", "C");
        var folder = FolderId(await Group(target: a, list: b, name: "Old"), "Old");

        await _folders.UpdateFolder(new() { Name = " New " }, folder, "user-1", default);

        Assert.Equal("New[A, B], C", await Tree());
    }

    [Fact]
    public async Task DeletingAFolder_MovesItsListsIntoItsPlaceInOrder_KeepingThemAndTheirTasks()
    {
        var (a, b, c, d) = await SeedLists("A", "B", "C", "D");
        var folder = FolderId(await Group(target: b, list: d, name: "F"), "F");
        await MoveList(a, folder, before: d, after: null);
        var task = await SeedTask(a);

        var result = await _folders.DeleteFolder(folder, "user-1", default);

        Assert.Equal("B, D, A, C", Describe(result));
        Assert.Equal("B, D, A, C", await Tree());
        Assert.True(await _database.Context.TodoItems.AnyAsync(x => x.Id == task.Id && x.TodoListId == a));
    }

    [Fact]
    public async Task DeletingAFolder_DeletesItsListsAndTheirTasks_WhenTheUserHasChosenThat()
    {
        await _settings.UpdateSettings(new() { DeleteListsWithFolder = true }, "user-1", default);
        var (a, b, c) = await SeedLists("A", "B", "C");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");
        var inFolder = await SeedTask(a);
        var outside = await SeedTask(c);

        await _folders.DeleteFolder(folder, "user-1", default);

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("C", await Tree());
        var remaining = await _database.Context.TodoItems.Select(x => x.Id).ToListAsync();
        Assert.Equal([outside.Id], remaining);
        Assert.DoesNotContain(inFolder.Id, remaining);
    }

    [Theory]
    [InlineData("rename")]
    [InlineData("move")]
    [InlineData("delete")]
    public async Task ChangingAnotherUsersFolder_IsNotFoundAndLeavesItAlone(string operation)
    {
        var t1 = await _lists.CreateList(new() { Name = "T1" }, "intruder", default);
        var t2 = await _lists.CreateList(new() { Name = "T2" }, "intruder", default);
        var folder = (await _folders.CreateFolder(
            new() { Name = "Theirs", TargetListId = t1.Id, ListId = t2.Id }, "intruder", default)).Folders[0].Id;

        Task action = operation switch
        {
            "rename" => _folders.UpdateFolder(new() { Name = "Hacked" }, folder, "user-1", default),
            "move" => _folders.UpdateFolderPosition(new(), folder, "user-1", default),
            _ => _folders.DeleteFolder(folder, "user-1", default)
        };

        await Assert.ThrowsAsync<NotFoundException>(() => action);
        _database.Context.ChangeTracker.Clear();
        Assert.Equal("Theirs[T1, T2]", await Tree("intruder"));
        Assert.Equal("", await Tree());
    }

    [Fact]
    public async Task ANewListMadeInAFolder_GoesLastInIt_LeavingEverythingElseInPlace()
    {
        var (a, b, _) = await SeedLists("A", "B", "C");
        var folder = FolderId(await Group(target: a, list: b, name: "F"), "F");

        var made = await _lists.CreateList(new() { Name = " New ", FolderId = folder }, "user-1", default);

        Assert.Equal(folder, made.FolderId);
        Assert.Equal("New", made.Name);
        Assert.Equal("F[A, B, New], C", await Tree());
    }

    [Fact]
    public async Task ANewListMadeInAFolder_OfAnotherUser_OrNoneAtAll_IsNotFoundAndNotMade()
    {
        var t1 = await _lists.CreateList(new() { Name = "T1" }, "intruder", default);
        var t2 = await _lists.CreateList(new() { Name = "T2" }, "intruder", default);
        var theirs = (await _folders.CreateFolder(
            new() { Name = "Theirs", TargetListId = t1.Id, ListId = t2.Id }, "intruder", default)).Folders[0].Id;

        await Assert.ThrowsAsync<NotFoundException>(
            () => _lists.CreateList(new() { Name = "Sneaky", FolderId = theirs }, "user-1", default));
        await Assert.ThrowsAsync<NotFoundException>(
            () => _lists.CreateList(new() { Name = "Lost", FolderId = Guid.NewGuid() }, "user-1", default));

        _database.Context.ChangeTracker.Clear();
        Assert.Equal("", await Tree());
        Assert.Equal("Theirs[T1, T2]", await Tree("intruder"));
    }

    private async Task<ListsResponse> Group(Guid target, Guid list, string name) =>
        await _folders.CreateFolder(new() { Name = name, TargetListId = target, ListId = list }, "user-1", default);

    private Task<ListsResponse> MoveList(Guid list, Guid? folder, Guid? before, Guid? after) =>
        _lists.UpdateListPosition(new() { FolderId = folder, BeforeId = before, AfterId = after }, list, "user-1", default);

    private static Guid FolderId(ListsResponse tree, string name) =>
        tree.Folders.Single(x => x.Name == name).Id;

    private async Task<string> Tree(string userId = "user-1") =>
        Describe(await _lists.GetLists(userId, default));

    /// <summary>The panel as text: "A, Folder[B, C], D", each part in order.</summary>
    private static string Describe(ListsResponse tree)
    {
        var topLevel = tree.Folders
            .Select(f => (f.LexoRank, Text: $"{f.Name}[{string.Join(", ", InOrder(tree.Lists.Where(l => l.FolderId == f.Id)))}]"))
            .Concat(tree.Lists.Where(l => l.FolderId is null).Select(l => (l.LexoRank, Text: l.Name)))
            .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
            .Select(x => x.Text);
        return string.Join(", ", topLevel);
    }

    private static IEnumerable<string> InOrder(IEnumerable<ListResponse> lists) =>
        lists.OrderBy(x => x.LexoRank, StringComparer.Ordinal).Select(x => x.Name);

    private async Task<(Guid, Guid)> SeedLists(string a, string b)
    {
        var ids = await Seed(a, b);
        return (ids[0], ids[1]);
    }

    private async Task<(Guid, Guid, Guid)> SeedLists(string a, string b, string c)
    {
        var ids = await Seed(a, b, c);
        return (ids[0], ids[1], ids[2]);
    }

    private async Task<(Guid, Guid, Guid, Guid)> SeedLists(string a, string b, string c, string d)
    {
        var ids = await Seed(a, b, c, d);
        return (ids[0], ids[1], ids[2], ids[3]);
    }

    private async Task<List<Guid>> Seed(params string[] names)
    {
        var ids = new List<Guid>();
        foreach (var name in names)
            ids.Add((await _lists.CreateList(new() { Name = name }, "user-1", default)).Id);
        return ids;
    }

    private async Task<TodoItem> SeedTask(Guid listId)
    {
        var task = new TodoItem
        {
            Id = Guid.NewGuid(),
            UserId = "user-1",
            Title = "Task",
            LexoRank = "n",
            TodoListId = listId,
            CreatedAt = DateTimeOffset.UtcNow
        };
        _database.Context.TodoItems.Add(task);
        await _database.Context.SaveChangesAsync();
        return task;
    }
}
