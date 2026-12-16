namespace Api.Dtos.Lists;

public sealed class ListResponse
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    // Its place within its folder, or among the top-level items when in none.
    public string LexoRank { get; set; } = "";
    public Guid? FolderId { get; set; }

    public static ListResponse FromEntity(TodoList list)
    {
        return new ListResponse
        {
            Id = list.Id,
            Name = list.Name,
            LexoRank = list.LexoRank,
            FolderId = list.FolderId
        };
    }
}

public sealed class FolderResponse
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    // Its place among the folders and the lists outside them.
    public string LexoRank { get; set; } = "";

    public static FolderResponse FromEntity(ListFolder folder)
    {
        return new FolderResponse
        {
            Id = folder.Id,
            Name = folder.Name,
            LexoRank = folder.LexoRank
        };
    }
}

/// <summary>Everything in the navigation panel's lists section, each part in order.</summary>
public sealed class ListsResponse
{
    public List<FolderResponse> Folders { get; set; } = new();
    public List<ListResponse> Lists { get; set; } = new();
}
