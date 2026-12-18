using System.Text.RegularExpressions;

namespace ImprovedToDo.Api.Tests;

/// <summary>The API's pages, opened and submitted as a browser does, with the form's anti-forgery token.</summary>
internal static partial class PageForms
{
    public static Task<HttpResponseMessage> Open(TestApi api, string path, string from = TestApi.DefaultAddress, string? host = null) =>
        api.Client.SendAsync(Request(HttpMethod.Get, path, from, host));

    /// <summary>
    /// Opens the form at <paramref name="path"/> and submits it with <paramref name="fields"/>.
    /// The anti-forgery token comes from <paramref name="tokenFrom"/> instead if a page is
    /// given, as someone making the request by hand takes it from any form.
    /// </summary>
    public static async Task<HttpResponseMessage> Submit(
        TestApi api,
        string path,
        Dictionary<string, string> fields,
        string from = TestApi.DefaultAddress,
        string? host = null,
        string? tokenFrom = null)
    {
        var form = await api.Client.SendAsync(Request(HttpMethod.Get, tokenFrom ?? path, from, host));
        var cookie = form.Headers.TryGetValues("Set-Cookie", out var cookies)
            ? string.Join("; ", cookies.Select(value => value.Split(';')[0]))
            : "";
        var token = FormToken().Match(await form.Content.ReadAsStringAsync()).Groups[1].Value;

        var request = Request(HttpMethod.Post, path, from, host);
        if (cookie.Length > 0) request.Headers.Add("Cookie", cookie);
        request.Content = new FormUrlEncodedContent(new Dictionary<string, string>(fields)
        {
            ["__RequestVerificationToken"] = token
        });
        return await api.Client.SendAsync(request);
    }

    /// <summary>What the person reading the page sees, with the markup taken away.</summary>
    public static async Task<string> Text(HttpResponseMessage response) =>
        System.Net.WebUtility.HtmlDecode(Whitespace().Replace(Tags().Replace(
            Style().Replace(await response.Content.ReadAsStringAsync(), ""), " "), " ").Trim());

    private static HttpRequestMessage Request(HttpMethod method, string path, string from, string? host)
    {
        var request = new HttpRequestMessage(method, path);
        request.Headers.Add(TestApi.ClientAddressHeader, from);
        if (host is not null) request.Headers.Host = host;
        return request;
    }

    [GeneratedRegex("__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)")]
    private static partial Regex FormToken();

    [GeneratedRegex("<style>.*?</style>", RegexOptions.Singleline)]
    private static partial Regex Style();

    [GeneratedRegex("<[^>]+>")]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
