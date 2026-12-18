## theweek.today
A To Do App based on Microsoft's To Do and adding more features since Microsoft has seemingly stopped feature development of the app

I personally like the idea of setting tasks for the day or week and not needing to micromanage every minute of the day like other to do apps
Ideally the app sets tasks for the week, lets you see these tasks and lets you choose which one you want to work on today.
# The Day
A To Do App based on Microsoft's To Do and adding more features since Microsoft has seemingly stopped feature development of the app

I personally like the idea of setting tasks for the day or week and not needing to micromanage every minute of the day like other to do apps

This will be a webapp with plans for conversion to phone/desktop app and will use the following tech stack

**Frontend**
- Vite
- React Typescript
- Yarn
- Tailwind
- Daisy UI

**Backend**
- ASP.NET Core 9
- ASP.NET Identity
- OppenIddict
- Postgres SQL DB
- SQLite (For local storage in app)

**Hosting**
- Azure App Service (Backend)
- Vercel (Frontend)

## Environment configuration

### Local development

The frontend and API use HTTPS locally so the complete authentication flow can
be tested. Generate and trust the shared development certificate once:

```bash
mkdir -p ~/.aspnet/https
dotnet dev-certs https --trust \
  -ep ~/.aspnet/https/improvedtodo.pem \
  --format PEM --no-password
```

The Vite certificate paths default to the files above. Override them when
needed with `DEV_HTTPS_CERT` and `DEV_HTTPS_KEY`. Copy the API development
settings example to `appsettings.Development.json`, add the local database
password, then start the applications with:

```bash
dotnet run --project apps/api/ImprovedToDo.Api --launch-profile https
npm run dev --workspace apps/web
```

The local URLs are `https://localhost:7170` for the API and
`https://localhost:5173` for the frontend.

### Testing sign-up, confirmation and password reset locally

In Development, `Email:Provider` defaults to `Log`: nothing is sent, and each
email is written to the API's console, with its link, in place of an inbox.
Create an account at `https://localhost:7170/register`, find the
`Email to ...` entry in the console, and open the link in it. Password reset
works the same from `/forgot-password`. Nothing else needs setting up.

