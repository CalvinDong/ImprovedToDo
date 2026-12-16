using System.Text.Json;
using Api.Exceptions;
using Api.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace ImprovedToDo.Api.Tests;

public sealed class ExceptionHandlingTests
{
    private const string Secret = "relation \"OpenIddictTokens\" does not exist";

    public static TheoryData<Exception, int> Unexpected => new()
    {
        { new InvalidOperationException(Secret), 500 },
        { new ArgumentException(Secret), 500 },
        { new KeyNotFoundException(Secret), 500 },
        { new BadHttpRequestException(Secret), 500 },
        { new OperationCanceledException(Secret), 500 },
        { new DbUpdateException(Secret, new InvalidOperationException(Secret)), 500 },
        { new DbUpdateConcurrencyException(Secret), 409 }
    };

    [Theory]
    [MemberData(nameof(Unexpected))]
    public async Task AnUnexpectedError_TellsTheClientNothingInternal(Exception exception, int status)
    {
        var (actualStatus, body, _) = await Handle(exception);

        Assert.Equal(status, actualStatus);
        Assert.DoesNotContain("OpenIddictTokens", body);
        using var problem = JsonDocument.Parse(body);
        Assert.False(string.IsNullOrWhiteSpace(problem.RootElement.GetProperty("detail").GetString()));
    }

    [Fact]
    public async Task AnUnexpectedError_IsLoggedInFull()
    {
        var exception = new InvalidOperationException(Secret);

        var (_, _, logged) = await Handle(exception);

        Assert.Same(exception, Assert.Single(logged));
    }

    public static TheoryData<Exception, int, string> Expected => new()
    {
        { new NotFoundException("Task not found."), 404, "Task not found." },
        { new ForbiddenException("That list isn't yours."), 403, "That list isn't yours." },
        { new ConflictException("The task was modified by another request."), 409, "The task was modified by another request." },
        { new ValidationException("A folder can't go inside another folder."), 400, "A folder can't go inside another folder." }
    };

    [Theory]
    [MemberData(nameof(Expected))]
    public async Task TheAppsOwnError_KeepsItsMessage(Exception exception, int status, string message)
    {
        var (actualStatus, body, _) = await Handle(exception);

        Assert.Equal(status, actualStatus);
        using var problem = JsonDocument.Parse(body);
        Assert.Equal(message, problem.RootElement.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task AValidationError_KeepsEachFieldsErrors()
    {
        var (_, body, _) = await Handle(new ValidationException(
            new Dictionary<string, string[]> { ["Title"] = ["A title is required."] }));

        using var problem = JsonDocument.Parse(body);
        Assert.Equal(
            "A title is required.",
            problem.RootElement.GetProperty("errors").GetProperty("Title")[0].GetString());
    }

    private static async Task<(int Status, string Body, List<Exception> Logged)> Handle(Exception exception)
    {
        var logger = new RecordingLogger();
        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await new ExceptionHandlingMiddleware(_ => throw exception, logger).Invoke(context);

        context.Response.Body.Position = 0;
        var body = await new StreamReader(context.Response.Body).ReadToEndAsync();
        return (context.Response.StatusCode, body, logger.Exceptions);
    }

    private sealed class RecordingLogger : ILogger<ExceptionHandlingMiddleware>
    {
        public List<Exception> Exceptions { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (exception is not null) Exceptions.Add(exception);
        }
    }
}
