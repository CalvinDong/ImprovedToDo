using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

// A user's own lists of tasks, which can be grouped into folders. A task belongs
// to at most one list; one in no list only appears in All Tasks and The Week.
public class ListService : IListService
{
    private readonly AppDbContext _context;

    public ListService(AppDbContext context)
    {
        _context = context;
    }

    public Task<ListsResponse> GetLists(string userId, CancellationToken ct) =>
        ListTree.Load(_context, userId, ct);

    public async Task<ListResponse> CreateList(CreateListRequest request, string userId, CancellationToken ct)
    {
        if (request.FolderId is not null &&
            !await _context.ListFolders.AnyAsync(x => x.Id == request.FolderId && x.UserId == userId, ct))
            throw new NotFoundException("Folder not found.");

        var list = new TodoList
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            LexoRank = await ListTree.RankAtEndOf(_context, request.FolderId, userId, ct),
            FolderId = request.FolderId,
            UserId = userId
        };

        _context.TodoLists.Add(list);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw new ConflictException("Unable to create the list due to a database conflict.");
        }

        return ListResponse.FromEntity(list);
    }

    public async Task<ListResponse> UpdateList(
        UpdateListRequest request, Guid id, string userId, CancellationToken ct)
    {
        var list = await FindList(id, userId, ct);

        if (request.Name is not null)
            list.Name = request.Name.Trim();

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The list was modified by another request.");
        }

        return ListResponse.FromEntity(list);
    }

    public async Task<ListsResponse> UpdateListPosition(
        UpdateListPositionRequest request, Guid id, string userId, CancellationToken ct)
    {
        var list = await FindList(id, userId, ct);

        if (request.FolderId is not null &&
            !await _context.ListFolders.AnyAsync(x => x.Id == request.FolderId && x.UserId == userId, ct))
            throw new NotFoundException("Folder not found.");

        var ranks = await ListTree.RanksIn(_context, request.FolderId, userId, ct);
        var rank = ListTree.RankBetween(ranks, id, request.BeforeId, request.AfterId);

        var previousFolderId = list.FolderId;
        list.FolderId = request.FolderId;
        list.LexoRank = rank;

        if (previousFolderId is not null && previousFolderId != request.FolderId)
            await ListTree.RemoveFolderIfEmpty(_context, previousFolderId.Value, id, userId, ct);

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The list was modified by another request.");
        }

        return await ListTree.Load(_context, userId, ct);
    }

    public async Task DeleteList(Guid id, string userId, CancellationToken ct)
    {
        var list = await FindList(id, userId, ct);

        if (list.FolderId is not null)
            await ListTree.RemoveFolderIfEmpty(_context, list.FolderId.Value, id, userId, ct);

        // Loaded so the tasks go with the list even where the database itself
        // doesn't cascade the delete.
        await _context.TodoItems
            .Where(x => x.TodoListId == id && x.UserId == userId)
            .LoadAsync(ct);

        _context.TodoLists.Remove(list);

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The list was modified by another request.");
        }
    }

    private async Task<TodoList> FindList(Guid id, string userId, CancellationToken ct)
    {
        var list = await _context.TodoLists
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        return list ?? throw new NotFoundException("List not found.");
    }
}
