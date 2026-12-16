using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

// Folders group a user's lists in the navigation panel. They only ever come from
// grouping two lists, and hold lists only, never other folders.
public class FolderService : IFolderService
{
    private readonly AppDbContext _context;

    public FolderService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<ListsResponse> CreateFolder(CreateFolderRequest request, string userId, CancellationToken ct)
    {
        var target = await FindList(request.TargetListId, userId, ct);
        var list = await FindList(request.ListId, userId, ct);

        if (target.FolderId is not null)
            throw new ValidationException("A folder can't go inside another folder.");

        var folder = new ListFolder
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            // In the target's place, which the target leaves for the folder.
            LexoRank = target.LexoRank,
            UserId = userId
        };
        _context.ListFolders.Add(folder);

        var previousFolderId = list.FolderId;

        target.FolderId = folder.Id;
        target.LexoRank = LexoRankCalculator.InitialRank();
        list.FolderId = folder.Id;
        list.LexoRank = LexoRankCalculator.After(target.LexoRank);

        if (previousFolderId is not null)
            await ListTree.RemoveFolderIfEmpty(_context, previousFolderId.Value, list.Id, userId, ct);

        await Save(ct);
        return await ListTree.Load(_context, userId, ct);
    }

    public async Task<ListsResponse> UpdateFolder(UpdateFolderRequest request, Guid id, string userId, CancellationToken ct)
    {
        var folder = await FindFolder(id, userId, ct);

        if (request.Name is not null)
            folder.Name = request.Name.Trim();

        await Save(ct);
        return await ListTree.Load(_context, userId, ct);
    }

    public async Task<ListsResponse> UpdateFolderPosition(
        UpdateFolderPositionRequest request, Guid id, string userId, CancellationToken ct)
    {
        var folder = await FindFolder(id, userId, ct);

        var ranks = await ListTree.RanksIn(_context, null, userId, ct);
        folder.LexoRank = ListTree.RankBetween(ranks, id, request.BeforeId, request.AfterId);

        await Save(ct);
        return await ListTree.Load(_context, userId, ct);
    }

    public async Task<ListsResponse> DeleteFolder(Guid id, string userId, CancellationToken ct)
    {
        var folder = await FindFolder(id, userId, ct);
        var lists = (await _context.TodoLists
                .Where(x => x.FolderId == id && x.UserId == userId)
                .ToListAsync(ct))
            .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
            .ToList();

        if (await DeletesListsWithFolder(userId, ct))
        {
            // Loaded so the tasks go with their lists even where the database
            // itself doesn't cascade the delete.
            var listIds = lists.Select(x => x.Id).ToList();
            await _context.TodoItems
                .Where(x => x.TodoListId != null && listIds.Contains(x.TodoListId.Value))
                .LoadAsync(ct);

            _context.TodoLists.RemoveRange(lists);
        }
        else
        {
            // The lists take the folder's place, in their order within it.
            var ranks = await ListTree.RanksIn(_context, null, userId, ct);
            var nextRank = ranks
                .Where(x => x.Key != id && string.CompareOrdinal(x.Value, folder.LexoRank) > 0)
                .Select(x => x.Value)
                .Min(StringComparer.Ordinal);

            string? previousRank = null;
            foreach (var list in lists)
            {
                list.FolderId = null;
                list.LexoRank = previousRank is null
                    ? folder.LexoRank
                    : LexoRankCalculator.Between(previousRank, nextRank);
                previousRank = list.LexoRank;
            }
        }

        _context.ListFolders.Remove(folder);

        await Save(ct);
        return await ListTree.Load(_context, userId, ct);
    }

    private async Task<bool> DeletesListsWithFolder(string userId, CancellationToken ct)
    {
        var setting = await _context.UserSettings
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .Select(x => (bool?)x.DeleteListsWithFolder)
            .FirstOrDefaultAsync(ct);

        return setting ?? new UserSettings().DeleteListsWithFolder;
    }

    private async Task<ListFolder> FindFolder(Guid id, string userId, CancellationToken ct)
    {
        var folder = await _context.ListFolders
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        return folder ?? throw new NotFoundException("Folder not found.");
    }

    private async Task<TodoList> FindList(Guid id, string userId, CancellationToken ct)
    {
        var list = await _context.TodoLists
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);

        return list ?? throw new NotFoundException("List not found.");
    }

    private async Task Save(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The folder was modified by another request.");
        }
    }
}
