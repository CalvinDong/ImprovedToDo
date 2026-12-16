using Api.Dtos.Lists;

public interface IListService
{
    /// <summary>The user's folders and lists, each in order.</summary>
    Task<ListsResponse> GetLists(string userId, CancellationToken ct);
    /// <summary>Adds a list last in the given folder, or at the top level outside any folder.</summary>
    Task<ListResponse> CreateList(CreateListRequest request, string userId, CancellationToken ct);
    Task<ListResponse> UpdateList(UpdateListRequest request, Guid id, string userId, CancellationToken ct);
    /// <summary>Moves a list within or between folders and the top level. Returns every folder and list, since a folder left empty may be removed.</summary>
    Task<ListsResponse> UpdateListPosition(UpdateListPositionRequest request, Guid id, string userId, CancellationToken ct);
    /// <summary>Deletes the list along with every task in it.</summary>
    Task DeleteList(Guid id, string userId, CancellationToken ct);
}
