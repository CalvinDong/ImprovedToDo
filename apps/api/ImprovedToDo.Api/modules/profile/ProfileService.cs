using Api.Dtos.Profile;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

public class ProfileService : IProfileService
{
    private readonly AppDbContext _context;

    public ProfileService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<ProfileResponse> GetProfile(string userId, CancellationToken ct)
    {
        var user = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == userId, ct);

        return user is null
            ? throw new NotFoundException("Profile not found.")
            : ProfileResponse.FromEntity(user);
    }
}
