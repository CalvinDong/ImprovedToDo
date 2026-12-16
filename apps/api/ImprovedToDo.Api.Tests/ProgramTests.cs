using System.Net;

namespace ImprovedToDo.Api.Tests;

public sealed class ProgramTests
{
    [Fact]
    public async Task EachApiStartedInOneProcess_MapsItsRoutesOnce()
    {
        await using var first = await TestApi.StartAsync();
        await using var second = await TestApi.StartAsync();

        // A route mapped twice fails as ambiguous, with a 500.
        foreach (var api in new[] { first, second })
            foreach (var path in new[] { "/tasks/", "/lists", "/settings", "/profile" })
                Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client.GetAsync(path)).StatusCode);
    }
}
