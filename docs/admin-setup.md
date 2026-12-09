# Admin setup and operation

The admin is at https://firsthomeclarity.com.au/admin. It manages one environment-configured administrator. The public calculator remains open; all lead and integration server actions require an authenticated admin session.

## Set up your own login privately

From this repository, with Node 22.18+ or Node 24 and dependencies installed:

```sh
npm run admin:setup
```

The command asks for a username and a password of at least 14 characters, with hidden password input. It writes `.env.admin.setup` with owner-only file permissions. This file is ignored by Git. It refuses to overwrite an existing file. Open it locally; never paste its contents into chat, a ticket, a commit, or a screenshot. Do not execute/source it as a shell script.

Add the following variables in the Vercel project, for **Production**:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Existing PostgreSQL connection string |
| `ADMIN_USERNAME` | Your chosen username |
| `ADMIN_PASSWORD_HASH` | Full generated `scrypt$...` value, copied literally |
| `ADMIN_TOTP_SECRET` | Generated authenticator setup key |
| `ADMIN_ENCRYPTION_KEY` | Generated 64-character hexadecimal encryption key |
| `ADMIN_ORIGIN` | `https://firsthomeclarity.com.au` (no trailing slash) |

Use Vercel's Sensitive setting for the password hash, authenticator secret, encryption key and database URL. Do not add a `VITE_` prefix. Do not use a plain-text `ADMIN_PASSWORD` variable. Keep a private backup in your password manager.

In your authenticator app, add a manual entry named **First Home Clarity**. Use `ADMIN_TOTP_SECRET` as the setup key: **time-based, SHA-1, six digits, 30 seconds**. Keep your device time automatic. Then redeploy main in Vercel and sign in at `/admin` using your username, original password, and current authenticator code. Successful codes cannot be reused; wait for the next code if signing in again immediately.

Missing credentials or a missing Production database keep admin access closed. Credentials are never embedded in the browser bundle. Sessions use random tokens stored as hashes in PostgreSQL, with HttpOnly, Secure, SameSite=Strict cookies, and an absolute eight-hour expiry. Exact Origin checks protect every admin request. Ten login attempts within 15 minutes temporarily block further attempts for this single admin account. There is no public registration or password-reset endpoint.

## Password, authenticator and key recovery

Change `ADMIN_PASSWORD_HASH` to reset your password; change `ADMIN_TOTP_SECRET` to reset a lost authenticator. Use the private setup command to generate replacement values, copying only the value you intend to change. Preserve your existing encryption key and any unchanged authenticator key. Redeploy after changes. A changed username, password hash or authenticator secret invalidates old sessions on the new deployment. Remove old deployments if their credentials must also be revoked.

`ADMIN_ENCRYPTION_KEY` encrypts Pipedrive tokens with AES-256-GCM. **Do not rotate this key during routine password changes.** If it is lost or changed, re-enter the Pipedrive token in Integrations to encrypt it with the new key. Use separate credentials, encryption keys and databases for Preview/Development if enabling admin there. Local testing requires `ADMIN_ORIGIN` to exactly match the local URL; never weaken the Production origin or cookie settings.

## Leads

Each successful booking OTP creates an idempotent database record with the 15 mapped fields, the original calculator answers, and the verification timestamp, before the webhook is called. A database failure keeps the visitor on the retry step; their signed verification receipt allows a retry without consuming the SMS code again. A failed webhook does not erase the saved lead. The dashboard supports search, pagination, all 15 field values, and Pipedrive delivery status.

This saves **new** submissions after deployment. Previous webhook-only submissions are not automatically imported. Only the main calculator's OTP booking flow is connected; the separate contact and detailed borrowing enquiry forms are unchanged. The temporary webhook remains active until explicitly removed. No OTP or admin password is stored in lead records.

## Pipedrive

1. Open **Integrations**. Enter your company's `yourcompany.pipedrive.com` domain and a personal API token, then **Save & test connection**. Use a token whose user has the required contact, deal and metadata permissions. An OAuth client secret is not a personal API token.
2. Choose a **pipeline** and one of its **stages**.
Choose **Deal owner** to explicitly assign new deals to an active Pipedrive user. Without a selection, Pipedrive uses the API account owner. This setting changes deal ownership only. To update a previously sent deal, open its lead and click **Apply saved deal owner**; the owner update and API response are recorded in its activity history.

