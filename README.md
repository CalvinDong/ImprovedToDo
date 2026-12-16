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
lists**. Back up the database first. Access tokens already issued to it can keep
working for up to 30 minutes.

```sql
BEGIN;
DELETE FROM "OpenIddictTokens" WHERE "Subject" IN
  (SELECT "Id" FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM');
DELETE FROM "OpenIddictAuthorizations" WHERE "Subject" IN
  (SELECT "Id" FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM');
DELETE FROM "AspNetUsers" WHERE "NormalizedEmail" = 'ADMIN@TEST.COM';
COMMIT;
```
