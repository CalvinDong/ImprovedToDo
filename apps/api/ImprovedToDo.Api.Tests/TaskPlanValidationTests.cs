using Api.Dtos.Tasks;

namespace ImprovedToDo.Api.Tests;

public sealed class TaskPlanValidationTests
{
    // 2026-12-14 is a Monday.
    [Theory]
    [InlineData(null, null)]
    [InlineData("2026-12-14", null)]
    [InlineData("2026-12-14", "2026-12-14")]
    [InlineData("2026-12-14", "2026-12-20")]
    [InlineData("2026-12-28", "2027-01-03")]
    public void ValidPlan_IsAccepted(string? weekStart, string? date)
    {
        Assert.Empty(CreateErrors(weekStart, date));
        Assert.Empty(UpdateErrors(weekStart, date));
    }

    [Theory]
    [InlineData("2026-12-13", null, "PlannedWeekStart")]
    [InlineData("2026-12-15", null, "PlannedWeekStart")]
    [InlineData("2026-12-14", "2026-12-13", "PlannedDate")]
    [InlineData("2026-12-14", "2026-12-21", "PlannedDate")]
    [InlineData(null, "2026-12-14", "PlannedDate")]
    public void InvalidPlan_IsRejectedOnTheOffendingField(string? weekStart, string? date, string field)
    {
        Assert.Equal([field], CreateErrors(weekStart, date));
        Assert.Equal([field], UpdateErrors(weekStart, date));
    }

    private static IEnumerable<string> CreateErrors(string? weekStart, string? date) =>
        new CreateTaskValidator().Validate(new CreateTaskRequest
        {
            Title = "Task",
            LexoRank = "n",
            PlannedWeekStart = Parse(weekStart),
            PlannedDate = Parse(date)
        }).Errors.Select(x => x.PropertyName);

    private static IEnumerable<string> UpdateErrors(string? weekStart, string? date) =>
        new UpdateTaskValidator().Validate(new UpdateTaskRequest
        {
            PlanSet = true,
            PlannedWeekStart = Parse(weekStart),
            PlannedDate = Parse(date)
        }).Errors.Select(x => x.PropertyName);

    private static DateOnly? Parse(string? value) =>
        value is null ? null : DateOnly.ParseExact(value, "yyyy-MM-dd");
}
