# GharManager

A household management platform for Pakistani individuals and families: expenses, utility bills and payments, budgets, reminders, groceries, maintenance, and reports. Think "household operating system", not just an expense tracker.

Product features through Phase 5 are in the app (identity, money, utilities, reminders, groceries, maintenance, reports, and the dashboard). Part of Phase 6 is in as well: budget-pacing and recurring-candidate suggestions, plus utility consumption trends. **What is still open is listed under [What remains](#what-remains).** Setup is in `CONTRIBUTING.md`. Phase specs stay in `docs/16-development-roadmap.md`.

## What remains

Use this as the backlog. Design detail for each item is in the linked doc.

### Finish the data lifecycle

These are specified and partly wired. The happy path stops before the data actually leaves the system.

| Item | Where it stands | Spec |
|---|---|---|
| Account deletion execution | Scheduling and cancel exist (`PENDING_DELETION`, 7-day cooling-off). No daily job anonymizes the user, revokes leftover access, or tombstones the row after `deletion_scheduled_at`. | `docs/15-security-reliability.md` workflow 55, A47 |
| Household hard purge | Soft-delete and restore exist. `HouseholdPurgeStubService` only logs households past `purgeAfter`. Rows and files stay. | `docs/15-security-reliability.md`, `docs/04-household-management.md` |
| Receipts and attachments | `Attachment` is in the schema and expense detail can count rows. There is no upload, download, or delete API, and no receipt or bill-image UI. | `docs/05-expense-management.md`, `docs/06-utility-management.md`, A6, A26 |
| Household and account export | `DataExportScope` and `DataExportStatus` enums exist. There is no `data_exports` table, no export job, and no download UI. Expense CSV and monthly/yearly PDF are separate and already shipped. | `docs/15-security-reliability.md` workflow 54, A46 |

### Close the launch gates

The MVP definition of done in `docs/16-development-roadmap.md` section 6 is not met yet. Product screens can run locally; a public launch still needs these.

- **Tenant isolation suite** generated from the route table, covering every household-scoped endpoint.
- **Money tests still missing:** the worked example in `docs/17-business-rules.md` section 16 as an executable test; payment concurrency (paid total never exceeds the cap); failure injection so a mid-transaction crash leaves no orphan expense or payment; reminder crash, backoff, and 410 handling; purge ordering against foreign keys.
- **Playwright** covers the home shell and register → household → invite → accept. Primary journeys for an expense, a partial bill payment, a grocery completion, and a maintenance completion are still open.
- **Backups.** `infra/docker/backup.sh` writes a local `pg_dump`. Encryption, off-site copy, and a restore drill are waiting on a host (decision D15 in `docs/18-consistency-review.md`).
- **Privacy notice and terms** reviewed for a Pakistan launch (D13). Registration already records acceptance; the legal text is not reviewed.
- **Real use.** Two billing cycles on staging or beta, Web Push checked on an installed PWA (iPhone and a low-end Android), and a staging security scan.
- **OpenAPI** generated from the code as the machine-readable twin of `docs/13-api-specification.md` (D20).
- **Hosting choices** still open: VPS and region, domain, SMTP provider, off-site backup target (D15). Password reset and email delivery stay console-only until SMTP is set.
- **CSP nonces** in Next.js, still an open spike in `docs/18-consistency-review.md` section 8. Required before browser OCR.

### Phase 6 and later product work

Each item can ship on its own. Manual entry stays the primary path.

| Item | Notes |
|---|---|
| Bill scanning (OCR) | Tesseract.js in the browser, user must confirm every field. `FEATURE_OCR` exists; there is no worker or scan screen. `docs/06-utility-management.md` diagram 26. |
| Natural-language expense entry | Rule-based parser ("1500 groceries cash yesterday") into the existing expense form. No model dependency in the core app. |
| Anomaly detection beyond the high-bill rule | Per-category deviation from trailing averages, shown as Attention items. Today, Attention is high bills, overdue bills, and budgets at 80%+. Suggestions are budget pacing and recurring candidates only. |
| Urdu and right-to-left UI | Message catalogue is English (`apps/web/src/lib/i18n/messages/en.json`). RTL layout, Urdu font, and notification text rendered from `notifications.data` are still open. Revisit PDF generation when this starts (A45). |
| Change of email | Out of the current account screens (A15). Profile shows verification status; there is no resend or confirm screen, though `POST /auth/verify-email/request` and `confirm` exist. |
| Lakh and crore grouping | Western grouping (1,234,567) is what the UI shows. A profile option for 12,34,567 is later (A50, D19). |
| Expense splitting and settlement | Not in scope until explicitly pulled forward. |
| Income, refunds, and credit balances | Rejected by the money rules today (A18, D17). |
| Offline write queue | Forms explain that a connection is required. Queued writes with idempotency keys are a later enhancement (A52). |
| S3-compatible storage | `StorageService` is local disk. The port is the seam for object storage. |
| Fine-grained permissions | Roles stay OWNER, ADMIN, MEMBER. |
| Postgres row-level security | Application guards and `householdId` filters are the isolation layer (D8, D11). |

## What is in the app

| Area | Built |
|---|---|
| Accounts | Register, login, refresh, logout, password reset API, sessions, profile, password change, deletion request and cancel |
| Households | Create, list, settings, OWNER / ADMIN / MEMBER, invite links, accept, remove, leave, ownership transfer, soft-delete and restore |
| Expenses | Create, edit, void, search, categories, payment methods, recurring rules and confirm / skip, CSV export |
| Utilities | Providers, accounts, bills, partial payments, void, meter readings, consumption and cost-per-unit trends, duplicate and high-bill checks |
| Budgets | Monthly and category limits, live utilization, history, rollover fields, copy from previous month |
| Dashboard | Spent, budget, bills due, outstanding, needs confirmation, attention, groceries, maintenance, upcoming reminders |
| Reminders | Bill and recurring sync, custom reminders, in-app inbox, preferences, Web Push subscription, calendar feed |
| Reports | Monthly, utilities, budget performance, yearly, trends, forecast, recurring summary, monthly and yearly PDF |
| Groceries and maintenance | Lists, complete-into-one-expense, reopen, frequent items, tasks, completion with cost, undo |
| Suggestions | Budget pacing and recurring-candidate nudges, dismissible |

## Product objectives

1. Answer "how much does my household spend, on what, and what is due soon?" in seconds.
2. Keep the money correct: no double-counting, and a clear separation of **billed**, **paid**, **outstanding**, **spent**, **planned**, and **projected**.
3. Work for any Pakistani household: providers, categories, and payment methods are configurable data, never hardcoded rules.
4. Run fully without paid services (no paid AI, SMS, or notification APIs).
5. Mobile-first and installable (PWA), fast for the two most common actions: adding an expense and recording a bill payment.

## Technology stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, Recharts, PWA
- **Backend:** Node.js, NestJS modular monolith, TypeScript, REST (`/api/v1`), in-process scheduled jobs
- **Database:** PostgreSQL 16 with **Prisma**
- **Files:** Local disk behind a `StorageService` interface (S3-compatible when that work starts)
- **Testing:** Jest (backend), Vitest (shared and frontend), Playwright (end to end)
- **Deploy:** Docker Compose for local Postgres and a single-VPS layout (API, web, Postgres, Caddy) in `infra/docker/`
- **Repository:** pnpm workspaces and Turborepo (`apps/web`, `apps/api`, `packages/shared`, `packages/config`)
- **Code organization:** feature-based frontend (`docs/20-frontend-architecture.md`), modular backend with pure domain functions and ports and adapters (`docs/19-design-patterns.md`)

## Local setup

```bash
cp .env.example .env
ln -sfn ../../.env apps/api/.env
ln -sfn ../../.env apps/web/.env
pnpm install
# Podman or Docker — Postgres is published on host port 5433
podman compose -f infra/docker/docker-compose.dev.yml up -d
pnpm --filter @gharmanager/shared build
pnpm --filter @gharmanager/api exec prisma migrate deploy
pnpm --filter @gharmanager/api exec prisma generate
pnpm dev
```

- Web: http://localhost:3000
- API health: http://localhost:3001/api/v1/health/live
- Postgres (dev compose): `localhost:5433`

Full conventions for new modules and screens are in `CONTRIBUTING.md`.

## Documentation index

| # | Document | Contents |
|---|---|---|
| 01 | [Product requirements](docs/01-product-requirements.md) | Vision, personas, scope, MVP, approved decisions, first assumptions |
| 02 | [System architecture](docs/02-system-architecture.md) | Diagrams 2-7: architecture, modules, deployment, integrations |
| 03 | [User management](docs/03-user-management.md) | Registration, login and sessions, password reset |
| 04 | [Household management](docs/04-household-management.md) | Households, invitations, removal, ownership, authorization |
| 05 | [Expense management](docs/05-expense-management.md) | Expenses, categories, recurring, reporting |
| 06 | [Utility management](docs/06-utility-management.md) | Accounts, bills, payments, meter readings, OCR |
| 07 | [Budget management](docs/07-budget-management.md) | Budgets, alerts, rollover, forecasting |
| 08 | [Grocery management](docs/08-grocery-management.md) | Shopping lists and trips |
| 09 | [Maintenance management](docs/09-maintenance-management.md) | Tasks and recurring schedules |
| 10 | [Reminders and notifications](docs/10-reminders-notifications.md) | Scheduler, delivery, retries, calendar |
| 11 | [Reports and analytics](docs/11-reports-analytics.md) | Dashboard, monthly and yearly reports, exports |
| 12 | [Database design](docs/12-database-design.md) | ERDs, tables, constraints, migrations |
| 13 | [API specification](docs/13-api-specification.md) | Endpoints, schemas, error registry |
| 14 | [Frontend design](docs/14-frontend-design.md) | Navigation, patterns, screens, shadcn/ui primitive map |
| 15 | [Security and reliability](docs/15-security-reliability.md) | Threat model, backups, files, exports, deletion, errors |
| 16 | [Development roadmap](docs/16-development-roadmap.md) | Phases 0-6 with scope, tests, definition of done |
| 17 | [Business rules](docs/17-business-rules.md) | Financial correctness rules and worked example |
| 18 | [Consistency review](docs/18-consistency-review.md) | Checks, fixes, diagram index, decisions, assumptions |
| 19 | [Design patterns](docs/19-design-patterns.md) | Patterns chosen per goal, backend folder structure |
| 20 | [Frontend architecture](docs/20-frontend-architecture.md) | Feature-based Next.js structure, shadcn/ui rules |

## Architecture overview

```mermaid
flowchart LR
  U["Browser / PWA"] --> W["Next.js web app"]
  W -->|"REST /api/v1"| A["NestJS modular monolith"]
  A --> DB[("PostgreSQL")]
  A --> FS[("Private file storage")]
  A -.->|"Web Push / SMTP, optional"| X["External delivery services"]
```

One backend process, one database, one file store. Scheduled jobs run inside the backend and coordinate through the database. See `docs/02-system-architecture.md`.

## The rule to remember

`expenses` is the **single source of truth for actual cash outflow**. A utility payment, grocery trip, recurring confirmation, or completed maintenance job creates its own record **and** one linked expense in the same database transaction. A bill is a liability, never spending. Reports and budgets read only active expenses. See `docs/17-business-rules.md`.
# GharManager
