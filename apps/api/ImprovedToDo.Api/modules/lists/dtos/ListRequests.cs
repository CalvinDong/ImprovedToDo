using FluentValidation;

namespace Api.Dtos.Lists;

/// <summary>A new list goes last in its folder, or at the top level when FolderId is null.</summary>
public sealed class CreateListRequest
{
    public string Name { get; set; } = "";
    public Guid? FolderId { get; set; }
}

/// <summary>Fields that are left out keep their current value.</summary>
public sealed class UpdateListRequest
{
    public string? Name { get; set; }
}

/// <summary>
/// Where a list goes: into a folder, or to the top level when FolderId is null,
/// between the items there it goes after and before. Null when it goes first or last.
/// </summary>
public sealed class UpdateListPositionRequest
{
    public Guid? FolderId { get; init; }
    public Guid? BeforeId { get; init; }
    public Guid? AfterId { get; init; }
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
