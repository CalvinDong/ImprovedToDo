using Api.Dtos.Lists;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

// A user's own lists of tasks. A task belongs to at most one list; one in no list
// only appears in All Tasks and The Week.
public class ListService : IListService
{
    private readonly AppDbContext _context;

    public ListService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<IEnumerable<ListResponse>> GetLists(string userId, CancellationToken ct)
    {
        var lists = await _context.TodoLists
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .ToListAsync(ct);

        // Sorted here so lists made at the same moment keep a stable order.
        return lists
            .OrderBy(x => x.Order)
            .ThenBy(x => x.Name, StringComparer.Ordinal)
            .Select(ListResponse.FromEntity)
            .ToList();
    }

    public async Task<ListResponse> CreateList(CreateListRequest request, string userId, CancellationToken ct)
    {
        var lastOrder = await _context.TodoLists
            .Where(x => x.UserId == userId)
            .Select(x => (int?)x.Order)
            .MaxAsync(ct);

        var list = new TodoList
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            Order = (lastOrder ?? -1) + 1,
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

    public async Task DeleteList(Guid id, string userId, CancellationToken ct)
    {
        var list = await FindList(id, userId, ct);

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
