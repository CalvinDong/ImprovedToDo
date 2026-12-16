// A group of the user's lists in the navigation panel. Folders hold lists only,
// never other folders.
public class ListFolder
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";

    // Its place among the other folders and the lists outside folders.
    public string LexoRank { get; set; } = "";

    public List<TodoList> Lists { get; set; } = new();

    public string UserId { get; set; } = "";
    public ApplicationUser User { get; set; } = null!;
}
