# First Home Fact Find

An Australian first-home buyer calculator: answer a few questions about income, debts, and deposit, then see a personalised purchase price range, borrowing capacity, and funding breakdown.

Built for Simpli Finance as a guided multi-step flow with education on schemes, lender categories, and upfront costs.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed in the terminal (defaults to port `3847`).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite / TanStack Start dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests |

## Notes

- Draft answers stay in browser `sessionStorage`. After successful OTP verification, the 15 mapped contact and calculator fields are POSTed to the configured webhook.
- The calculator remains public. `/admin` has separate environment-configured password + TOTP authentication; see [admin setup](docs/admin-setup.md).
- Without `DATABASE_URL` (or `APP_DATABASE_URL`), the app uses embedded PGLite for general persistence. Booking SMS MFA rate limits fall back to process memory so text verification still works when managed Postgres is not injected into the live runtime.
- Booking SMS needs bound secrets: `BOOKING_OTP_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.


## Verified booking webhook

Set the server-only Vercel Production environment variable `BOOKING_WEBHOOK_URL`
to the receiving HTTPS endpoint. Never use a `VITE_` prefix. A temporary server-side
Webhook.site fallback is currently included for testing at the project owner's
request. Remove that fallback after configuring the Production variable, and rotate
the test destination because its URL remains in public Git history. This integration
now saves verified leads in PostgreSQL before forwarding them. Production requires `DATABASE_URL`. The admin dashboard and Pipedrive integration are documented in [admin setup](docs/admin-setup.md).

Name and email are required before sending SMS. Only the mobile is OTP-verified.
After Twilio approves the code, the server POSTs a flat JSON object with exactly
these client mapping keys:

1. Client Name
2. Client Mobile
3. Client Email
4. Applicant 1 Income
5. Applicant 1 Employment Type
6. Applicant 2 Income
7. Applicant 2 Employment Type
8. Dependants
9. Credit Card Limit
10. Other Loan Repayments
11. Applicant 1 HECS (Y/N)
12. Applicant 2 HECS (Y/N)
13. Deposit Saved
14. Maximum Purchase Price
15. State

Amounts are numbers in AUD (income annual, repayments monthly), HECS values are
`Y` or `N`, employment values retain the calculator's `permanent`, `casual`, or
`self-employed` codes, and mobile is E.164. Without applicant 2, income is zero,
employment is empty and HECS is N. Maximum Purchase Price is computed server-side
with the same shared helper as the result page. Scheme selection contributes to
that calculation but is not an extra payload key.

Metadata uses headers: `Idempotency-Key`, `X-Webhook-Event` (`booking.mobile_verified`)
and `X-Verified-At` (OTP approval timestamp). No OTP, cookie or credential is sent.
Name, email and mobile are prefilled in Calendly; appointment time is outside this
event. The separate contact and detailed borrowing enquiry forms are unchanged.

The server validates every calculator field and uses an 8-second timeout with no
redirects. A non-2xx response leaves the user on verification with a retry message.
A signed, HttpOnly, short-lived receipt binds approval to the phone, visitor,
challenge, contact details and answer snapshot. It permits retrying webhook delivery after Twilio
consumes the code. A delivered receipt suppresses subsequent identical sends.

Lead storage is idempotent, but exactly-once webhook delivery cannot be guaranteed: an ambiguous
network timeout or concurrent retry may deliver more than once. Receivers should
deduplicate using the `Idempotency-Key` header. There is no background
queue; the visitor must retry a failure before the 30-minute challenge expires.

Tests: `npm run test:webhook`. Tests stub Twilio approval and the receiver; they do
not send SMS or customer data.

## Admin dashboard and Pipedrive

See [setup, credentials, two-factor authentication and field mapping](docs/admin-setup.md). Generate your private login values with `npm run admin:setup`; never store a plain-text admin password in Vercel.
