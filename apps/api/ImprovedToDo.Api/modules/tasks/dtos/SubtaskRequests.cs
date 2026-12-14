using FluentValidation;

namespace Api.Dtos.Tasks;

/// <summary>A new subtask always goes last among its task's subtasks.</summary>
public sealed class CreateSubtaskRequest
{
    public string Title { get; set; } = "";
    public DateOnly? DueDate { get; set; }
}

/// <summary>Fields that are left out keep their current value.</summary>
public sealed class UpdateSubtaskRequest
{
    public string? Title { get; set; }
    public bool? Completed { get; set; }

    // Lets you distinguish "not provided" from "set to null"
    public bool DueDateSet { get; set; }
    public DateOnly? DueDate { get; set; }
}

/// <summary>The subtasks it goes between; null when it goes first or last.</summary>
public sealed class UpdateSubtaskPositionRequest
{
    public Guid? BeforeSubtaskId { get; init; }
    public Guid? AfterSubtaskId { get; init; }
}

public static class SubtaskRules
{
    public const int MaxTitleLength = 100;
}

public class CreateSubtaskValidator : AbstractValidator<CreateSubtaskRequest>
{
    public CreateSubtaskValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty()
            .MaximumLength(SubtaskRules.MaxTitleLength);
    }
}

public class UpdateSubtaskValidator : AbstractValidator<UpdateSubtaskRequest>
{
    public UpdateSubtaskValidator()
    {
        // Left out is fine; blank is not.
        RuleFor(x => x.Title)
            .NotEmpty()
            .MaximumLength(SubtaskRules.MaxTitleLength)
            .When(x => x.Title is not null);
    }
}
