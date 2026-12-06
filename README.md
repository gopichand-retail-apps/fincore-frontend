# FinCore Frontend

![CI](https://github.com/gopichand-retail-apps/fincore-frontend/actions/workflows/ci.yml/badge.svg)
**Live demo:** https://fincore-frontend-tau.vercel.app/

[Architecture guide](docs/architecture.md) — source map, workflows, contracts, data, security, and checks.

## Repository layout and Windows workflow

This is the FinCore React/Vite frontend repository. It keeps its own Git history, origin, package manifest, and lockfile; the API is the independent [fincore-backend](https://github.com/gopichand-retail-apps/fincore-backend) repository. Place the pair under one FinCore folder to use the supplied single-folder VS Code workspace.

Use Node **24.15.0** and npm with the committed lockfile. From this repository in PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

The client is at http://127.0.0.1:5501; start the API separately. For both services in the complete Retail Apps workspace, use `./scripts/Start-Apps.ps1 -App FinCore` from the workspace root. Use `-EnvironmentName IT` only for the independent IT copies.

See the [app overview](docs/architecture.md#1-scope-users-and-repository-boundary) and [canonical architecture](docs/architecture.md). The architecture guide is included in this repository. No cross-app backend integration is added by this organization change.

React + TypeScript client for the FinCore synthetic banking simulator. It is a standalone repository alongside `fincore-backend`.

## Run locally

Requirements: Node.js and npm.

```sh
npm ci
npm run dev
```

Vite listens on `http://127.0.0.1:5501` and proxies `/api` and `/actuator` to
`http://127.0.0.1:5502` in local development. Both services bind to loopback by default. Start the
backend separately; see its README.

## Checks

ESLint enforces the 120-column, complexity-15, nesting-depth-3, and four-parameter rules.
TypeScript strict mode is enabled. Vitest instruments all `src/**/*.ts` and `src/**/*.tsx`
application modules; only test files are omitted. Coverage is written to the terminal and
`coverage/lcov.info`. The global test gate requires 90% statements, branches, functions, and lines.
The API client, API-mode configuration, and formatting modules each have per-file 95% floors in all
four categories. No production module is excluded.

The 2026-12-06 Round D suite passed 62 tests across 10 files with **96.61% statements, 92.62%
branches, 95.67% functions, and 98.01% lines** after splitting `TransfersPage.tsx` into
`TransfersPage.tsx`, `TransferFormPanel.tsx`, `TransferFormView.tsx`, `TransferHistory.tsx`, and
`TransferFeedback.tsx` (100% across all four coverage metrics for those transfer modules). The
aggregate and critical-file gates pass; other pages outside transfers keep their existing per-file
gaps (`App.tsx`, `AppShell.tsx`, `DashboardPage.tsx`, `InsightsPage.tsx`, `SignInPage.tsx`, and
`StatementsPage.tsx`).

```sh
npm test
npm run test:coverage
npm run format:check
npm run lint
npm run typecheck
npm run build
npm audit
FINCORE_E2E_MODE=true npm run test:e2e
FINCORE_E2E_MODE=false npm run test:e2e
```

The `Quality` GitHub Actions workflow runs the locked install (using `.nvmrc` Node `24.15.0`),
formatting, lint, threshold-gated test/coverage, `npm audit`, and production build on pushes and
pull requests. The build includes the TypeScript typecheck. The committed Playwright suites
(`e2e/data-mode.spec.ts` and `e2e/transfer-recovery.spec.ts`) check backend profile loading,
API-backed transfers, and recovery flows in both mode configurations using an in-memory H2
database (5 passed in each mode). The broader role, denial, beneficiary, and statement-export E2E
matrix runs through the workspace acceptance suite (`scripts/fincore.acceptance.config.mjs`). The
standalone frontend CI workflow does not check out the separate backend repository; E2E remains a
local verification step.

## Transfer confirmation

Review and send confirms the current draft. A failed connection, timeout, or server error leaves the draft and its request key available under **Awaiting confirmation**. **Check transfer status** looks up the reference without sending the transfer again. If the API has no posted record yet, **Send again** uses the original key. **Retry with the same request** also preserves that key.

If the public content model is unavailable or fails validation, FinCore opens with the bundled copy of `public/fincore-model.json`. Select **Retry** in the banner to load fresh copy while keeping the open draft.

## Demo boundary

If the demo sign-in limit is reached, FinCore shows when to try again and keeps the selected profile.

Choose a synthetic customer, operations, or auditor profile. The client uses same-origin sessions, CSRF, request IDs, and trace IDs. It does not use external fonts, remote images, analytics, real account registration, banking credentials, or payment providers. No funds move.
This portfolio prototype is not a bank or a production financial service. Local safeguards do not establish legal, privacy, security, or regulatory compliance and cannot guarantee avoidance of fines. Do not expose it publicly or use real financial or personal data without qualified, jurisdiction-specific review.

## API data mode

`src/config.ts` reads `VITE_IS_MOCK` at build time. It defaults to `true` and accepts only the
exact values `true` or `false`; there is no per-tab `sessionStorage` override. Restart Vite or
rebuild after changing it. In local development, mock mode uses the same-origin Vite proxy to
`127.0.0.1:5502` unless `VITE_MOCK_API_BASE_URL` is set. A deployed mock build must set
`VITE_MOCK_API_BASE_URL`.

With `VITE_IS_MOCK=false`, set `VITE_REAL_API_BASE_URL` to the FinCore API origin. This selects the
server API; it does not connect to a bank or move real funds. The client never falls back to the
mock API in this mode. Explicit API origins must use HTTPS except on loopback. Cross-origin
session requests include credentials, so the API must allow the exact frontend origin with
credentialed CORS.

Both modes fetch allowed profile keys and server-assigned roles from
`GET /api/v1/auth/demo-profiles`, then submit the selected key to `POST /api/v1/auth/demo-login`.
The backend owns identity resolution, roles, and the server-managed session. It also supplies
accounts, balances, transfers, and ledger state through the API. `fincore-model.json` contributes
presentation labels for the returned profile keys; it is not a source of profile choices or
financial fixtures. Demo login is restricted to the backend's `local` and `test` profiles.
Production identity and real-database provisioning are not implemented. See
[configuration and architecture](docs/architecture.md#10-build-checks-and-deployment).

## Vercel frontend configuration

Import this frontend's GitHub repository as its own Vercel project. Set **Root Directory** to the repository root (`./`), **Node.js Version** to **24.x**, and keep the checked-in [vercel.json](vercel.json). It selects Vite, dist output, and browser-route fallback with `npm ci` and `npm run build`. The SPA fallback excludes /api and /socket.io so missing backend routes do not return HTML.

Set `VITE_IS_MOCK=true` and `VITE_MOCK_API_BASE_URL` to an approved isolated HTTPS API **origin without /api/v1**. For the other selector, set `VITE_IS_MOCK=false` and `VITE_REAL_API_BASE_URL`. The [environment template](.env.vercel.example) lists exact names; it is documentation, not an automatically loaded production configuration. Replace its reserved .invalid host. Changing mode or endpoints requires a new build/deployment. Both selectors still call an API; neither creates a browser-only backend or real provider integration.

Production Vite assets do not contain the development proxy; requests use the configured absolute API URL. A hosted API needs independently verified identity, persistence, exact origin/CORS and session/CSRF settings. Existing APIs remain local-only; localhost in a deployed bundle would point at the visitor or build machine.

The configuration adds noindex, frame/content-type/referrer/permission protections and no-store for the active UI model. Headers and noindex do not provide access control. Keep preview deployment protection enabled and use synthetic data. Hosted routing, cookies, headers, and user workflows have **not** been verified; no deployment is performed.

Known release gaps: No bank connection or real funds. A role-error translation, real identity, hosted database recovery, and deployment remain open.
