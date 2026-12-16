public class TodoList
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";

    // Its place among the other lists in its folder, or when it is in none, among
    // the folders and the lists outside them.
    public string LexoRank { get; set; } = "";

    // Null when the list isn't in a folder.
    public Guid? FolderId { get; set; }
    public ListFolder? Folder { get; set; }

    public List<TodoItem> Items { get; set; } = new();

    public string UserId { get; set; } = "";
    public ApplicationUser User { get; set; } = null!;
}
