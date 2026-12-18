public static class EmailExtensions
{
    public static IServiceCollection AddEmailServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var provider = configuration[$"{EmailOptions.Section}:Provider"];

        // Development needs no setup: the emails and their links go to the log.
        if (string.IsNullOrWhiteSpace(provider) && environment.IsDevelopment())
            provider = "Log";

        // Checked as the API starts, as a mistake here would otherwise only show
        // when someone asked for an email and never got it.
        switch (provider?.Trim().ToLowerInvariant())
        {
            case "log":
                if (!environment.IsDevelopment())
                {
                    throw new InvalidOperationException(
                        "Email:Provider is Log, which only writes emails to the log, so no one would get them. Use Smtp outside Development. See the README.");
                }
                services.AddSingleton<IAppEmailSender, LoggingEmailSender>();
                break;

            case "smtp":
                Require(configuration, "Email:Smtp:Host");
                Require(configuration, "Email:From");
                services.AddSingleton<IAppEmailSender, SmtpEmailSender>();
                break;

            case null or "":
                throw new InvalidOperationException(
                    "Email:Provider must be set to Smtp outside Development. See the README.");

            default:
                throw new InvalidOperationException(
                    $"Email:Provider is \"{provider}\", which isn't one of Log or Smtp.");
        }

        services.Configure<EmailOptions>(configuration.GetSection(EmailOptions.Section));
        services.AddSingleton<EmailQueue>();
        services.AddSingleton<IEmailQueue>(services => services.GetRequiredService<EmailQueue>());
        services.AddHostedService<EmailDispatcher>();

        return services;
    }

    private static void Require(IConfiguration configuration, string key)
    {
        if (string.IsNullOrWhiteSpace(configuration[key]))
            throw new InvalidOperationException($"{key} must be set when Email:Provider is Smtp. See the README.");
    }
}
