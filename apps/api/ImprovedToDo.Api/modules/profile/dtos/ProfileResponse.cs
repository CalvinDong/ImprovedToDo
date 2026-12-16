namespace Api.Dtos.Profile;

/// <summary>The signed-in user's own account details.</summary>
public sealed class ProfileResponse
{
    public string DisplayName { get; set; } = "";
    public string Email { get; set; } = "";
    /// <summary>Null for accounts made before this was recorded</summary>
    public DateTimeOffset? CreatedAtUtc { get; set; }

    public static ProfileResponse FromEntity(ApplicationUser user)
    {
        return new ProfileResponse
        {
            DisplayName = user.DisplayName,
            Email = user.Email ?? "",
            CreatedAtUtc = user.CreatedAt
        };
    }
}
