using System.Threading.Channels;

public sealed class EmailQueue : IEmailQueue
{
    // Bounded, so that a mail server that has stopped can't fill the memory. Sign-ups
    // and resets are rate limited, so a full queue means something is wrong.
    private readonly Channel<EmailMessage> _channel = Channel.CreateBounded<EmailMessage>(
        new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropWrite });

    public void Enqueue(EmailMessage message) => _channel.Writer.TryWrite(message);

    public IAsyncEnumerable<EmailMessage> ReadAll(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

/// <summary>Sends what is queued, one at a time. A failure is logged and doesn't stop the rest.</summary>
public sealed class EmailDispatcher(EmailQueue queue, IAppEmailSender sender, ILogger<EmailDispatcher> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in queue.ReadAll(stoppingToken))
        {
            try
            {
                await sender.SendAsync(message, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Not the address, as the log shouldn't say who has been trying to sign up.
                logger.LogError(ex, "Sending the email \"{Subject}\" failed.", message.Subject);
            }
        }
    }
}
