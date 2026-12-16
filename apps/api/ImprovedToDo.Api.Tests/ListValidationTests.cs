using Api.Dtos.Lists;

namespace ImprovedToDo.Api.Tests;

public sealed class ListValidationTests
{
    [Fact]
    public void CreateList_WithANameUpToTheLimit_IsAccepted()
    {
        Assert.Empty(CreateErrors("Groceries"));
        Assert.Empty(CreateErrors(new string('a', 100)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void CreateList_WithoutAName_IsRejected(string? name)
    {
        Assert.Equal(["Name"], CreateErrors(name!));
    }

    [Fact]
    public void CreateList_WithANameThatIsTooLong_IsRejected()
    {
        Assert.Equal(["Name"], CreateErrors(new string('a', 101)));
    }

    [Fact]
    public void UpdateList_LeavingTheNameOut_IsAccepted()
    {
        Assert.Empty(UpdateErrors(new UpdateListRequest()));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void UpdateList_WithABlankName_IsRejected(string name)
    {
        Assert.Equal(["Name"], UpdateErrors(new UpdateListRequest { Name = name }));
    }

    [Fact]
    public void UpdateList_WithANameThatIsTooLong_IsRejected()
    {
        Assert.Equal(["Name"], UpdateErrors(new UpdateListRequest { Name = new string('a', 101) }));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void CreateFolder_WithoutAName_IsRejected(string name)
    {
        Assert.Equal(["Name"], FolderErrors(new CreateFolderRequest
        {
            Name = name, TargetListId = Guid.NewGuid(), ListId = Guid.NewGuid()
        }));
    }

    [Fact]
    public void CreateFolder_WithANameUpToTheLimit_IsAccepted()
    {
        Assert.Empty(FolderErrors(new CreateFolderRequest
        {
            Name = new string('a', 100), TargetListId = Guid.NewGuid(), ListId = Guid.NewGuid()
        }));
        Assert.Equal(["Name"], FolderErrors(new CreateFolderRequest
        {
            Name = new string('a', 101), TargetListId = Guid.NewGuid(), ListId = Guid.NewGuid()
        }));
    }

    [Fact]
    public void CreateFolder_GroupingAListWithItself_IsRejected()
    {
        var id = Guid.NewGuid();
        Assert.Equal(["ListId"], FolderErrors(new CreateFolderRequest { Name = "F", TargetListId = id, ListId = id }));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("Errands", true)]
    [InlineData("  ", false)]
    public void UpdateFolder_AllowsLeavingTheNameOutButNotBlank(string? name, bool isValid)
    {
        var errors = new UpdateFolderValidator().Validate(new UpdateFolderRequest { Name = name }).Errors;
        Assert.Equal(isValid, errors.Count == 0);
    }

    private static IEnumerable<string> FolderErrors(CreateFolderRequest request) =>
        new CreateFolderValidator().Validate(request).Errors.Select(x => x.PropertyName).Distinct();

    private static IEnumerable<string> CreateErrors(string name) =>
        new CreateListValidator().Validate(new CreateListRequest { Name = name })
            .Errors.Select(x => x.PropertyName).Distinct();

    private static IEnumerable<string> UpdateErrors(UpdateListRequest request) =>
        new UpdateListValidator().Validate(request)
            .Errors.Select(x => x.PropertyName).Distinct();
}
