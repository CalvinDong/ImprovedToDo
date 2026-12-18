using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;

namespace ImprovedToDo.Api.Tests;

public sealed class EmailDeliveryTests
{
    private static readonly EmailMessage Message = new(
        "ann@example.com",
        "Confirm your email",
        "Open this:\n\nhttps://api.test/confirm-email?userId=abc&token=" + new string('x', 120) + "\n\nThanks");

    [Fact]
    public async Task Smtp_SendsTheMessageToTheMailServerAsMail()
    {
        await using var server = FakeSmtpServer.Start();
        var sender = new SmtpEmailSender(Options.Create(new EmailOptions
        {
            From = "no-reply@theweek.test",
            FromName = "The Week",
            Smtp = { Host = "127.0.0.1", Port = server.Port, UseTls = false }
        }));

        await sender.SendAsync(Message, CancellationToken.None);

        var mail = await server.Received();
        Assert.Equal("no-reply@theweek.test", Assert.Single(mail.From.Mailboxes).Address);
        Assert.Equal("The Week", Assert.Single(mail.From.Mailboxes).Name);
        Assert.Equal("ann@example.com", Assert.Single(mail.To.Mailboxes).Address);
        Assert.Equal("Confirm your email", mail.Subject);
        // The long link, whole: a mail program cuts one that's been wrapped badly.
        Assert.Equal(Message.Body, mail.TextBody.ReplaceLineEndings("\n").TrimEnd());
    }

    [Fact]
    public async Task Smtp_WithAMailServerThatIsDown_FailsSoItIsNotTakenAsSent()
    {
        var port = FakeSmtpServer.UnusedPort();
        var sender = new SmtpEmailSender(Options.Create(new EmailOptions
        {
            From = "no-reply@theweek.test",
            Smtp = { Host = "127.0.0.1", Port = port, UseTls = false }
        }));

        await Assert.ThrowsAnyAsync<Exception>(() => sender.SendAsync(Message, CancellationToken.None));
    }

    [Fact]
    public async Task TheLog_HasTheLinkAndWhoItIsFor_SoADeveloperCanFollowIt()
    {
        var log = new CapturingLogger<LoggingEmailSender>();

        await new LoggingEmailSender(log).SendAsync(Message, CancellationToken.None);

        var entry = Assert.Single(log.Entries);
        Assert.Contains("ann@example.com", entry);
        Assert.Contains("Confirm your email", entry);
        Assert.Contains("https://api.test/confirm-email?userId=abc&token=" + new string('x', 120), entry);
    }

    [Fact]
    public async Task Queued_EmailsAreSentInTheOrderTheyWereQueued()
    {
        var sender = new RecordingSender();
        await using var dispatcher = await Dispatch(sender);

        foreach (var number in Enumerable.Range(1, 5))
            dispatcher.Queue.Enqueue(Message with { Subject = $"Email {number}" });

        await sender.WaitFor(5);
        Assert.Equal(["Email 1", "Email 2", "Email 3", "Email 4", "Email 5"], sender.Subjects);
    }

    [Fact]
    public async Task AFailedSend_IsLoggedWithoutTheAddress_AndTheNextEmailIsStillSent()
    {
        var sender = new RecordingSender { FailFirst = true };
        var log = new CapturingLogger<EmailDispatcher>();
        await using var dispatcher = await Dispatch(sender, log);

        dispatcher.Queue.Enqueue(Message with { Subject = "Lost" });
        dispatcher.Queue.Enqueue(Message with { Subject = "Delivered" });

        await sender.WaitFor(2);
        Assert.Equal(["Lost", "Delivered"], sender.Subjects);
        var entry = Assert.Single(log.Entries);
        Assert.Contains("Lost", entry);
        // The log isn't a list of who has been trying to sign up.
        Assert.DoesNotContain("ann@example.com", entry);
    }

    [Fact]
    public async Task Queuing_ReturnsAtOnce_WhateverTheMailServerIsDoing()
    {
        var sender = new RecordingSender { Hold = new TaskCompletionSource() };
        await using var dispatcher = await Dispatch(sender);

        var queuing = Task.Run(() =>
        {
            foreach (var _ in Enumerable.Range(0, 20)) dispatcher.Queue.Enqueue(Message);
        });

        // A request that waited for the server would show whether an email was sent.
        Assert.True(queuing.Wait(TimeSpan.FromSeconds(5)), "Queuing waited for the mail server.");
        sender.Hold.SetResult();
    }

