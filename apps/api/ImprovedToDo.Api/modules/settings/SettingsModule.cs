using System.Security.Claims;
using Api.Dtos.Settings;

public class SettingsModule : IModule
{
    public IServiceCollection RegisterModule(IServiceCollection services)
    {
        services.AddScoped<ISettingsService, SettingsService>();
        return services;
    }

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/settings")
            .WithTags("Settings")
            .RequireAuthorization("ApiPolicy");

        group.MapGet("/", GetSettings);
        group.MapPatch("/", UpdateSettings);

        return endpoints;
    }

    private static async Task<IResult> GetSettings(
        ISettingsService settingsService,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await settingsService.GetSettings(userId, ct));
    }

    private static async Task<IResult> UpdateSettings(
        ISettingsService settingsService,
        UpdateSettingsRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await settingsService.UpdateSettings(request, userId, ct));
    }
}
