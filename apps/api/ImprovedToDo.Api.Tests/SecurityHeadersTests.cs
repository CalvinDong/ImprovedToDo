using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace ImprovedToDo.Api.Tests;

// What the browser is told about the sign-in pages: not to be framed by another
// site, and to run nothing but the pages' own files.
public sealed partial class SecurityHeadersTests : IAsyncLifetime
{
    // Every page the API serves to a person.
    public static TheoryData<string> Pages => new()
    {
        "/login",
        "/register",
        "/forgot-password",
        "/resend-confirmation",
        "/reset-password?userId=abc&token=def",
        "/confirm-email?userId=abc&token=def"
    };

    private TestApi _api = null!;

    public async Task InitializeAsync() => _api = await TestApi.StartAsync();

    public async Task DisposeAsync() => await _api.DisposeAsync();

    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_CantBeFramedByAnotherSite(string path)
    {
        var response = await PageForms.Open(_api, path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("frame-ancestors 'none'", Policy(response));
    }

    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_MayLoadNothingButItsOwnStylesheetAndScript(string path)
    {
        var policy = Policy(await PageForms.Open(_api, path));

        Assert.Contains("default-src 'none'", policy);
        Assert.Contains("style-src 'self'", policy);
        Assert.Contains("script-src 'self'", policy);
        Assert.DoesNotContain("unsafe-inline", policy);
        Assert.DoesNotContain("unsafe-eval", policy);
        Assert.Contains("base-uri 'none'", policy);
    }

    // The policy would block inline code, so a page with some would break in the browser, and
    // no test here would show it. This is what keeps the two in step.
    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_HasNoInlineStylesOrScripts(string path)
    {
        var html = await (await PageForms.Open(_api, path)).Content.ReadAsStringAsync();

        Assert.DoesNotContain("<style", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotMatch(InlineScript(), html);
        Assert.DoesNotMatch(StyleAttribute(), html);
        Assert.DoesNotMatch(EventHandlerAttribute(), html);
        Assert.DoesNotContain("javascript:", html, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_UsesItsStylesheetFromTheSite(string path)
    {
        var html = await (await PageForms.Open(_api, path)).Content.ReadAsStringAsync();

        var href = Stylesheet().Match(html).Groups[1].Value;
        Assert.StartsWith("/auth.css", href);
        var css = await PageForms.Open(_api, href);
        Assert.Equal(HttpStatusCode.OK, css.StatusCode);
        Assert.Equal("text/css", css.Content.Headers.ContentType?.MediaType);
        Assert.Contains(".container", await css.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task TheFormsPostedToDuringSignIn_MayRedirectToTheApp()
    {
        // Sending a form and being redirected to another site counts against form-action in Chrome.
        var policy = Policy(await PageForms.Open(_api, "/login"));

        Assert.Contains($"form-action 'self' {TestApi.Spa}", policy);
    }

    [Fact]
    public async Task TheLoginPage_LoadsTheScriptThatSubmitsOnEnter_FromTheSite()
    {
        var html = await (await PageForms.Open(_api, "/login")).Content.ReadAsStringAsync();

        var src = Script().Match(html).Groups[1].Value;
        Assert.StartsWith("/login.js", src);
        var script = await PageForms.Open(_api, src);
        Assert.Equal(HttpStatusCode.OK, script.StatusCode);
        Assert.Contains("javascript", script.Content.Headers.ContentType?.MediaType);
        Assert.Contains("requestSubmit", await script.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ThePasswordField_IsInAFormWithASubmitButton_SoEnterSubmitsEvenWithoutTheScript()
    {
        var html = await (await PageForms.Open(_api, "/login")).Content.ReadAsStringAsync();

        var form = Form().Match(html).Groups[1].Value;
        Assert.Contains("type=\"password\"", form);
        Assert.Contains("<button type=\"submit\"", form);
    }

    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_IsNotKeptByBrowsersOrTheirBackButton(string path)
    {
        var response = await PageForms.Open(_api, path);

        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task ASubmittedForm_ComesBackWithTheSameProtections()
    {
        var response = await PageForms.Submit(_api, "/forgot-password", new() { ["Input.Email"] = "ann@example.com" });

        Assert.Contains("frame-ancestors 'none'", Policy(response));
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
    }

    [Theory]
    [MemberData(nameof(Pages))]
    public async Task EveryPage_DoesNotSendItsAddressOnToWhereItLinks(string path)
    {
        var response = await PageForms.Open(_api, path);

        Assert.Equal("no-referrer", Assert.Single(response.Headers.GetValues("Referrer-Policy")));
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Theory]
    [InlineData("/tasks/")]
    [InlineData("/settings")]
    [InlineData("/does-not-exist")]
    public async Task OtherResponses_HaveTheTypeAndReferrerProtectionToo(string path)
    {
        var response = await _api.Client.GetAsync(path);

        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("no-referrer", Assert.Single(response.Headers.GetValues("Referrer-Policy")));
    }

    [Fact]
    public async Task OverHttps_OnARealHost_BrowsersAreToldToUseOnlyHttpsForThirtyDays()
    {
        // localhost is left out by default, as a developer's other sites would be caught.
        var response = await PageForms.Open(_api, "/login", host: "api.example.com");

        var hsts = Assert.Single(response.Headers.GetValues("Strict-Transport-Security"));
        Assert.Equal("max-age=2592000", hsts);
    }

    [Fact]
    public async Task TheTokenEndpoint_StillSaysNotToStoreTheTokens()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/connect/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "refresh_token" })
        };

        var response = await _api.Client.SendAsync(request);

        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
    }

    // The middleware on its own, with responses of each kind.

    [Fact]
    public async Task Swagger_HasNoPolicy_AsItsPageNeedsInlineScript_ButKeepsTheRest()
    {
        await using var app = await StartMiddleware();

        var response = await app.GetTestClient().GetAsync("/swagger/index.html");

        Assert.False(response.Headers.Contains("Content-Security-Policy"));
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task OnlyHtmlIsToldNotToBeStored()
    {
        await using var app = await StartMiddleware();
        var client = app.GetTestClient();

        Assert.Contains("no-store", (await client.GetAsync("/page")).Headers.CacheControl?.ToString());
        Assert.Null((await client.GetAsync("/json")).Headers.CacheControl);
        Assert.Null((await client.GetAsync("/style.css")).Headers.CacheControl);
    }

    [Fact]
    public async Task APageThatSetItsOwnCaching_KeepsIt()
    {
        await using var app = await StartMiddleware();

        var response = await app.GetTestClient().GetAsync("/cached-page");

        Assert.Equal("public, max-age=60", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task TheOriginInThePolicy_HasNoPathOrTrailingSlash()
    {
        await using var app = await StartMiddleware(spaOrigin: "https://app.example.com");

        var policy = Policy(await app.GetTestClient().GetAsync("/page"));

        Assert.Contains("form-action 'self' https://app.example.com;", policy);
    }

    private static string Policy(HttpResponseMessage response) =>
        Assert.Single(response.Headers.GetValues("Content-Security-Policy"));

    private static async Task<WebApplication> StartMiddleware(string spaOrigin = "https://app.test")
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var app = builder.Build();
        app.UseSecurityHeaders(spaOrigin);

        app.MapGet("/swagger/index.html", () => Results.Content("<html></html>", "text/html"));
        app.MapGet("/page", () => Results.Content("<html></html>", "text/html"));
        app.MapGet("/json", () => Results.Json(new { }));
        app.MapGet("/style.css", () => Results.Content("body{}", "text/css"));
        app.MapGet("/cached-page", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "public, max-age=60";
            return Results.Content("<html></html>", "text/html");
        });

        await app.StartAsync();
        return app;
    }

    [GeneratedRegex(@"<script(?![^>]*\bsrc=)[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex InlineScript();

    [GeneratedRegex(@"\sstyle\s*=", RegexOptions.IgnoreCase)]
    private static partial Regex StyleAttribute();

    [GeneratedRegex(@"\son[a-z]+\s*=", RegexOptions.IgnoreCase)]
    private static partial Regex EventHandlerAttribute();

    [GeneratedRegex(@"<link[^>]*rel=""stylesheet""[^>]*href=""([^""]+)""", RegexOptions.IgnoreCase)]
    private static partial Regex Stylesheet();

    [GeneratedRegex(@"<script[^>]*src=""([^""]+)""", RegexOptions.IgnoreCase)]
    private static partial Regex Script();

    [GeneratedRegex(@"<form[^>]*>(.*?)</form>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex Form();
}
