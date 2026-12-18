using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// Each address can make 10 attempts an hour at signing up.
public sealed class RegistrationLimitTests : IAsyncLifetime
{
    private const string Home = "203.0.113.7";
    private TestApi _api = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        _api = await TestApi.StartAsync();
        _client = _api.Client;
    }

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Fact]
    public async Task OneAddress_CanMakeTenAccountsAndNoMore()
    {
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.OK, (await Register($"person{i}@example.com")).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await Register("one-more@example.com")).StatusCode);

        await using var scope = _api.Services.CreateAsyncScope();
        var users = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.Select(x => x.Email).ToListAsync();
        Assert.Equal(10, users.Count);
        Assert.DoesNotContain("one-more@example.com", users);
    }

    [Fact]
    public async Task FailedSignUps_CountToo()
    {
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await Register($"person{i}@example.com", password: "weak")).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await Register("ann@example.com")).StatusCode);
    }

    [Fact]
    public async Task ARefusedSignUp_SaysWhenToTryAgain()
    {
        for (var i = 0; i < 10; i++) await Register($"person{i}@example.com", password: "weak");

        var wait = (await Register("ann@example.com")).Headers.RetryAfter?.Delta;

        Assert.NotNull(wait);
        Assert.InRange(wait.Value, TimeSpan.FromMinutes(55), TimeSpan.FromHours(1));
    }

    [Fact]
    public async Task AnotherAddress_HasItsOwnAllowance()
    {
        for (var i = 0; i < 11; i++) await Register($"person{i}@example.com", password: "weak");

        Assert.Equal(HttpStatusCode.OK, (await Register("ann@example.com", from: "198.51.100.9")).StatusCode);
    }

    [Fact]
    public async Task IPv6AddressesInOne64_ShareAnAllowance()
    {
        for (var i = 1; i <= 10; i++)
            await Register($"person{i}@example.com", password: "weak", from: $"2001:db8:1:2::{i:x}");

        Assert.Equal(HttpStatusCode.TooManyRequests, (await Register("ann@example.com", from: "2001:db8:1:2::ff")).StatusCode);
    }

    [Fact]
    public async Task ARefusedSignUp_CanStillBeReadByTheFrontend()
    {
        for (var i = 0; i < 10; i++) await Register($"person{i}@example.com", password: "weak");

        var response = await Register("ann@example.com", origin: TestApi.Spa);

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Equal(TestApi.Spa, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
    }

    private Task<HttpResponseMessage> Register(string email, string password = "Strong!1Password", string from = Home, string? origin = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/register")
        {
            Content = JsonContent.Create(new { Email = email, Password = password, DisplayName = "Test" })
        };
        request.Headers.Add(TestApi.ClientAddressHeader, from);
        if (origin is not null) request.Headers.Add("Origin", origin);
        return _client.SendAsync(request);
    }
}
