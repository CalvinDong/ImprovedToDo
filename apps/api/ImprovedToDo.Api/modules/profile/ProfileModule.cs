using System.Security.Claims;
using Api.Dtos.Profile;
using FluentValidation;

public class ProfileModule : IModule
{
    public IServiceCollection RegisterModule(IServiceCollection services)
    {
        services.AddScoped<IProfileService, ProfileService>();
        services.AddScoped<IValidator<UpdateProfileRequest>, UpdateProfileValidator>();
        return services;
    }

    public IEndpointRouteBuilder MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/profile")
            .WithTags("Profile")
            .RequireAuthorization("ApiPolicy");

        group.MapGet("/", GetProfile);
        group.MapPatch("/", UpdateProfile);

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

    private static async Task<IResult> UpdateProfile(
        IProfileService profileService,
        IValidator<UpdateProfileRequest> validator,
        UpdateProfileRequest request,
        ClaimsPrincipal user,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);

        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null) return Results.Unauthorized();

        return Results.Ok(await profileService.UpdateProfile(request, userId, ct));
    }
}
