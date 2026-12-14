using FluentValidation;

namespace Api.Dtos.Tasks;

public sealed class CreateTaskRequest
{
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public DateOnly? DueDate { get; set; }
    public DateOnly? PlannedWeekStart { get; set; }
    public DateOnly? PlannedDate { get; set; }
    public string? WeekLexoRank { get; set; } // When null, the task goes last in its week
    public Guid? TodoListId { get; set; }
    public string LexoRank { get; set; }
}

public class CreateTaskValidator : AbstractValidator<CreateTaskRequest>
{
    public CreateTaskValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty()
            .MaximumLength(200);
        RuleFor(x => x.Description)
            .MaximumLength(2000);
        RuleFor(x => x.LexoRank)
            .NotNull();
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
