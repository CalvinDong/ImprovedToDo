using System.Security.Claims;
using Api.Dtos.Lists;
using FluentValidation;

public class ListsModule : IModule
{
    public IServiceCollection RegisterModule(IServiceCollection services)
    {
        services.AddScoped<IListService, ListService>();
        services.AddScoped<IValidator<CreateListRequest>, CreateListValidator>();
        services.AddScoped<IValidator<UpdateListRequest>, UpdateListValidator>();
        return services;
    }

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/lists")
            .WithTags("Lists")
            .RequireAuthorization("ApiPolicy");

        group.MapGet("/", GetLists);
        group.MapPost("/", CreateList);
        group.MapPatch("/{id:guid}", UpdateList);
        // Deletes the list's tasks along with it.
        group.MapDelete("/{id:guid}", DeleteList);

        return endpoints;
    }

    private static async Task<IResult> GetLists(
        IListService listService,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await listService.GetLists(userId, ct));
    }

    private static async Task<IResult> CreateList(
        IListService listService,
        IValidator<CreateListRequest> validator,
        CreateListRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);

        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        var result = await listService.CreateList(request, userId, ct);

        return Results.Created($"/lists/{result.Id}", result);
    }

    private static async Task<IResult> UpdateList(
        IListService listService,
        IValidator<UpdateListRequest> validator,
        Guid id,
        UpdateListRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);

        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await listService.UpdateList(request, id, userId, ct));
    }

    private static async Task<IResult> DeleteList(
        IListService listService,
        Guid id,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        await listService.DeleteList(id, userId, ct);

        return Results.NoContent();
    }
}
