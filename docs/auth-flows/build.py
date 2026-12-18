from html import escape
from seq import sequence, wrap

# ---------- sequence figures ----------

signup = sequence("signup", [
    ("p", "Person", "browser"),
    ("pg", "Sign-up page", "on the API"),
    ("db", "Database", "Postgres"),
    ("ml", "Email", "queued, then SMTP"),
], [
    ("msg", "p", "pg", "POST /register\nemail, password, name", ""),
    ("note", ["pg"], "Rate limit: 10 sign-ups an hour per address.", "guard"),
    ("note", ["pg", "db"], "Password rules are checked first, so a weak password is refused the same way for every address.", "guard"),
    ("msg", "pg", "db", "Is the email already registered?", ""),
    ("note", ["pg", "db"], "New: create the account with EmailConfirmed = false. Already registered: hash the password anyway, so both take the same time.", "guard"),
    ("msg", "pg", "ml", "Queue the email (3 an hour per address)", ""),
    ("msg", "pg", "p", "The same \"check your email\" page either way", "dash"),
    ("phase", "Later, from the inbox"),
    ("msg", "ml", "p", "New: link to confirm, good for 24 hours.\nAlready registered: \"you already have an account\"", "dash"),
    ("msg", "p", "pg", "GET /confirm-email?userId&token", ""),
    ("msg", "pg", "db", "EmailConfirmed = true", ""),
    ("msg", "pg", "p", "Confirmed. Link to sign in", "dash"),
], col=210, aria="Sign-up: the same answer for a new and an existing address, with the difference sent by email")

signin = sequence("signin", [
    ("app", "App", "React, on Vercel"),
    ("az", "/connect/authorize", "OpenIddict"),
    ("lg", "/login", "sign-in page"),
    ("tk", "/connect/token", "OpenIddict"),
    ("db", "Database", "users, sessions"),
], [
    ("phase", "1 · The app starts signing in"),
    ("msg", "app", "az", "Browser goes to /connect/authorize\nclient id, PKCE challenge, state", ""),
    ("msg", "az", "lg", "No login cookie, so redirect to /login", ""),
    ("phase", "2 · Password"),
    ("note", ["lg"], "Throttle before checking anything.", "guard"),
    ("note", ["lg", "tk", "db"], "5 tries per 15 minutes on one email from one address, 30 from one address, 50 an hour on one email. A browser that signed in to the account before has its own count of 5.", "guard"),
    ("msg", "lg", "db", "Find the user, check the password\n(an unknown email takes the same work)", ""),
    ("note", ["lg", "tk", "db"], "Password right but email not confirmed: refused, with a link to send the confirmation again. This is only said once the password is right.", "guard"),
    ("msg", "lg", "db", "Start a session: a new OpenIddict authorization\n(24 hours, or 30 days with Remember me)", ""),
    ("msg", "lg", "az", "Set the login cookie, redirect back.\nThe cookie carries the session id and its end time", ""),
    ("phase", "3 · Code, then tokens"),
    ("note", ["az", "lg", "tk"], "Every request with the cookie is checked: the user's security stamp is unchanged and the session is still valid.", "guard"),
    ("msg", "az", "app", "Redirect to /auth/callback?code&state\nThe code belongs to the session", "dash"),
    ("msg", "app", "tk", "POST /connect/token\ncode, PKCE verifier", ""),
    ("msg", "tk", "db", "Session valid? Stamp unchanged? Time left?", ""),
    ("msg", "tk", "app", "Access token (30 minutes)\nRefresh token (to the session's end)", "dash"),
    ("note", ["app"], "Kept in localStorage.", ""),
], col=220, aria="Sign-in: authorization code flow with PKCE, a throttled password check, an email-confirmed gate and a session created before the tokens")

