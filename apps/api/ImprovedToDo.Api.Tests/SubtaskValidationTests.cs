using Api.Dtos.Tasks;

namespace ImprovedToDo.Api.Tests;

public sealed class SubtaskValidationTests
{
    [Theory]
    [InlineData("Book flights")]
    [InlineData("x")]
    public void CreateSubtask_WithATitle_IsAccepted(string title)
    {
        Assert.Empty(CreateErrors(title));
    }

    [Fact]
    public void CreateSubtask_WithTheLongestAllowedTitle_IsAccepted()
    {
        Assert.Empty(CreateErrors(new string('a', 100)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void CreateSubtask_WithoutATitle_IsRejected(string? title)
    {
        Assert.Equal(["Title"], CreateErrors(title!));
    }

    [Fact]
    public void CreateSubtask_WithATitleThatIsTooLong_IsRejected()
    {
        Assert.Equal(["Title"], CreateErrors(new string('a', 101)));
    }

    [Fact]
    public void UpdateSubtask_LeavingTheTitleOut_IsAccepted()
    {
        Assert.Empty(UpdateErrors(new UpdateSubtaskRequest { Completed = true }));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void UpdateSubtask_WithABlankTitle_IsRejected(string title)
    {
        Assert.Equal(["Title"], UpdateErrors(new UpdateSubtaskRequest { Title = title }));
    }

    [Fact]
    public void UpdateSubtask_WithATitleThatIsTooLong_IsRejected()
    {
        Assert.Equal(["Title"], UpdateErrors(new UpdateSubtaskRequest { Title = new string('a', 101) }));
    }

    private static IEnumerable<string> CreateErrors(string title) =>
        new CreateSubtaskValidator().Validate(new CreateSubtaskRequest { Title = title })
            .Errors.Select(x => x.PropertyName).Distinct();

    private static IEnumerable<string> UpdateErrors(UpdateSubtaskRequest request) =>
        new UpdateSubtaskValidator().Validate(request)
            .Errors.Select(x => x.PropertyName).Distinct();
}
