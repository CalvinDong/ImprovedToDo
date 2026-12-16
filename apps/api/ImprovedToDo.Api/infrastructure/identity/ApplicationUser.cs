using Microsoft.AspNetCore.Identity;
public class ApplicationUser : IdentityUser
{
    public string DisplayName {get; set;} = "";

    // When the account was made. Null for accounts made before this was recorded.
    public DateTimeOffset? CreatedAt { get; set; }
}