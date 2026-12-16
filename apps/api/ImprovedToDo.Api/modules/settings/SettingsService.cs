using Api.Dtos.Settings;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

public class SettingsService : ISettingsService
{
    private readonly AppDbContext _context;

    public SettingsService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<SettingsResponse> GetSettings(string userId, CancellationToken ct)
    {
        var settings = await _context.UserSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.UserId == userId, ct);

        return SettingsResponse.FromEntity(settings ?? new UserSettings());
    }

    public async Task<SettingsResponse> UpdateSettings(
        UpdateSettingsRequest request, string userId, CancellationToken ct)
    {
        var settings = await _context.UserSettings
            .FirstOrDefaultAsync(x => x.UserId == userId, ct);

        if (settings is null)
        {
            settings = new UserSettings { UserId = userId };
            _context.UserSettings.Add(settings);
        }

        if (request.KeepFinishedTasksInWeek.HasValue)
            settings.KeepFinishedTasksInWeek = request.KeepFinishedTasksInWeek.Value;

        if (request.CompleteSubtasksWithTask.HasValue)
            settings.CompleteSubtasksWithTask = request.CompleteSubtasksWithTask.Value;

        if (request.RemoveEmptyFolders.HasValue)
            settings.RemoveEmptyFolders = request.RemoveEmptyFolders.Value;

        if (request.DeleteListsWithFolder.HasValue)
            settings.DeleteListsWithFolder = request.DeleteListsWithFolder.Value;

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw new ConflictException("Unable to save the settings due to a database conflict.");
        }

        return SettingsResponse.FromEntity(settings);
    }
}
