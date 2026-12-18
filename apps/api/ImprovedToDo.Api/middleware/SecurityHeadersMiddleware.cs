using Microsoft.Net.Http.Headers;

/// <summary>
/// Headers that tell the browser what a response may do. The sign-in pages are the
/// main reason: without these another site could put one in a frame and trick
/// someone into typing their password into it.
/// </summary>
public static class SecurityHeadersExtensions
{
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app, string spaOrigin)
    {
        // Nothing may load, run or be framed, except the pages' own stylesheet and script.
        // form-action has the app too: signing in ends by sending the browser there, and
        // Chrome counts the redirects that follow a form being sent.
        var policy = string.Join("; ",
            "default-src 'none'",
            "style-src 'self'",
            "script-src 'self'",
            $"form-action 'self' {spaOrigin}",
            "frame-ancestors 'none'",
            "base-uri 'none'");

        return app.Use((context, next) =>
        {
            var headers = context.Response.Headers;
            headers.XContentTypeOptions = "nosniff";
            // The links in emails have a token in them, which mustn't go to wherever a page links.
            headers["Referrer-Policy"] = "no-referrer";

            // Swagger's page runs inline script, and is only there in Development.
            if (!context.Request.Path.StartsWithSegments("/swagger"))
                headers.ContentSecurityPolicy = policy;

            context.Response.OnStarting(() =>
            {
                // Pages with a form or a link that works once, which mustn't be kept or shown again by Back.
                if (context.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true
                    && !headers.ContainsKey(HeaderNames.CacheControl))
                {
                    headers.CacheControl = "no-store";
                }

                return Task.CompletedTask;
            });

            return next(context);
        });
    }
}
