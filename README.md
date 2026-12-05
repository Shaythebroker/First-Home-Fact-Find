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

- Answers stay in the browser (`localStorage`) for this session of the flow.
- Auth is off by default (see `.grok/app-env.json`).
- Without `DATABASE_URL`, the app uses embedded PGLite for any server-side persistence.
