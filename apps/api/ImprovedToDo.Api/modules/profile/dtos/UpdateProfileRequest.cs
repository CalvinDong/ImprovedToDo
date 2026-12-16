using FluentValidation;

namespace Api.Dtos.Profile;

/// <summary>Fields that are left out keep their current value.</summary>
public sealed class UpdateProfileRequest
{
    public string? DisplayName { get; set; }
}

public static class ProfileRules
{
    public const int MaxDisplayNameLength = 50;
}

public class UpdateProfileValidator : AbstractValidator<UpdateProfileRequest>
{
    public UpdateProfileValidator()
    {
        // Left out is fine; blank is not.
        RuleFor(x => x.DisplayName)
            .NotEmpty()
            .Must(name => name!.Trim().Length <= ProfileRules.MaxDisplayNameLength)
            .WithMessage($"Display name must be {ProfileRules.MaxDisplayNameLength} characters or fewer.")
            .When(x => x.DisplayName is not null);
    }
}
