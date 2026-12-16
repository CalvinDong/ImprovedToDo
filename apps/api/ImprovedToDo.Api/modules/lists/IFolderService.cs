using Api.Dtos.Lists;

// Each returns every folder and list, which a change to a folder may all affect.
public interface IFolderService
{
    Task<ListsResponse> CreateFolder(CreateFolderRequest request, string userId, CancellationToken ct);
    Task<ListsResponse> UpdateFolder(UpdateFolderRequest request, Guid id, string userId, CancellationToken ct);
    Task<ListsResponse> UpdateFolderPosition(UpdateFolderPositionRequest request, Guid id, string userId, CancellationToken ct);
    /// <summary>Moves the folder's lists out to its place, or deletes them and their tasks, as the user has chosen.</summary>
    Task<ListsResponse> DeleteFolder(Guid id, string userId, CancellationToken ct);
}
