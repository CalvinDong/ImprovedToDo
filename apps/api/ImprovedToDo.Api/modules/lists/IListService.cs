using Api.Dtos.Lists;

public interface IListService
{
    Task<IEnumerable<ListResponse>> GetLists(string userId, CancellationToken ct);
    Task<ListResponse> CreateList(CreateListRequest request, string userId, CancellationToken ct);
    Task<ListResponse> UpdateList(UpdateListRequest request, Guid id, string userId, CancellationToken ct);
    /// <summary>Deletes the list along with every task in it.</summary>
    Task DeleteList(Guid id, string userId, CancellationToken ct);
}
