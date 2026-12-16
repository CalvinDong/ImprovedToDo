namespace Api.Dtos.Lists;

public sealed class ListResponse
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public int Order { get; set; }

    public static ListResponse FromEntity(TodoList list)
    {
        return new ListResponse
        {
            Id = list.Id,
            Name = list.Name,
            Order = list.Order
        };
    }
}
