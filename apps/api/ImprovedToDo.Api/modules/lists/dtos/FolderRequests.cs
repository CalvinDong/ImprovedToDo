using FluentValidation;

namespace Api.Dtos.Lists;

/// <summary>
/// Groups two lists into a new folder, as when one is dropped on the other. The
/// folder takes the target's place, with the target first in it.
/// </summary>
public sealed class CreateFolderRequest
{
    public string Name { get; set; } = "";
    /// <summary>The list dropped onto, which must be outside any folder</summary>
    public Guid TargetListId { get; set; }
    /// <summary>The list dropped, which may come from another folder</summary>
    public Guid ListId { get; set; }
}

/// <summary>Fields that are left out keep their current value.</summary>
public sealed class UpdateFolderRequest
{
    public string? Name { get; set; }
}

/// <summary>The top-level items it goes between; null when it goes first or last.</summary>
public sealed class UpdateFolderPositionRequest
{
    public Guid? BeforeId { get; init; }
    public Guid? AfterId { get; init; }
}

public class CreateFolderValidator : AbstractValidator<CreateFolderRequest>
{
    public CreateFolderValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(ListRules.MaxNameLength);
        RuleFor(x => x.ListId)
            .NotEqual(x => x.TargetListId)
            .WithMessage("A list can't be grouped with itself.");
    }
}

public class UpdateFolderValidator : AbstractValidator<UpdateFolderRequest>
{
    public UpdateFolderValidator()
    {
        // Left out is fine; blank is not.
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(ListRules.MaxNameLength)
            .When(x => x.Name is not null);
    }
}
