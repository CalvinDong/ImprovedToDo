using Api.Exceptions;

namespace ImprovedToDo.Api.Tests;

public sealed class ProfileServiceTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Joined = new(2026, 12, 1, 9, 30, 0, TimeSpan.Zero);

    private readonly TestDatabase _database = new();
    private ProfileService _service = null!;

    public async Task InitializeAsync()
    {
        await _database.InitializeAsync();
        _service = new ProfileService(_database.Context);
        _database.Context.Users.AddRange(
            new ApplicationUser { Id = "user-1", UserName = "ann@example.com", Email = "ann@example.com", DisplayName = "Ann", CreatedAt = Joined },
            new ApplicationUser { Id = "user-2", UserName = "bob@example.com", Email = "bob@example.com", DisplayName = "Bob" });
        await _database.Context.SaveChangesAsync();
    }

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();

    [Fact]
    public async Task GetProfile_ReturnsTheUsersOwnDetails()
    {
        var profile = await _service.GetProfile("user-1", default);

        Assert.Equal("Ann", profile.DisplayName);
        Assert.Equal("ann@example.com", profile.Email);
        Assert.Equal(Joined, profile.CreatedAtUtc);
    }

    [Fact]
    public async Task GetProfile_OfAnAccountMadeBeforeDatesWereRecorded_HasNoCreatedDate()
    {
        var profile = await _service.GetProfile("user-2", default);

        Assert.Equal("Bob", profile.DisplayName);
        Assert.Null(profile.CreatedAtUtc);
    }

    [Fact]
    public async Task GetProfile_OfAMissingUser_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetProfile("nobody", default));
    }
}
