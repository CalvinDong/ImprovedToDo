using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

// The order of a user's folders and lists. Folders and the lists outside them
// share one order, the top level; the lists in a folder have one of their own.
// Ranks are compared ordinally, in code, because the database's collation may
// not put capitals before lowercase letters.
public static class ListTree
{
    public static async Task<ListsResponse> Load(AppDbContext context, string userId, CancellationToken ct)
    {
        var folders = await context.ListFolders
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .ToListAsync(ct);

        var lists = await context.TodoLists
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .ToListAsync(ct);

        return new ListsResponse
        {
            Folders = folders
                .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
                .Select(FolderResponse.FromEntity)
                .ToList(),
            Lists = lists
                .OrderBy(x => x.LexoRank, StringComparer.Ordinal)
                .Select(ListResponse.FromEntity)
                .ToList()
        };
    }

    /// <summary>The ranks of the items in a folder, or at the top level when folderId is null.</summary>
    public static async Task<Dictionary<Guid, string>> RanksIn(
        AppDbContext context, Guid? folderId, string userId, CancellationToken ct)
    {
        var ranks = await context.TodoLists
            .Where(x => x.UserId == userId && x.FolderId == folderId)
            .Select(x => new { x.Id, x.LexoRank })
            .ToDictionaryAsync(x => x.Id, x => x.LexoRank, ct);

        if (folderId is null)
        {
            var folderRanks = await context.ListFolders
                .Where(x => x.UserId == userId)
                .Select(x => new { x.Id, x.LexoRank })
                .ToListAsync(ct);

            foreach (var folder in folderRanks)
                ranks[folder.Id] = folder.LexoRank;
        }

        return ranks;
    }

    /// <summary>The rank for an item placed last in a folder, or at the top level when folderId is null.</summary>
    public static async Task<string> RankAtEndOf(
        AppDbContext context, Guid? folderId, string userId, CancellationToken ct)
    {
        var ranks = await RanksIn(context, folderId, userId, ct);
        return LexoRankCalculator.Between(ranks.Values.Max(StringComparer.Ordinal), null);
    }

    /// <summary>
    /// The rank for an item placed between two others in the same place.
    /// </summary>
    /// <param name="ranks">The ranks of the items there, from RanksIn</param>
    /// <param name="movingId">The item being placed, which can't be its own neighbour</param>
    public static string RankBetween(
        IReadOnlyDictionary<Guid, string> ranks, Guid movingId, Guid? beforeId, Guid? afterId)
    {
        if (beforeId == movingId || afterId == movingId)
            throw new ValidationException("An item cannot be positioned relative to itself.");

        if (beforeId is not null && beforeId == afterId)
            throw new ValidationException("Before and after items must be different items.");

        var beforeRank = NeighbourRank(ranks, beforeId, "Before");
        var afterRank = NeighbourRank(ranks, afterId, "After");

        if (beforeRank is not null && afterRank is not null &&
            string.CompareOrdinal(beforeRank, afterRank) >= 0)
            throw new ValidationException("The before item must be ordered before the after item.");

        return LexoRankCalculator.Between(beforeRank, afterRank);
    }

    /// <summary>
    /// Removes a folder that has no lists left, when the user wants that. Call it
    /// after the last list has been taken out, before saving.
    /// </summary>
    /// <param name="leavingListId">A list that is being moved out or deleted</param>
    public static async Task RemoveFolderIfEmpty(
        AppDbContext context, Guid folderId, Guid leavingListId, string userId, CancellationToken ct)
    {
        var hasOtherLists = await context.TodoLists
            .AnyAsync(x => x.FolderId == folderId && x.Id != leavingListId, ct);
        if (hasOtherLists) return;

        var removeEmptyFolders = await context.UserSettings
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .Select(x => (bool?)x.RemoveEmptyFolders)
            .FirstOrDefaultAsync(ct) ?? new UserSettings().RemoveEmptyFolders;
        if (!removeEmptyFolders) return;

        var folder = await context.ListFolders.FirstOrDefaultAsync(x => x.Id == folderId, ct);
        if (folder is not null)
            context.ListFolders.Remove(folder);
    }

    private static string? NeighbourRank(IReadOnlyDictionary<Guid, string> ranks, Guid? id, string name)
    {
        if (id is null) return null;

        // Unknown, another user's, or somewhere else: either way, not a neighbour here.
        return ranks.TryGetValue(id.Value, out var rank)
            ? rank
            : throw new NotFoundException($"{name} item not found there.");
    }
}
