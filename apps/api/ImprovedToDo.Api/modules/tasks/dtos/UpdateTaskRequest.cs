using FluentValidation;

namespace Api.Dtos.Tasks;

public sealed class UpdateTaskRequest
{
    public string? Title { get; set; }
    public string? Description { get; set; }

    // lets you distinguish "not provided" vs "set to null"
    public bool DueDateSet { get; set; }
    public DateOnly? DueDate { get; set; }

    // The two plan dates are always replaced together
    public bool PlanSet { get; set; }
    public DateOnly? PlannedWeekStart { get; set; }
    public DateOnly? PlannedDate { get; set; }

    // When null, the task keeps its place, or goes last if it is new to the week
    public string? WeekLexoRank { get; set; }

    public bool? Completed { get; set; }

    // Must be true for the list to change; a null TodoListId then takes the task
    // out of its list.
    public bool TodoListIdSet { get; set; }
    public Guid? TodoListId { get; set; }
}

public class UpdateTaskValidator : AbstractValidator<UpdateTaskRequest>
{
    public UpdateTaskValidator()
    {
        RuleFor(x => x.Title)
            .MaximumLength(200);
        RuleFor(x => x.Description)
            .MaximumLength(2000);
        RuleFor(x => x.PlannedWeekStart)
            .Must(TaskPlanRules.IsWeekStart)
            .WithMessage("Planned week must start on a Monday.");
        RuleFor(x => x.PlannedDate)
            .Must((request, date) => TaskPlanRules.IsWithinWeek(date, request.PlannedWeekStart))
            .WithMessage("Planned date must fall within the planned week.");
        RuleFor(x => x.WeekLexoRank)
            .Matches(@"^[0-9A-Za-z]+\z");
    }
}