    private static async Task<RunningDispatcher> Dispatch(RecordingSender sender, ILogger<EmailDispatcher>? log = null)
    {
        var queue = new EmailQueue();
        var dispatcher = new EmailDispatcher(queue, sender, log ?? new CapturingLogger<EmailDispatcher>());
        await dispatcher.StartAsync(CancellationToken.None);
        return new RunningDispatcher(queue, dispatcher);
    }

    private sealed class RunningDispatcher(EmailQueue queue, EmailDispatcher dispatcher) : IAsyncDisposable
    {
        public EmailQueue Queue => queue;

        public async ValueTask DisposeAsync() => await dispatcher.StopAsync(CancellationToken.None);
    }

    private sealed class RecordingSender : IAppEmailSender
    {
        private readonly List<string> _subjects = [];
        private int _calls;

        public bool FailFirst { get; init; }

        public TaskCompletionSource? Hold { get; init; }

        public IReadOnlyList<string> Subjects
        {
            get { lock (_subjects) return [.. _subjects]; }
        }

        public async Task SendAsync(EmailMessage message, CancellationToken ct)
        {
            if (Hold is not null) await Hold.Task;

            lock (_subjects) _subjects.Add(message.Subject);
            if (FailFirst && Interlocked.Increment(ref _calls) == 1) throw new IOException("Connection refused.");
        }

        public async Task WaitFor(int count)
        {
            var until = DateTime.UtcNow.AddSeconds(5);
            while (Subjects.Count < count && DateTime.UtcNow < until) await Task.Delay(10);
            Assert.True(Subjects.Count >= count, $"Only {Subjects.Count} of {count} emails were sent.");
        }
    }

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        private readonly List<string> _entries = [];

        public IReadOnlyList<string> Entries
        {
            get { lock (_entries) return [.. _entries]; }
        }

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            // The exception's text too, as that is logged with the entry.
            lock (_entries) _entries.Add(formatter(state, exception) + (exception is null ? "" : "\n" + exception.Message));
        }
    }

    /// <summary>Just enough of a mail server for one message, with no encryption or sign-in.</summary>
    private sealed class FakeSmtpServer : IAsyncDisposable
    {
        private readonly TcpListener _listener;
        private readonly TaskCompletionSource<string> _data = new();

        private FakeSmtpServer(TcpListener listener)
        {
            _listener = listener;
            _ = Serve();
        }

        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

        public static FakeSmtpServer Start()
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            return new FakeSmtpServer(listener);
        }

        public static int UnusedPort()
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            var port = ((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            return port;
        }

        public async Task<MimeMessage> Received()
        {
            var data = await _data.Task.WaitAsync(TimeSpan.FromSeconds(5));
            return MimeMessage.Load(new MemoryStream(Encoding.ASCII.GetBytes(data)));
        }

        public ValueTask DisposeAsync()
        {
            _listener.Stop();
            return ValueTask.CompletedTask;
        }

        private async Task Serve()
        {
            try
            {
                using var client = await _listener.AcceptTcpClientAsync();
                using var stream = client.GetStream();
                using var reader = new StreamReader(stream, Encoding.ASCII);
                using var writer = new StreamWriter(stream, Encoding.ASCII) { NewLine = "\r\n", AutoFlush = true };

                await writer.WriteLineAsync("220 fake ESMTP");
                while (await reader.ReadLineAsync() is { } line)
                {
                    if (line.StartsWith("EHLO", StringComparison.OrdinalIgnoreCase))
                        await writer.WriteLineAsync("250 fake");
                    else if (line.StartsWith("DATA", StringComparison.OrdinalIgnoreCase))
                    {
                        await writer.WriteLineAsync("354 go on");
                        var data = new StringBuilder();
                        while (await reader.ReadLineAsync() is { } part && part != ".")
                            data.Append(part.StartsWith("..") ? part[1..] : part).Append("\r\n");
                        _data.TrySetResult(data.ToString());
                        await writer.WriteLineAsync("250 queued");
                    }
                    else if (line.StartsWith("QUIT", StringComparison.OrdinalIgnoreCase))
                    {
                        await writer.WriteLineAsync("221 bye");
                        return;
                    }
                    else
                        await writer.WriteLineAsync("250 ok");
                }
            }
            catch (Exception ex) when (ex is ObjectDisposedException or SocketException or IOException)
            {
                // The test finished.
            }
        }
    }
}
