using Api.Dtos.Settings;

public interface ISettingsService
{
    Task<SettingsResponse> GetSettings(string userId, CancellationToken ct);
    Task<SettingsResponse> UpdateSettings(UpdateSettingsRequest request, string userId, CancellationToken ct);
}
