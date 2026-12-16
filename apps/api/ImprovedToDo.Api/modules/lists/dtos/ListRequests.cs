using FluentValidation;

namespace Api.Dtos.Lists;

/// <summary>A new list always goes last among the user's lists.</summary>
public sealed class CreateListRequest
{
    public string Name { get; set; } = "";
}

/// <summary>Fields that are left out keep their current value.</summary>
public sealed class UpdateListRequest
{
    public string? Name { get; set; }
}

public static class ListRules
{
    public const int MaxNameLength = 100;
}

public class CreateListValidator : AbstractValidator<CreateListRequest>
{
    public CreateListValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(ListRules.MaxNameLength);
    }
}

public class UpdateListValidator : AbstractValidator<UpdateListRequest>
{
    public UpdateListValidator()
    {
        // Left out is fine; blank is not.
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(ListRules.MaxNameLength)
            .When(x => x.Name is not null);
    }
}
