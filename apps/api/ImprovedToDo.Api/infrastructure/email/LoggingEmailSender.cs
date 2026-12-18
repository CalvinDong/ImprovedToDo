/// <summary>Development only: writes each email to the log, with its links, instead of sending it.</summary>
public sealed class LoggingEmailSender(ILogger<LoggingEmailSender> logger) : IAppEmailSender
{
    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        logger.LogInformation(
            "Email to {To}\nSubject: {Subject}\n\n{Body}", message.To, message.Subject, message.Body);
        return Task.CompletedTask;
    }
}
