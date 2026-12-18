public sealed class EmailOptions
{
    public const string Section = "Email";

    /// <summary>"Log" or "Smtp". Log is only for Development.</summary>
    public string? Provider { get; set; }

    /// <summary>The address emails come from.</summary>
    public string? From { get; set; }

    public string FromName { get; set; } = "theweek.today";

    public SmtpOptions Smtp { get; set; } = new();

    public sealed class SmtpOptions
    {
        public string? Host { get; set; }
        public int Port { get; set; } = 587;
        public string? Username { get; set; }
        public string? Password { get; set; }

        /// <summary>Off only for a local inbox such as Mailpit.</summary>
        public bool UseTls { get; set; } = true;
    }
}
