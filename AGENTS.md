# FinCore Frontend — Agent Facts

- **Purpose:** Web UI for the FinCore synthetic banking simulator (accounts, idempotent internal transfers, beneficiaries, statements, insights). No real funds or external payment rails.
- **Stack:** React 19, TypeScript (strict), Vite 8, Zod, Vitest, Playwright; Node `24.15.0` (`.nvmrc`).
- **Ports:** Dev server `http://127.0.0.1:5501` proxying to API `http://127.0.0.1:5502`; Playwright E2E uses `5503` / `5504`.
- **Content model:** `public/fincore-model.json` (bundled fallback + `cache: "no-store"` fetch, validated by `src/content-schema.ts`). Keep user-facing copy and synthetic labels in the model.
- **Money:** Integer minor units (`*Minor`, USD cents); balances, ownership, and ledger entries are backend-authoritative (`src/format.ts` parses/formats).
- **Commands (`npm.cmd`):**
  - `npm.cmd ci` — install from `package-lock.json`
  - `npm.cmd run dev` — start Vite on `127.0.0.1:5501`
  - `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run typecheck`
  - `npm.cmd run test:coverage` — Vitest + V8 coverage thresholds
  - `npm.cmd audit` and `npm.cmd run build`
  - `FINCORE_E2E_MODE=true|false npm.cmd run test:e2e` — Playwright against isolated `5503`/`5504`
- **Docs:** [README.md](README.md), [docs/architecture.md](docs/architecture.md), OpenAPI contract at [../fincore-backend/docs/openapi.yaml](../fincore-backend/docs/openapi.yaml), historical blueprint at [docs/history/agents-blueprint.md](docs/history/agents-blueprint.md).
