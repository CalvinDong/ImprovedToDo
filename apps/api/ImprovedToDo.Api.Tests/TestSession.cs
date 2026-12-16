using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ImprovedToDo.Api.Tests;

internal sealed record TestTokens(string AccessToken, string RefreshToken, string IdToken);

internal sealed record TestCode(string Code, string Verifier);

/// <summary>One device signed in through the whole OAuth flow, as the frontend does it.</summary>
internal sealed partial class TestSession
{
    private const string Callback = $"{TestApi.Spa}/auth/callback";

    private readonly TestApi _api;
    private readonly Dictionary<string, string> _cookies = [];

    private TestSession(TestApi api) => _api = api;

    public TestTokens Tokens { get; private set; } = null!;

    public bool HasLoginCookie => _cookies.Keys.Any(name => name.StartsWith(".AspNetCore.Identity.Application"));

    public static async Task<TestSession> SignInAsync(TestApi api, string email, string password)
    {
        var session = new TestSession(api);
        await session.SignInAgain(email, password);
        return session;
    }

    /// <summary>Signs in at the login page with whatever cookies the device has.</summary>
    public async Task SignInAgain(string email, string password)
    {
        var form = await Get("/login");
        var formToken = FormToken().Match(await form.Content.ReadAsStringAsync()).Groups[1].Value;

        var response = await Send(new HttpRequestMessage(HttpMethod.Post, "/login")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["Input.Email"] = email,
                ["Input.Password"] = password,
                ["__RequestVerificationToken"] = formToken
            })
        });
        Assert.Equal(System.Net.HttpStatusCode.Redirect, response.StatusCode);

        var exchanged = await Exchange(await GetCode());
        Assert.Equal(System.Net.HttpStatusCode.OK, exchanged.StatusCode);
        Tokens = await ReadTokens(exchanged);
    }

    /// <summary>What /connect/authorize does with this device's login cookie.</summary>
    public async Task<(HttpResponseMessage Response, string Verifier)> Authorize()
    {
        var verifier = Encode(RandomNumberGenerator.GetBytes(48));
        var query = new Dictionary<string, string>
        {
            ["client_id"] = "react-client",
            ["redirect_uri"] = Callback,
            ["response_type"] = "code",
            ["scope"] = "openid profile offline_access api",
            ["state"] = "state",
            ["code_challenge"] = Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))),
            ["code_challenge_method"] = "S256"
        };
        var address = "/connect/authorize?"
            + string.Join('&', query.Select(part => $"{part.Key}={Uri.EscapeDataString(part.Value)}"));

        return (await Get(address), verifier);
    }

    public async Task<TestCode> GetCode()
    {
        var (response, verifier) = await Authorize();
        var match = CodeInAddress().Match(response.Headers.Location?.OriginalString ?? "");
        Assert.True(match.Success, "No authorization code was given.");
        return new TestCode(Uri.UnescapeDataString(match.Groups[1].Value), verifier);
    }

    public Task<HttpResponseMessage> Exchange(TestCode code) => PostToTokenEndpoint(new()
    {
        ["grant_type"] = "authorization_code",
        ["code"] = code.Code,
        ["code_verifier"] = code.Verifier,
        ["redirect_uri"] = Callback
    });

    public Task<HttpResponseMessage> Refresh(TestTokens? tokens = null) => PostToTokenEndpoint(new()
    {
        ["grant_type"] = "refresh_token",
        ["refresh_token"] = (tokens ?? Tokens).RefreshToken
    });

    /// <summary>An API request, as the frontend makes it: a bearer token and no cookies.</summary>
    public Task<HttpResponseMessage> CallApi(TestTokens? tokens = null, string path = "/settings")
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", (tokens ?? Tokens).AccessToken);
        request.Headers.Add("Origin", TestApi.Spa);
        return _api.Client.SendAsync(request);
    }

    public Task<HttpResponseMessage> Get(string path) => Send(new HttpRequestMessage(HttpMethod.Get, path));

    public static async Task<TestTokens> ReadTokens(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        string Read(string name) => body.RootElement.TryGetProperty(name, out var value) ? value.GetString()! : "";
        return new TestTokens(Read("access_token"), Read("refresh_token"), Read("id_token"));
    }

    private Task<HttpResponseMessage> PostToTokenEndpoint(Dictionary<string, string> fields)
    {
        fields["client_id"] = "react-client";
        var request = new HttpRequestMessage(HttpMethod.Post, "/connect/token") { Content = new FormUrlEncodedContent(fields) };
        request.Headers.Add("Origin", TestApi.Spa);
        return _api.Client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Send(HttpRequestMessage request)
    {
        if (_cookies.Count > 0)
            request.Headers.Add("Cookie", string.Join("; ", _cookies.Select(cookie => $"{cookie.Key}={cookie.Value}")));

        var response = await _api.Client.SendAsync(request);

        if (response.Headers.TryGetValues("Set-Cookie", out var changes))
        {
            foreach (var change in changes)
            {
                var pair = change.Split(';')[0].Split('=', 2);
                if (pair[1].Length == 0) _cookies.Remove(pair[0]);
                else _cookies[pair[0]] = pair[1];
            }
        }

        return response;
    }

    private static string Encode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    [GeneratedRegex("__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)")]
    private static partial Regex FormToken();

    [GeneratedRegex("[?&]code=([^&]+)")]
    private static partial Regex CodeInAddress();
}