use = sequence("use", [
    ("app", "App", "React, on Vercel"),
    ("api", "App endpoints", "/tasks, /lists, ..."),
    ("tk", "/connect/token", "OpenIddict"),
    ("db", "Database", "users, sessions, tokens"),
], [
    ("msg", "app", "api", "GET /tasks\nAuthorization: Bearer token", ""),
    ("msg", "api", "db", "Every request: session valid, token not revoked,\nstamp matches, time left?", ""),
    ("msg", "api", "app", "200 and the data", "dash"),
    ("phase", "The access token runs out (30 minutes), so the app renews it"),
    ("msg", "app", "tk", "POST /connect/token\ngrant_type=refresh_token", ""),
    ("msg", "tk", "db", "Same checks as at sign-in", ""),
    ("msg", "tk", "app", "New access token and a new refresh token.\nThe old refresh token is used up", "dash"),
    ("phase", "Or the session has ended"),
    ("msg", "tk", "app", "400 invalid_grant", "dash"),
    ("note", ["app", "api"], "The app clears its tokens. The page stays up, so nothing on it is lost, and says \"Your session has ended\" with a Sign in button.", ""),
], col=235, aria="Using the API with a bearer token, renewing it with the refresh token, and what happens when the session has ended")

logout = sequence("logout", [
    ("app", "App", "this tab"),
    ("oi", "/connect/*", "OpenIddict"),
    ("db", "Database", "sessions"),
    ("tabs", "Other tabs", "same browser"),
], [
    ("msg", "app", "oi", "POST /connect/revoke\nthe refresh token (not waited for)", ""),
    ("msg", "oi", "db", "End the whole session", ""),
    ("note", ["oi", "db"], "Revoking the refresh token ends the session, not just that token. The login cookie and the access token fail their next check too.", "guard"),
    ("note", ["app"], "Clears the tokens from localStorage.", ""),
    ("msg", "app", "tabs", "Writes signed_out_at to localStorage", ""),
    ("note", ["tabs"], "Each tab hears it and reloads, so no tasks stay on screen.", ""),
    ("msg", "app", "oi", "Browser goes to /connect/logout\npost_logout_redirect_uri", ""),
    ("msg", "oi", "db", "End the session of the login cookie", ""),
    ("msg", "oi", "app", "Remove the cookie, redirect to /logout-page", "dash"),
], col=235, aria="Logging out: the refresh token is revoked first, which ends the session, then the browser visits the logout endpoint to remove the login cookie")

reset = sequence("reset", [
    ("p", "Person", "browser"),
    ("pg", "Reset pages", "on the API"),
    ("db", "Database", "Postgres"),
    ("ml", "Email", "queued, then SMTP"),
], [
    ("msg", "p", "pg", "POST /forgot-password\nemail", ""),
    ("note", ["pg"], "10 requests an hour per address.", "guard"),
    ("msg", "pg", "db", "Find the account", ""),
    ("note", ["pg", "db"], "Unknown email: nothing is sent. Confirmed account: a reset link. Unconfirmed: a confirmation link instead. At most 3 emails an hour per address, from anywhere.", "guard"),
    ("msg", "pg", "p", "The same answer whatever the email", "dash"),
    ("phase", "From the inbox"),
    ("msg", "ml", "p", "Reset link, good for 1 hour and one use", "dash"),
    ("msg", "p", "pg", "GET /reset-password?userId&token", ""),
    ("msg", "pg", "p", "The form. Opening the link doesn't use it up", "dash"),
    ("msg", "p", "pg", "POST the new password", ""),
    ("msg", "pg", "db", "Check the link, check the password rules,\nsave it, change the security stamp,\nmark the email confirmed", ""),
    ("note", ["pg", "db", "ml"], "A weak password is refused and the link still works. Once saved, the changed stamp ends every session: login cookies, refresh tokens and access tokens all fail their next check, and so does the link.", "guard"),
    ("msg", "pg", "p", "Password changed. Link to sign in", "dash"),
], col=210, aria="Forgotten password: a generic answer, a one-hour single-use link, and a changed security stamp that ends every session")

