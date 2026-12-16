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
        services.AddScoped<IFolderService, FolderService>();
        services.AddScoped<IValidator<CreateFolderRequest>, CreateFolderValidator>();
        services.AddScoped<IValidator<UpdateFolderRequest>, UpdateFolderValidator>();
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
        // Returns every folder and list, since a folder left empty may be removed.
        group.MapPatch("/{id:guid}/position", UpdateListPosition);
        // Deletes the list's tasks along with it.
        group.MapDelete("/{id:guid}", DeleteList);

        var folders = endpoints.MapGroup("/folders")
            .WithTags("Folders")
            .RequireAuthorization("ApiPolicy");

        // Each of these returns every folder and list, which they may all change.
        folders.MapPost("/", CreateFolder);
        folders.MapPatch("/{id:guid}", UpdateFolder);
        folders.MapPatch("/{id:guid}/position", UpdateFolderPosition);
        // Moves the folder's lists out, or deletes them too, as the user has chosen.
        folders.MapDelete("/{id:guid}", DeleteFolder);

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

    private static async Task<IResult> UpdateListPosition(
        IListService listService,
        Guid id,
        UpdateListPositionRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await listService.UpdateListPosition(request, id, userId, ct));
    }

    private static async Task<IResult> CreateFolder(
        IFolderService folderService,
        IValidator<CreateFolderRequest> validator,
        CreateFolderRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);

        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await folderService.CreateFolder(request, userId, ct));
    }

    private static async Task<IResult> UpdateFolder(
        IFolderService folderService,
        IValidator<UpdateFolderRequest> validator,
        Guid id,
        UpdateFolderRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);

        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await folderService.UpdateFolder(request, id, userId, ct));
    }

    private static async Task<IResult> UpdateFolderPosition(
        IFolderService folderService,
        Guid id,
        UpdateFolderPositionRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await folderService.UpdateFolderPosition(request, id, userId, ct));
    }

    private static async Task<IResult> DeleteFolder(
        IFolderService folderService,
        Guid id,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await folderService.DeleteFolder(id, userId, ct));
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
