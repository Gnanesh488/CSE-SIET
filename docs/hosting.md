# SIET CSE hosted demo

Version 2.0.0-dev.40 supports a **fictional college demonstration** on one Render web service with Supabase Auth, PostgreSQL and private Storage. The Windows launcher and `npm run demo` still save locally. Neither GitHub pushes nor the local launcher create a service. Keep real student records, institutional accounts and live messages out of this environment.

## Prepare locally

1. Use the project source folder outside OneDrive with Node.js 24 installed. Run `npm ci` if dependencies are missing.
2. Run `npm run hosting:init` once. This offline command creates a private `.env.hosting` with a random encryption key and `data/private/hosting/setup.sql`. Keep a secure copy of the key. Losing it makes saved records unreadable. Both paths are ignored by Git.
3. Stop here until you want to create cloud resources. No deployment is needed to continue using the local app.

## When you choose to host

1. Create a new empty [Supabase](https://supabase.com/dashboard) project near Singapore, dedicated to the fictional demo. Enable email/password login, disable public user signup and anonymous sign-in, and leave Storage private. Use the standard Data API with the public schema exposed. No public bucket or bucket access policies are needed.
2. In the Supabase SQL Editor run the contents of the generated `setup.sql` once. It creates the private schema and combines migrations 015 and 016 in one transaction. Do not run this against another project or apply the entire institutional migration history for this demo.
3. In `.env.hosting` fill the three empty values using the same project's URL and API keys. Leave the generated key and bucket name unchanged. Never upload this file, the credentials file or the data directory.
4. Run `npm run hosting:seed` locally. This writes a **new** fictional roster, encrypted state and private files to Supabase. It refuses an existing workspace or Auth directory. It verifies a fresh read and saves random login passwords, authenticator setup keys and guardian codes in a private credentials file under `data/private/hosting/`. It never reads local demo accounts. If interrupted, keep those files and run `npm run hosting:check` before retrying.
5. Run `npm run hosting:check`. Confirm 65 accounts, 60 directory profiles and 50 students on initial setup. The other profiles are 10 faculty and the other five accounts are supporting staff. Faculty can switch to Mentor. The check identifies the matching credentials file. Keep access to the complete file limited to the organiser.
6. **Only when ready to deploy**, create a [Render Blueprint](https://dashboard.render.com/) from this repository's main branch and review `render.yaml`. The initial creation starts a deployment. Future automatic Git deploys are disabled. Supply the four prompted values from `.env.hosting`. Do not enter development environment variables, create a public GitHub secret file or put secrets in frontend variables.

| Render setting | Value |
| --- | --- |
| SIET_SUPABASE_URL | Project URL such as `https://PROJECTREF.supabase.co` with no trailing slash |
| SIET_SUPABASE_PUBLISHABLE_KEY | Project publishable key beginning with `sb_publishable_` |
| SIET_STORAGE_SERVICE_KEY | Backend-only project secret beginning with `sb_secret_` |
| SIET_STORAGE_KEY_HEX | The same 64-character key generated locally before seeding |

Render supplies the port and the HTTPS origin. Only the assigned `onrender.com` origin is accepted. Use that URL even if a custom domain is added later. The start command validates settings, then listens on Render's port. The readiness check at `/api/v1/ready` requires the marked demo workspace, private bucket and valid Auth settings. Incorrect settings never select local storage. The ordinary `npm start` without hosting configuration keeps sign-in disabled.

## Verify and maintain

- Open the assigned root URL. Confirm sign-in opens the dashboard, then try a student and a faculty member. Change a fictional attendance entry and check it from the student account. Sign out and confirm the dashboard requires login. Test a restart and confirm the change remains. Use the HOD and Admin setup keys in an authenticator app. Use a student ID and its separate code for Parent sign in.
- The app verifies the encrypted account, active grant and any required TOTP before creating or checking the corresponding Supabase Auth identity. This happens on first successful login using an internal example.com alias. A pinned subject and administrator-controlled metadata prevent arbitrary Auth users from gaining access. Supabase passwords follow the app's reset flow on the next successful sign-in. Manage users in SIET. Do not delete or edit generated Auth identities independently.
- For temporary passwords, recovery and enrolment messages, run `npm run hosting:check` immediately after the action and then `npm run hosting:delivery -- 12` with the relevant revision in place of 12. Only revisions containing a delivery produce a private outbox file. If another write happened, use the earlier revision. Confirm identity before sharing an individual code. Recovery codes expire in 15 minutes and require the same running server.
- Keep a single instance. Sessions, unfinished import previews and pending reset challenges are held in memory. Users sign in again after sleep or restart. Confirmed changes and uploads survive in Supabase. Offline drafts stay in the browser until synced. Notifications remain simulated. Scheduled work runs once a minute while awake and resumes after waking. Free plans can sleep, pause or exhaust quotas. Check availability before a presentation.
- Protect the encryption key and keep separate backups of the database, private bucket and Auth directory. An app-only backup does not recreate Auth subjects. If a release fails, stop traffic and manually roll back to a known compatible hosted build. Keep the same keys and project. Never reseed or restore over existing records. Earlier local-only releases cannot serve this hosted workspace.
- Hosting is intended for light demonstration use. Test actual latency, capacity, backup restoration, message delivery and all institutional release gates separately before considering real data.

[Render configuration](https://render.com/docs/blueprint-spec) · [Render free limits](https://render.com/docs/free) · [Supabase keys](https://supabase.com/docs/guides/getting-started/api-keys)