# ---------- hand-laid-out figures ----------

def box(x, y, w, h, title, lines, cls="box", tone=""):
    out = [f'<rect class="{cls}{(" " + tone) if tone else ""}" x="{x}" y="{y}" width="{w}" height="{h}" rx="6"/>']
    out.append(f'<text class="box-t" x="{x + 14}" y="{y + 22}">{escape(title)}</text>')
    ty = y + 42
    for line in lines:
        for l in wrap(line, w - 28):
            out.append(f'<text class="box-s" x="{x + 14}" y="{ty}">{escape(l)}</text>')
            ty += 15
        ty += 5
    return "\n".join(out)

def arrow(x1, y1, x2, y2, label=None, fig="arch", dash=False, lab_dy=-8):
    cls = "arrow dash" if dash else "arrow"
    out = [f'<line class="{cls}" x1="{x1}" y1="{y1}" x2="{x2 + (-6 if x2 > x1 else 6)}" y2="{y2}" marker-end="url(#head-{fig})"/>']
    if label:
        lines = label.split("|")
        for i, line in enumerate(lines):
            out.append(f'<text class="lab" x="{(x1 + x2) / 2}" y="{y1 + lab_dy - (len(lines) - 1 - i) * 15}" text-anchor="middle">{escape(line)}</text>')
    return "\n".join(out)

arch = f'''<svg viewBox="0 0 1100 548" role="img" aria-label="The parts: the React app and the browser's cookies, the API's pages, OpenIddict endpoints and app endpoints, the email queue, Postgres and the mail server" xmlns="http://www.w3.org/2000/svg">
<defs><marker id="head-arch" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="currentColor"/></marker></defs>
<rect class="group" x="12" y="30" width="268" height="500" rx="8"/>
<text class="group-t" x="26" y="52">Browser</text>
<rect class="group" x="400" y="30" width="360" height="500" rx="8"/>
<text class="group-t" x="414" y="52">API  (ASP.NET Core, Azure App Service)</text>
{box(32, 70, 228, 310, "App", ["React, served by Vercel.", "Never sees a password: it sends the browser to the API's pages to sign in.", "Calls the API with the access token."])}
{box(48, 276, 196, 88, "localStorage", ["access, refresh and", "id tokens"], "box inner")}
{box(32, 400, 228, 116, "Cookies for the API", ["login cookie: session id and end time", "known-browser cookie", "anti-forgery cookie"])}
{box(440, 70, 280, 112, "Pages", ["/login /register /forgot-password /reset-password /confirm-email /resend-confirmation"])}
{box(440, 202, 280, 100, "OpenIddict", ["/connect/authorize /connect/token /connect/revoke /connect/logout"])}
{box(440, 322, 280, 80, "App endpoints", ["/tasks /lists /settings /profile", "bearer token required"])}
{box(440, 422, 280, 68, "Email queue", ["sent by SMTP (Log in Development)"])}
<polyline class="arrow" points="440,150 424,150 424,456 440,456" fill="none" marker-end="url(#head-arch)"/>
{box(880, 70, 200, 310, "Postgres", ["Users: password hash, security stamp, EmailConfirmed", "OpenIddict authorizations. Each one is a session", "OpenIddict tokens"])}
{box(880, 422, 200, 68, "Mail server", ["any SMTP service"])}
{arrow(260, 124, 440, 124, "sends the browser to|sign in or reset")}
{arrow(260, 252, 440, 252, "authorize, token,|revoke, logout")}
{arrow(260, 345, 440, 345, "Bearer access token")}
{arrow(720, 124, 880, 124, "accounts")}
{arrow(720, 252, 880, 252, "sessions, tokens")}
{arrow(720, 345, 880, 345, "session check|on every request")}
{arrow(720, 456, 880, 456, "SMTP")}
</svg>'''

