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

- Draft answers stay in browser `sessionStorage`. After successful OTP verification, all main-flow calculator fields and the verified mobile are POSTed to the configured webhook.
- Auth is off by default (see `.grok/app-env.json`).
- Without `DATABASE_URL` (or `APP_DATABASE_URL`), the app uses embedded PGLite for general persistence. Booking SMS MFA rate limits fall back to process memory so text verification still works when managed Postgres is not injected into the live runtime.
- Booking SMS needs bound secrets: `BOOKING_OTP_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.


## Verified booking webhook

Set the server-only Vercel Production environment variable `BOOKING_WEBHOOK_URL`
to the receiving HTTPS endpoint. Never use a `VITE_` prefix. A temporary server-side
Webhook.site fallback is currently included for testing at the project owner's
request. Remove that fallback after configuring the Production variable, and rotate
the test destination because its URL remains in public Git history. This integration
does not require a database and does not include an admin panel.

After Twilio approves the code, the server POSTs JSON containing:
- `event`: `booking.mobile_verified`
- `submissionId`: stable identifier for this challenge, phone and calculator snapshot
- `verifiedAt`: server timestamp of OTP approval
- `source`: `first-home-fact-find`
- `mobile`: verified Australian number in E.164 format
- `otpVerified`: `true`
- `calculator`: income, partner income and inclusion, both employment types,
  dependants, card limits, other repayments, both HECS flags, deposit, state and
  five-percent scheme selection (the exact main-flow field names).

No OTP, Twilio credential, cookie, name or email is included. Name/email and appointment
time are entered later in Calendly and are outside this event. The separate contact
and detailed borrowing enquiry forms do not use OTP and are unchanged.

The server validates every calculator field and uses an 8-second timeout with no
redirects. A non-2xx response leaves the user on verification with a retry message.
A signed, HttpOnly, short-lived receipt binds approval to the phone, visitor,
challenge and answer snapshot. It permits retrying webhook delivery after Twilio
consumes the code. A delivered receipt suppresses subsequent identical sends.

Without durable storage, exactly-once delivery cannot be guaranteed: an ambiguous
network timeout or concurrent retry may deliver more than once. Receivers should
deduplicate using `submissionId` / the `Idempotency-Key` header. There is no background
queue; the visitor must retry a failure before the 30-minute challenge expires.

Tests: `npm run test:webhook`. Tests stub Twilio approval and the receiver; they do
not send SMS or customer data.
