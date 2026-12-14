public static class TaskPlanRules
{
    public static bool IsWeekStart(DateOnly? weekStart) =>
        weekStart is null || weekStart.Value.DayOfWeek == DayOfWeek.Monday;

    public static bool IsWithinWeek(DateOnly? date, DateOnly? weekStart)
    {
        if (date is null) return true;
        if (weekStart is null) return false;

        var daysIntoWeek = date.Value.DayNumber - weekStart.Value.DayNumber;
        return daysIntoWeek is >= 0 and < 7;
    }
}
