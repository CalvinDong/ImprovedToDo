using Api.Dtos.Profile;

public interface IProfileService
{
    Task<ProfileResponse> GetProfile(string userId, CancellationToken ct);
}
