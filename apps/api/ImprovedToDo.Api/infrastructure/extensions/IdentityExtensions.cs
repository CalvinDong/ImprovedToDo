using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using System.Security.Claims;

public static class IdentityExtensions
{
  public static IServiceCollection AddIdentityServices(this IServiceCollection services)
  {
    services
      .AddIdentityCore<ApplicationUser>(options =>
      {
        options.Password.RequireDigit = true;
        options.Password.RequireNonAlphanumeric = true;
        options.Password.RequiredLength = 8;
        options.User.RequireUniqueEmail = true;

        // Not SignIn.RequireConfirmedEmail, which refuses before the password is
        // checked, so the answer would say whether an address has an account.
        // The login page asks once the password is right.
        options.Tokens.PasswordResetTokenProvider = PasswordResetTokenProvider<ApplicationUser>.ProviderName;
      })
      .AddEntityFrameworkStores<AppDbContext>()
      .AddSignInManager()
      .AddDefaultTokenProviders()
      .AddTokenProvider<PasswordResetTokenProvider<ApplicationUser>>(PasswordResetTokenProvider<ApplicationUser>.ProviderName);

    // Confirmation links, which use the default provider.
    services.Configure<DataProtectionTokenProviderOptions>(options => options.TokenLifespan = TimeSpan.FromHours(24));

    return services;
  }
}

public sealed class PasswordResetTokenProviderOptions : DataProtectionTokenProviderOptions
{
  public PasswordResetTokenProviderOptions()
  {
    Name = PasswordResetTokenProvider<ApplicationUser>.ProviderName;
    // Short, as a reset link gives the account away to whoever finds it.
    TokenLifespan = TimeSpan.FromHours(1);
  }
}

/// <summary>Makes reset links, which don't last as long as the others.</summary>
public sealed class PasswordResetTokenProvider<TUser>(
  IDataProtectionProvider dataProtection,
  IOptions<PasswordResetTokenProviderOptions> options,
  ILogger<DataProtectorTokenProvider<TUser>> logger)
  : DataProtectorTokenProvider<TUser>(dataProtection, options, logger)
  where TUser : class
{
  public const string ProviderName = "PasswordReset";
}

public class ApplicationUserClaimsPrincipalFactory : UserClaimsPrincipalFactory<ApplicationUser>
{
  public ApplicationUserClaimsPrincipalFactory(
          UserManager<ApplicationUser> userManager,
          IOptions<IdentityOptions> optionsAccessor
        )
         : base(userManager, optionsAccessor)
  {
  }

  protected override async Task<ClaimsIdentity> GenerateClaimsAsync(ApplicationUser user)
  {
      var identity = await base.GenerateClaimsAsync(user);

      var existingNameClaim = identity.FindFirst(ClaimTypes.Name);
      if (existingNameClaim is not null)
      {
          identity.RemoveClaim(existingNameClaim);
      }

      identity.AddClaim(new Claim(ClaimTypes.Name, user.DisplayName ?? user.Email ?? user.UserName ?? ""));

      return identity;
  }
}