To see the emails as they'd look in an inbox, run a local mail catcher such as
[Mailpit](https://mailpit.axllent.org), which accepts any mail and shows it in a
web page at `http://localhost:8025`, and point the API at it in
`appsettings.Development.json`:

```bash
docker run -d --name mailpit -p 8025:8025 -p 1025:1025 axllent/mailpit
```

```json
"Email": {
  "Provider": "Smtp",
  "From": "no-reply@theweek.test",
  "Smtp": { "Host": "localhost", "Port": 1025, "UseTls": false }
}
```

### Production

Vite only uses certificate files for its development server. `vite build`
produces static assets without reading a certificate; Vercel terminates HTTPS
for the frontend and Azure App Service terminates HTTPS for the API.

Configure these Vercel environment variables before building the frontend:

```text
VITE_API_URL=https://api.example.com
VITE_CLIENT_ID=react-client
VITE_SPA_URL=https://app.example.com
```

Configure the matching Azure App Service settings for the API:

```text
ApplicationUrls__Api=https://api.example.com
ApplicationUrls__Spa=https://app.example.com
```

The API uses these values for CORS and for the OpenIddict redirect and logout
URI registrations. Replace the example domains with the actual deployment
domains. Configure the database connection separately as
`ConnectionStrings__DefaultConnection`; do not commit it.

#### Settings and publishing

`dotnet publish` leaves out every `appsettings*.json`, as they are each
machine's own and can hold passwords, so a host gets all of its settings from
its environment. Besides those above and below, set this, as without a settings
file .NET logs every request and SQL statement:

```text
Logging__LogLevel__Default=Warning
```

A publish fails if its folder still has a settings file from an earlier one.
Empty the folder and publish again. This only protects `dotnet publish`: never
deploy by zipping the project's folder, which has the settings files in it.

#### HTTPS behind Azure's proxy

On App Service for Linux, and in containers, HTTPS ends at Azure's proxy and the
API receives plain HTTP. Add this setting, or every login fails with "This
server only accepts HTTPS requests":

```text
ASPNETCORE_FORWARDEDHEADERS_ENABLED=true
```

The API then believes the scheme and client address that whoever connects to it
reports, so only use the setting where the API can't be reached except through
the proxy.

#### Data Protection keys

The login cookie, the anti-forgery tokens, the cookie that recognises a browser
and the links in emails are all signed with keys that the API keeps in a
folder. Outside Development the API won't start without one:

```text
DataProtection__KeysPath=/home/dataprotection-keys
```

On App Service for Linux, `/home` is storage that survives restarts and deploys
and is shared by every instance, which is what the keys need. (It stops being so
if `WEBSITES_ENABLE_APP_SERVICE_STORAGE` is `false`, as it is by default for
custom containers. Mount storage there and point the setting at it instead.)
The API checks it can write to the folder as it starts.

Losing the folder signs everyone out and makes every emailed link stop working.
The keys are stored as plain files, so anyone who can open the app's files can
read them. Storing them in Azure Blob Storage and encrypting them with a Key
Vault key is the stronger setup, and needs the packages under
[Azure packages](#azure-packages-for-later).

#### Email

The API emails a link to confirm an address when someone signs up, and a link
to choose a new password. Outside Development `Email:Provider` must be `Smtp`
and the API won't start without it. `Log` is refused there, as it would only
write the emails to a log that no one reads.

```text
Email__Provider=Smtp
Email__From=no-reply@example.com
Email__Smtp__Host=smtp.example.com
Email__Smtp__Port=587
Email__Smtp__Username=<user>
Email__Smtp__Password=<password>
```

Any SMTP service works, including Azure Communication Services' SMTP endpoint
(`smtp.azurecomm.net`, port 587; its documentation covers making the SMTP
credentials). `From` must be an address the service is allowed to send from.
Keep the password in a Key Vault reference.
A message that can't be sent is logged as an error, naming its subject and not
its address.

The links in emails are made from `ApplicationUrls__Api`, never from the
request, so it has to be the address people can reach.

Confirmation links last 24 hours and reset links 1 hour. Both are signed with
the API's Data Protection keys, so a restart that loses those keys makes every
link already sent stop working.

#### Token certificates

Outside Development the API signs and encrypts its tokens with two certificates
of its own, and won't start without them. They are unrelated to HTTPS. Make them
once, somewhere outside the repository:

```bash
umask 077
mkdir -p ~/theweek-certificates && cd ~/theweek-certificates
export CERT_PASSWORD="$(openssl rand -hex 24)"

openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 730 \
  -subj "/CN=theweek.today token signing" \
  -addext "keyUsage=critical,digitalSignature" \
  -keyout signing.key -out signing.crt
openssl pkcs12 -export -inkey signing.key -in signing.crt \
  -passout env:CERT_PASSWORD -out signing.pfx
openssl base64 -A -in signing.pfx -out signing.txt

openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 730 \
  -subj "/CN=theweek.today token encryption" \
  -addext "keyUsage=critical,keyEncipherment" \
  -keyout encryption.key -out encryption.crt
openssl pkcs12 -export -inkey encryption.key -in encryption.crt \
  -passout env:CERT_PASSWORD -out encryption.pfx
openssl base64 -A -in encryption.pfx -out encryption.txt

printf '%s' "$CERT_PASSWORD" > password.txt
```

Set these as Azure App Service settings, or as Key Vault references:

```text
OpenIddict__SigningCertificate__Base64=<contents of signing.txt>
OpenIddict__SigningCertificate__Password=<contents of password.txt>
OpenIddict__EncryptionCertificate__Base64=<contents of encryption.txt>
OpenIddict__EncryptionCertificate__Password=<contents of password.txt>
```

Every instance needs the same two certificates. Keep the files somewhere safe,
then delete the local copies, and never commit them or their password. They last
two years, and the API refuses to start once either has expired, so replace them
before then. Replacing them makes everyone sign in again.

#### The development account

`admin@test.com` is created only in Development, as its password is public.
Earlier versions created it in every environment, so check each hosted database
that one of those versions has run against:

```sql
SELECT "Id", "Email", "CreatedAt" FROM "AspNetUsers"
WHERE "NormalizedEmail" = 'ADMIN@TEST.COM';
```

If it is there, this removes it, its sessions and **all of its tasks and
lists**. Back up the database first. The API refuses the account's tokens as
soon as it's gone.

```sql
BEGIN;
DELETE FROM "OpenIddictTokens" WHERE "Subject" IN
  (SELECT "Id" FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM');
DELETE FROM "OpenIddictAuthorizations" WHERE "Subject" IN
  (SELECT "Id" FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM');
DELETE FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM';
COMMIT;
```

## First deployment checklist

Everything that has to be done by hand before and after the first deploy, in
order. Each step says where the details are.

**Before deploying**

- [ ] **Choose the two addresses**, for example `https://api.example.com` and
      `https://app.example.com`. Several settings below must agree on them.
- [ ] **Make the token certificates** and keep the files somewhere safe
      ([Token certificates](#token-certificates)). They expire in two years.
- [ ] **Create the Postgres database** and keep its connection string. The API
      applies its migrations when it starts.
- [ ] **Set up email.** Pick an SMTP service and a `From` address it may send
      from ([Email](#email)). Without it the API won't start.
- [ ] **Put the real API address in `apps/web/vercel.json`**, in the
      `connect-src` of the policy, replacing `https://api.example.com`. The
      build fails on Vercel if it doesn't match `VITE_API_URL`
      ([Security headers](#security-headers)).
- [ ] **Set the Vercel environment variables**: `VITE_API_URL`, `VITE_CLIENT_ID`
      (`react-client`) and `VITE_SPA_URL` ([Production](#production)).
- [ ] **Set the Azure App Service settings.** All of these, as the API has no
      settings file when published:

      ```text
      ApplicationUrls__Api=https://api.example.com
      ApplicationUrls__Spa=https://app.example.com
      ConnectionStrings__DefaultConnection=<connection string>
      ASPNETCORE_FORWARDEDHEADERS_ENABLED=true
      Logging__LogLevel__Default=Warning
      DataProtection__KeysPath=/home/dataprotection-keys
      Email__Provider=Smtp
      Email__From=<address>
      Email__Smtp__Host=<host>
      Email__Smtp__Port=587
      Email__Smtp__Username=<user>
      Email__Smtp__Password=<password>
      OpenIddict__SigningCertificate__Base64=<signing.txt>
      OpenIddict__SigningCertificate__Password=<password>
      OpenIddict__EncryptionCertificate__Base64=<encryption.txt>
      OpenIddict__EncryptionCertificate__Password=<password>
      ```

      Keep the secrets (the connection string, the passwords and the
      certificates) as Key Vault references.
- [ ] **Check the App Service keeps `/home`** between restarts. It does unless
      it is a custom container ([Data Protection keys](#data-protection-keys)).
- [ ] **Deploy with `dotnet publish` into an empty folder**, never by zipping the
      project ([Settings and publishing](#settings-and-publishing)).
- [ ] **Check a hosted database that an older version has run against** for the
      `admin@test.com` account ([The development account](#the-development-account)).
      Accounts made before email confirmation was added can't sign in until they
      confirm. They can use `/resend-confirmation`.
- [ ] **Rotate the database password** that is in your local `appsettings.json`,
      if that file or its contents were ever shared.

**After deploying**

- [ ] **Sign up with a real address** at `<api>/register`, open the link in the
      email, and sign in through the app. This checks email, the certificates,
      CORS and the redirects together.
- [ ] **Try "Forgot your password?"** and sign in with the new password.
- [ ] **Sign in again after restarting the App Service.** It should keep you
      signed in; if not, the Data Protection keys aren't being kept.
- [ ] **Open the app in a browser with the developer tools' console open** and use
      it: add and drag tasks, open each page. The Content-Security-Policy is
      enforced, so anything it blocks is reported there. If the drag-and-drop or
      animations break, the policy in `vercel.json` needs loosening for them.
- [ ] **Open a direct link**, such as `<app>/auth/callback`, in a new tab. It
      should load the app, not a 404.
- [ ] **Check the headers** with `curl -I <api>/login` (`Content-Security-Policy`
      with `frame-ancestors 'none'`, and `Strict-Transport-Security`) and
      `curl -I <app>` (the policy, and Vercel's own HSTS).
- [ ] **Raise the API's HSTS** past 30 days in `Program.cs` once all of this has
      worked for a while.
- [ ] **Put a reminder in your calendar** to replace the token certificates before
      they expire in two years.
- [ ] **Work through "Still open before launch" below.** It was written while the
      app was still being built, so check each item against the code first.

### Still open before launch

Found in a review of the sign-in flows. None of it is done yet.

- [ ] **Email deliverability.** Set up SPF, DKIM and DMARC for the domain in
      `Email__From`. Then send a real confirmation to a Gmail and an Outlook
      address and check it doesn't land in spam. Accounts can't sign in until
      they confirm, so a confirmation email that goes to spam loses a sign-up.
- [ ] **Don't put a CDN, Front Door or any second proxy in front of the API
      without changing how the client address is found.** The sign-in limits
      count by client address. Behind another proxy every user could look like
      one address, and the limit of 30 attempts in 15 minutes would then lock
      everyone out together. App Service on its own is fine
      ([HTTPS behind Azure's proxy](#https-behind-azures-proxy)).
- [ ] **Remove the leftovers from development:**
  - The `swagger` OAuth client is still registered in every environment, though
    Swagger itself only runs in Development (`OpenIddictSeeder.cs`). Register it
    only in Development.
  - A `/secure` endpoint that returns the caller's claims, in `AuthModule.cs`.
  - `AuthService.LoginAsync` and the `LoginRequest` it takes, which nothing uses.
- [ ] **Make the login cookie `Secure` always**, set in `Program.cs`. It is
      currently `Secure` only when the request is seen as HTTPS, which relies on
      the forwarded-headers setting being right.
- [ ] **Consider protecting logout against other sites.** `POST /logout` and
      `GET /connect/logout` can be triggered from another site. It only signs
      someone out, so the risk is low.

### Also worth doing before deploying

Found in a review of what a first deployment needs, beyond the sign-in flows.

- [ ] **Rehearse in staging first.** Vercel preview deployments can't sign in, so
      a real rehearsal needs a second API (an App Service slot or another App
      Service), its own database, and its own app and API addresses. It catches
      the mistakes a first deploy is most likely to have: wrong URLs, CORS,
      certificates, Data Protection keys and email.
- [ ] **Pick an App Service plan with Always On and a custom-domain certificate.**
      The free and shared tiers have neither. Use one instance: the sign-in
      limits and the email queue are in memory, so an idle restart resets them and
      more instances multiply them.
- [ ] **Look after the database.** Turn on automated backups and restore one once
      to see that it works. Require SSL in the connection string. The API applies
      its migrations as it starts, so its database user needs rights to change the
      schema. Migrations only go forward, and swapping slots doesn't undo one, so
      keep each one compatible with the version before it.
- [ ] **Decide what users are told, and who they ask.** The app collects names and
      email addresses and has no privacy policy, terms or contact address. There is
      no way to delete an account or an admin page, so a deletion request, or a user
      locked out of their account, is handled by hand in the database. Write down
      those steps, and set a support address, with a `Reply-To` on the emails.
- [ ] **Watch it.** `/` returns "Server running", which App Service can use as its
      health check. Add an uptime alert and one for server errors, and decide where
      logs go and for how long (see [Azure packages](#azure-packages-for-later)).
- [ ] **Let App Service read Key Vault.** Key Vault references only work once the
      App Service has a managed identity with permission to read the secrets.
- [ ] **Point the Vercel project at `apps/web`.** The first build has to install the
      whole workspace, as the app imports `@todo/contracts` from `packages/`, so
      check its log runs `yarn install` for the repository.
- [ ] **Deploy from `main`,** after merging the branch, and the API before the app.
- [ ] **Tidy the front door.** The tab icon is still the Vite logo, and there is no
      social-share image or `robots.txt`.

### Soon after launch

- [ ] **Clean up tables that only grow.** A session is a permanent OpenIddict
      authorization, which OpenIddict's own pruning never removes, so every
      sign-in leaves a row and its tokens behind. Accounts that never confirm
      their email also stay forever. A scheduled job should remove ended sessions
      and old unconfirmed accounts.
- [ ] **Alert on failed emails.** A send that fails is logged as an error and
      dropped, with no retry, and the queue is in memory, so a restart loses what
      is waiting. Alert on the log line "Sending the email ... failed".
- [ ] **Account management.** There is no change of email, no way to delete an
      account and no second factor. A password can be changed while signed in, from
      the profile page, or reset if it's forgotten.

### Good to know

- **Vercel preview deployments can't sign in.** The API registers one exact
  redirect address, the production app's. A staging environment needs its own API
  instance with its own `ApplicationUrls__Spa`.
- **The sign-in and email limits are counted in memory.** They reset on every
  restart and slot swap and multiply across instances. That is fine on one
  instance ([Sign-in and sign-up limits](#sign-in-and-sign-up-limits)).
- **Links in emails have a token in the URL.** Don't turn on verbose HTTP logging
  of query strings on the API, or those tokens end up in the logs. They are
  single-use or short-lived, but there is no need to keep them.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to `main`.
It has two jobs, which run side by side:

- **API tests:** `dotnet test` on the test project, which includes the tests that
  run a real `dotnet publish`. It uses the SDK `global.json` asks for.
- **Web tests and build:** `yarn install --immutable`, then `yarn test`, then
  `yarn build`, which checks `vercel.json` first and then type-checks and builds.
  The build uses the placeholder addresses `vercel.json` starts with, so that
  check has something to match.

It deploys nothing and has no secrets. To stop a failing change reaching `main`,
require both jobs to pass in the repository's settings: Branches, then a branch
protection rule for `main`, with "Require status checks to pass".

Lint isn't run, as `yarn lint` has an error that was there before CI was added
(in `authContext.tsx`, which exports both a component and a hook). Fix it, and
then add `yarn lint` to the web job.

`.github/dependabot.yml` asks GitHub for a weekly pull request of out-of-date
NuGet and npm dependencies and of the actions CI uses. Each runs through the same
checks.

The workflow runs on Linux, which is case-sensitive, as App Service for Linux
is. If it fails on something like a file name's capitals that works on a Mac, that
is a deployment bug found early.

## Security headers

**API.** Every response says not to sniff its content type and not to send its
address on as a referrer, since reset links carry a token. The sign-in, sign-up
and password pages also send a `Content-Security-Policy` that forbids framing
them (`frame-ancestors 'none'`) and allows nothing but their own stylesheet and
script, so they can't hold inline styles or scripts: use `wwwroot/auth.css`
and a file in `wwwroot` instead. A test fails if one does. They also say not to be
stored. Outside Development the API sends `Strict-Transport-Security` for 30
days, without `includeSubDomains` or `preload`, which are hard to take back.
Raise it in `Program.cs` once the deployment has been working for a while.

`form-action` includes `ApplicationUrls__Spa` on purpose: signing in ends with a
redirect to the app, and Chrome counts the redirects after a form is sent.

**Frontend.** `apps/web/vercel.json` sends the app's headers and makes every path
serve `index.html`, without which `/auth/callback` is a 404 on Vercel. Its
policy lets the app talk only to itself and to the API:

```text
connect-src 'self' https://api.example.com
```

That address is a placeholder, as `vercel.json` can't read an environment
variable. Change it to the real API address, the same as `VITE_API_URL`.
`yarn build` runs `scripts/checkCsp.mjs` first and fails if the two differ, if
`VITE_API_URL` is missing or still the example address on Vercel, or if the file
has lost a header, the rewrite, or has loosened the policy. Styles may be inline,
as the drag-and-drop and animation libraries set some; scripts may not. Vercel
adds its own `Strict-Transport-Security` header, which is worth checking with
`curl -I` after the first deploy.

## Azure packages for later

Nothing in the API uses an Azure package today. Email goes by SMTP, the Data
Protection keys are on `/home`, and settings come from App Service's environment
(Key Vault references need no package). Each of these is added to the API
project, `apps/api/ImprovedToDo.Api/ImprovedToDo.Api.csproj`, with
`dotnet add apps/api/ImprovedToDo.Api package <name>`, and only if you take the
step beside it. Check each name and version on nuget.org first.

| Package | Add it if you... |
| --- | --- |
| `Azure.Extensions.AspNetCore.DataProtection.Blobs` | move the Data Protection keys from `/home` to Blob Storage (`PersistKeysToAzureBlobStorage` in `DataProtectionExtensions.cs`) |
| `Azure.Extensions.AspNetCore.DataProtection.Keys` | encrypt those keys with a Key Vault key (`ProtectKeysWithAzureKeyVault`) |
| `Azure.Identity` | let the app reach Blob Storage or Key Vault as its managed identity (`DefaultAzureCredential`). Needed by the two above |
| `Azure.Communication.Email` | send through Azure Communication Services' SDK instead of its SMTP endpoint, by adding a sender beside `SmtpEmailSender` and a provider name in `EmailExtensions.cs` |
| `Azure.Extensions.AspNetCore.Configuration.Secrets` | read Key Vault secrets in code, instead of through App Service's `@Microsoft.KeyVault(...)` references |
| `Azure.Monitor.OpenTelemetry.AspNetCore` | send logs, traces and metrics to Application Insights |

The frontend, on Vercel, needs none.

## Accounts and email

An account can't sign in until its email is confirmed. The sign-in page only
says so once the password is right, so it can't be used to find who has an
account. Signing up and asking for a password reset give the same answer whether
or not the address has an account: the owner is told by email. A reset ends
every session of the account, as the security stamp changes, and confirms the
address, as it was read from the email.

A signed-in user changes their password at `/change-password` on the API, which
the profile page links to. The app never handles a password, so this is a page of
the API, like signing in. It needs the login cookie (without it, the sign-in page
comes first and brings the user back), asks for the current password, and on
success ends every session, this one too, and emails the owner that it happened,
with a link to reset the password if it wasn't them. Guessing the current password
has the sign-in limits, and shares their counts, so the page can't be used to
guess more than signing in could.

| What is counted | Limit | What it's for |
| --- | --- | --- |
| Emails of one kind (confirmation, reset) to one address, from anywhere | 3 in an hour | Filling someone's inbox |
| Requests for a confirmation or reset email from one address | 10 in an hour | Using the API to send email in bulk |

These are counted in memory, as the sign-in limits are. Past the limit the
answer is unchanged and no email is sent.

## Sign-in and sign-up limits

| What is counted | Limit | What it's for |
| --- | --- | --- |
| Attempts on one email from one address | 5 in 15 minutes | Guessing one account's password |
| Attempts from one address, on any email | 30 in 15 minutes | Trying one password on many accounts |
| Attempts on one email, from any address | 50 in an hour | Guessing from many addresses |
| Attempts from a browser that has signed in to that account before, instead of the three above | 5 in 15 minutes | Keeping an attacker from locking the owner out |
| Sign-ups from one address, failed ones too | 10 in an hour | Making accounts in bulk |

An IPv6 address counts as its /64. A sign-in is counted before its password is
checked and given back if it was right. Identity's lockout isn't used, as it
counts afterwards: in testing it let all of 500 simultaneous guesses through.

A correct sign-in gives the browser an encrypted cookie for that account,
which lasts a year and is renewed by each sign-in. It only chooses which limit
applies, and never signs anyone in. It stops counting when the password or email
changes, through the account's security stamp. A browser keeps the latest ten
accounts' cookies.

The sign-in limits are in `LoginThrottle.cs`, the cookie in `KnownBrowsers.cs`,
and the sign-up limit in `Program.cs`.

### Known trade-offs

These were accepted in December 2026, to be looked at again as noted.

**Someone can lock a user out of browsers they haven't used before.**
Fifty wrong passwords from ten addresses block that email for up to an hour,
and can be repeated. This doesn't take a botnet: one IPv6 connection often has
256 or more /64s, and in testing ten of them did it in under a second. Browsers
the user has signed in on aren't affected. A new browser, a private window, or
one with its cookies cleared is, as is any that last signed in before these
cookies existed, or over a year ago.
*Revisit:* when password reset exists, which should clear the block.

**A copied known-browser cookie gets its own few guesses.**
It allows 5 guesses in 15 minutes at that one account, whatever the other
limits say, until the password changes or the year is up. While the copy is the
browser's latest cookie, it can also use up that browser's attempts. Older
copies can't, as each sign-in gives a new one.
*Revisit:* with password reset, by offering to forget every browser.

**Known browsers depend on the data protection keys.**
App Service keeps the keys across restarts and instances, but not across
deployment slots, and containers don't keep them unless set up to. Without
them, every browser is forgotten and gets the usual limits.
*Revisit:* before using slots or containers, by storing the keys in Blob
Storage or Key Vault.

**One IPv6 connection can try a password on many accounts.**
Each /64 gets its own 30 attempts, so a /56 gets 7,680 in 15 minutes and a /48
far more. In testing, 600 of 600 such attempts from 20 /64s got through.
*Revisit:* with further limits for each /56 and /48, or a CAPTCHA, if sign-in
logs show this happening.

**A password can still be guessed slowly.**
50 an hour is 1,200 a day for one email, with no end.
[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) section
3.2.2 wants a password disabled after no more than 100 failures in a row, until
the account is recovered, so this doesn't meet it.
*Revisit:* when password reset exists, as disabling a password needs a way back.
Blocking common and leaked passwords at sign-up would also help.

**The windows are fixed, so bursts can be nearly double.**
A window starts at its first attempt. Attempts at the end of one and the start
of the next can come to 9, 59 or 99 in a moment.
*Revisit:* only if the limits are tightened to where that matters.

**The counts are in the API's memory.**
A restart or deploy clears them, and each instance or slot keeps its own, so
two instances allow twice as many guesses.
*Revisit:* before running more than one instance, with a shared store such as
Redis.

**They depend on seeing each client's real address.**
Behind a proxy without `ASPNETCORE_FORWARDEDHEADERS_ENABLED` (see "HTTPS behind
Azure's proxy"), everyone counts as one client, so 30 failures by anyone block
sign-in for everyone. If the API can be reached around the proxy, addresses can
be faked.
Known browsers aren't affected by this.
*Revisit:* before putting another proxy, such as Cloudflare or Front Door, in
front, as the address seen would be that proxy's.

**People sharing an address share its allowance.**
An office, university or mobile network behind one IPv4 address shares the 30
failed sign-ins and the 10 sign-ups.
*Revisit:* if users on such networks report being blocked.

**Correct sign-ins aren't limited.**
They are given back, so someone with an account can make the API hash passwords
over and over, which takes about 40 ms of processor time each.
*Revisit:* if it shows up as load, with a higher limit on all requests to sign in.

**Sign-up shows which emails have accounts.**
It answers "already taken". Sign-in doesn't show it, by message or by timing.
*Revisit:* when emails are verified, by giving the same answer either way.

## When sessions end

Each sign-in on a browser is one session, stored as an OpenIddict authorization.
It ends at the first of these:

| What happens | What ends |
| --- | --- |
| 30 days since signing in, with "Remember me" | That session |
| 24 hours since signing in, without it | That session |
| Log out | That session, so that device only |
| Signing in again on the same browser | That browser's previous session |
| The password or email changes, or `UserManager.UpdateSecurityStampAsync` is called | All of the user's sessions |
| The user is deleted | All of the user's sessions |

Being idle doesn't shorten a session, and being used doesn't lengthen it. When
one ends, its login cookie, codes, and access and refresh tokens all stop
working at once. An open page stays up with a notice to sign in. Opening the app
goes straight to signing in, and back to the page afterwards.

### Known trade-offs

**Closing the browser doesn't sign out.**
Without "Remember me" the login cookie goes, but the tokens are in local
storage, so the session carries on for the rest of its 24 hours. On a shared
computer, only Log out ends it.
*Revisit:* if shared computers matter, by keeping those sessions' tokens in
session storage, which would also make each tab sign in by itself.

**A stolen refresh token works for the rest of its session.**
That is up to 30 days, even if it is left unused, until a log out, a password
change, or the real user's next renewal shows it was copied.
*Revisit:* if that's too long, with a shorter limit on being idle.

**A replayed refresh token doesn't end the login cookie.**
It ends the session's tokens at once, but the cookie can still get new ones.
*Revisit:* if tokens are found being stolen, by ending the whole session then.

**Logging out offline only clears this browser.**
The API doesn't hear of it, so a copy of the session works until its end.
*Revisit:* with "Log out everywhere" on the profile page.

**Another site can log a user out.**
A link to `/connect/logout` ends the session in the browser that follows it. No
data is exposed.
*Revisit:* if it's abused, by asking before logging out.

**Sessions and tokens are never cleaned up.**
Each sign-in adds a row and each renewal three, and none is removed.
*Revisit:* before launch, with a daily job. OpenIddict's pruning doesn't remove
sessions that ran out of time, as their status is still valid.

**Each API request checks its session.**
That is one more query by primary keys, for the user, session and token, so one
more trip to the database. It was chosen over checking only at each refresh,
which would leave a stolen access token working for up to 30 minutes after a
log out or password reset.
*Revisit:* if database latency or load shows it, with a cache of a few seconds.

**Changing your own password signs you out as well.**
*Revisit:* when building password change, which must sign that browser in again.

**A stronger password hash signs out other devices once.**
When a .NET upgrade strengthens the hash, Identity saves the new one at the
user's next sign-in and changes the stamp with it.
*Revisit:* when upgrading .NET, so that it isn't a surprise.

**Identity's built-in stamp validator can't be used here.**
`SecurityStampValidator`, like `SignInManager.ForgetTwoFactorClientAsync`, signs
out of a two-factor cookie scheme this app doesn't register, and throws. So
`LoginCookieValidation.cs` does its job.
*Revisit:* when adding two-factor sign-in, which registers those schemes.
