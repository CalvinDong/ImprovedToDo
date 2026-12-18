using System.Text.RegularExpressions;

namespace ImprovedToDo.Api.Tests;

/// <summary>Takes the place of the queue, so a test can read what would have been sent, as soon as it was.</summary>
internal sealed partial class CapturedEmails : IEmailQueue
{
    private readonly List<EmailMessage> _all = [];

    public IReadOnlyList<EmailMessage> All
    {
        get { lock (_all) return [.. _all]; }
    }

    public void Enqueue(EmailMessage message)
    {
        lock (_all) _all.Add(message);
    }

    public IReadOnlyList<EmailMessage> To(string address) =>
        [.. All.Where(message => string.Equals(message.To, address, StringComparison.OrdinalIgnoreCase))];

    public void Clear()
    {
        lock (_all) _all.Clear();
    }

    /// <summary>The link in an email that goes to a page, as the person reading would click it.</summary>
    public static Uri LinkTo(EmailMessage message, string path) =>
        new(Link().Matches(message.Body).Select(match => match.Value).Single(link => new Uri(link).AbsolutePath == path));

    /// <summary>The value of a query parameter, decoded as the page would read it.</summary>
    public static string Query(Uri link, string name) =>
        System.Web.HttpUtility.ParseQueryString(link.Query)[name]!;

    [GeneratedRegex(@"https://\S+")]
    private static partial Regex Link();
}