3. Map each desired lead field to a deal or contact custom field. Name, mobile and email always populate the contact's standard fields. Monetary fields use AUD. Income is annual; other repayments are monthly. Text, numeric, monetary, phone, single-option and multiple-option custom fields are supported. For option destinations, map every source option explicitly. Unmapped fields are retained in the dashboard but not sent to Pipedrive.
4. **Save mapping**. Fetch existing deals to review the selected pipeline; additional pages can be loaded.
5. New OTP-verified submissions are saved to the database and automatically sent using the saved configuration. The server creates a Person, persists its ID, then creates a Deal with that `person_id`. Delivery is awaited during the submission request. A Pipedrive failure does not remove the saved lead or prevent the existing webhook attempt.
6. Open a lead to see **Activity & API responses**: timestamps, automatic/manual delivery, person/deal IDs, pipeline/stage IDs, HTTP status, duration, redacted response JSON, failures and reconciliation. Responses are size-limited; credentials/headers are never logged. Historical leads have no retroactive activity. Use **Refresh activity** to reload events and the dashboard refresh to update delivery status.
7. Existing leads are not backfilled automatically. **Send to Pipedrive** remains available for older leads and known rejected deliveries. Automatic submission replays never retry failed/uncertain deliveries; an administrator must inspect and retry them.

Metadata uses Pipedrive API v2 and paginates pipelines, stages, deal fields and person fields. Tokens travel only in server-to-server `x-api-token` headers to the validated company Pipedrive domain. They are encrypted in the database, never returned to the browser, and never logged. Server timeouts and redirect refusal prevent indefinite or redirected sends.

Each lead can have one delivery record. Concurrent clicks cannot create another deal, and sent leads cannot be sent again. Known rejected writes can be retried. If a timeout or server error leaves the result uncertain, the dashboard marks the delivery for review. Check Pipedrive using the client name and reference in the deal title. Link the existing deal ID when found. If no deal exists, explicitly allow a manual retry. A lost contact response can leave a contact in Pipedrive and a retry may create another contact; inspect that account before retrying. A send stuck in `sending` can be reconciled after two minutes. There is no background retry queue or claim of exactly-once external delivery.

Changing the Pipedrive domain resets the saved mapping. Existing delivery records remain bound to their original account. The integration does not overwrite existing deals or silently match/modify existing contacts by email.

## Verification

```sh
npm run test:admin
npm run test:webhook
npm run typecheck
npm run build
```

Tests cover password hashing, RFC TOTP vectors, authenticated encryption, origin checks, field mappings, metadata pagination, uncertain writes, database replay/duplicate constraints, OTP rejection, and storage-before-webhook ordering. Automated Pipedrive tests use simulated responses; a real account must be connected and tested separately.

Production migrations run at build and on database startup, serialized by a PostgreSQL advisory lock. `0003_admin_leads.sql` adds lead, session, login rate-limit, TOTP replay, integration, delivery, and audit tables. Verify the Vercel deploy logs report successful migrations and the deployment is Ready before testing real leads.

## Admin SMS sign-in

SMS is the primary second factor; Google Authenticator remains a password-protected backup. The registered phone is `+61409700998`, configured server-side in `adminPhone()`. Legacy `ADMIN_PHONE_NUMBER` overrides are ignored so a stale environment value cannot route login codes to a removed number. The existing `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` supply Twilio Verify credentials. They never reach the browser.

Enter username/password and select **Send login code**, then enter the six-digit SMS code. The server stores a hashed random challenge in Postgres and a separate HttpOnly, Strict cookie; no admin session is issued before Twilio approves the bound verification SID. Challenges expire after ten minutes with at most five checks. Sends are limited to one per minute, three per fifteen minutes, and ten per day, reserved atomically before contacting Twilio. Resends do not reset expiry or check budgets. Authenticator backup retains replay protection. Changing credentials or the registered phone revokes sessions and pending challenges. Login/SMS events appear in Security without phone numbers, passwords, or codes.

Public booking SMS endpoints cannot create admin sessions. Admin SMS never saves a lead, calls a webhook, or sends data to Pipedrive. The first deployment of SMS support invalidates existing admin sessions; sign in again.
