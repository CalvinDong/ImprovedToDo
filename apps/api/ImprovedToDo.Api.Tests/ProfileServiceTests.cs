using Api.Dtos.Profile;
using Api.Exceptions;
using Microsoft.EntityFrameworkCore;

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
    public async Task UpdateProfile_SavesTheNameTrimmed_ForThatUserOnly()
    {
        var result = await _service.UpdateProfile(new UpdateProfileRequest { DisplayName = "  Annie  " }, "user-1", default);

        Assert.Equal("Annie", result.DisplayName);
        _database.Context.ChangeTracker.Clear();
        Assert.Equal("Annie", (await _service.GetProfile("user-1", default)).DisplayName);
        Assert.Equal("Bob", (await _service.GetProfile("user-2", default)).DisplayName);
        // The rest of the account is left as it was.
        var stored = await _database.Context.Users.SingleAsync(x => x.Id == "user-1");
        Assert.Equal("ann@example.com", stored.Email);
        Assert.Equal(Joined, stored.CreatedAt);
    }

    [Fact]
    public async Task UpdateProfile_LeavingTheNameOut_KeepsIt()
    {
        var result = await _service.UpdateProfile(new UpdateProfileRequest(), "user-1", default);

        Assert.Equal("Ann", result.DisplayName);
    }

    [Fact]
    public async Task UpdateProfile_OfAMissingUser_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(
            () => _service.UpdateProfile(new UpdateProfileRequest { DisplayName = "X" }, "nobody", default));
    }

    [Fact]
    public async Task GetProfile_OfAMissingUser_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetProfile("nobody", default));
    }

    [Theory]
    [InlineData("A", true)]
    [InlineData("  Ann  ", true)]
    [InlineData(null, true)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    public void UpdateProfile_Validation_AllowsLeavingOutButNotBlank(string? name, bool isValid)
    {
        var errors = new UpdateProfileValidator().Validate(new UpdateProfileRequest { DisplayName = name }).Errors;
        Assert.Equal(isValid, errors.Count == 0);
    }

    [Fact]
    public void UpdateProfile_Validation_AllowsUpToFiftyCharacters_NotCountingSpacesAround()
    {
        bool Valid(string name) =>
            new UpdateProfileValidator().Validate(new UpdateProfileRequest { DisplayName = name }).IsValid;

        Assert.True(Valid(new string('a', 50)));
        Assert.True(Valid("  " + new string('a', 50) + "  "));
        Assert.False(Valid(new string('a', 51)));
    }
}
