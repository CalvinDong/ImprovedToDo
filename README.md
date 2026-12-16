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

Changing a user's password or email changes their security stamp, as does
`UserManager.UpdateSecurityStampAsync`, and that ends all of their sessions on
every device at once. API requests, token exchanges and the login cookie are
each checked against the stamp. Deleting the user ends them too.

### Known trade-offs

**Each API request reads the user's stamp.**
That is one more lookup by primary key, so one more trip to the database. It
was chosen over checking only at each refresh, which would leave a stolen access
token working for up to 30 minutes after a password reset.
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
