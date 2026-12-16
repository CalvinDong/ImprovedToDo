using Api.Dtos.Profile;

public interface IProfileService
{
    Task<ProfileResponse> GetProfile(string userId, CancellationToken ct);
    Task<ProfileResponse> UpdateProfile(UpdateProfileRequest request, string userId, CancellationToken ct);
}