# one session and what touches it
sess = f'''<svg viewBox="0 0 1100 420" role="img" aria-label="Four things end a session: logging out, time running out, a security stamp change and a revoked refresh token. The session is one database row that the login cookie, refresh token and access token all point to" xmlns="http://www.w3.org/2000/svg">
<defs><marker id="head-sess" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="currentColor"/></marker></defs>
{box(16, 40, 290, 74, "Log out", ["The refresh token is revoked, then /connect/logout"], "box", "guard")}
{box(16, 138, 290, 74, "Time runs out", ["24 hours, or 30 days with Remember me"], "box", "guard")}
{box(16, 236, 290, 74, "Password reset or email change", ["The user's security stamp changes"], "box", "guard")}
{box(16, 334, 290, 74, "A refresh token used twice", ["Treated as stolen: OpenIddict revokes that token and all related tokens"], "box", "guard")}
{box(405, 130, 290, 150, "The session", ["One OpenIddict authorization row, made at sign-in.", "Every check looks it up, by the id each of the three things below carries."], "box", "core")}
{box(800, 40, 284, 90, "Login cookie", ["Fails its next request. Also expires by itself at the session's end"])}
{box(800, 165, 284, 90, "Refresh token", ["Refused at /connect/token. Its lifetime is the time the session has left"])}
{box(800, 290, 284, 90, "Access token", ["Refused by the API on its next request, though it has up to 30 minutes of its own"])}
<line class="arrow" x1="306" y1="77" x2="399" y2="170" marker-end="url(#head-sess)"/>
<line class="arrow" x1="306" y1="175" x2="399" y2="195" marker-end="url(#head-sess)"/>
<line class="arrow" x1="306" y1="273" x2="399" y2="235" marker-end="url(#head-sess)"/>
<line class="arrow" x1="306" y1="371" x2="399" y2="260" marker-end="url(#head-sess)"/>
<line class="arrow" x1="695" y1="170" x2="794" y2="90" marker-end="url(#head-sess)"/>
<line class="arrow" x1="695" y1="205" x2="794" y2="210" marker-end="url(#head-sess)"/>
<line class="arrow" x1="695" y1="240" x2="794" y2="330" marker-end="url(#head-sess)"/>
<text class="group-t" x="16" y="24">Ways a session ends</text>
<text class="group-t" x="405" y="112">What it is</text>
<text class="group-t" x="800" y="24">What stops working</text>
</svg>'''

# ---------- page ----------

def fig(num, title, caption, svg, width=1000):
    return f'''<figure id="fig-{num}">
<div class="scroll"><div class="canvas" style="min-width:{width}px">{svg}</div></div>
<figcaption>{caption}</figcaption>
</figure>'''

page = open("template.html").read()
page = (page
    .replace("{{ARCH}}", fig(1, "", "The parts and what they hold. Passwords and cookies stay between the browser and the API's pages. The app only ever holds tokens.", arch, 900))
    .replace("{{SIGNUP}}", fig(2, "", "Sign-up and confirmation. Whether or not the address already has an account, the person at the keyboard sees the same page. The difference goes to the inbox.", signup, 720))
    .replace("{{SIGNIN}}", fig(3, "", "Signing in. The password is checked on the API's own page, a session is created, and only then do the code and tokens follow.", signin, 900))
    .replace("{{USE}}", fig(4, "", "Using the API and renewing tokens. Each call is checked against the session, so ending the session stops calls that still hold an unexpired token.", use, 860))
    .replace("{{LOGOUT}}", fig(5, "", "Logging out. The server-side session is ended first, so even a copy of the tokens or the cookie stops working.", logout, 860))
    .replace("{{RESET}}", fig(6, "", "Forgotten password. The answer never reveals whether the address has an account, and a successful reset ends every session.", reset, 720))
    .replace("{{SESSION}}", fig(7, "", "What ends a session, and what stops working when it ends.", sess, 900)))
open("index.html", "w").write(page)
print("written", len(page))
