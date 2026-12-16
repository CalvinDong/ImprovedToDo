using System.Security.Claims;

public class ProfileModule : IModule
{
    public IServiceCollection RegisterModule(IServiceCollection services)
    {
        services.AddScoped<IProfileService, ProfileService>();
        return services;
    }

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/profile")
            .WithTags("Profile")
            .RequireAuthorization("ApiPolicy");

        group.MapGet("/", GetProfile);

        return endpoints;
    }

    private static async Task<IResult> GetProfile(
        IProfileService profileService,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await profileService.GetProfile(userId, ct));
    }
}
