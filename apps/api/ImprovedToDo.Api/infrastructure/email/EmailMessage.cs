public sealed record EmailMessage(string To, string Subject, string Body);

/// <summary>Delivers one email. Which one is up to the Email:Provider setting.</summary>
public interface IAppEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken ct);
}

/// <summary>
/// Where emails wait to be sent. A request only queues them, so that a slow or
/// failing mail server can't change how long it takes, which would show whether
/// an email was sent.
/// </summary>
public interface IEmailQueue
{
    void Enqueue(EmailMessage message);
}
