# 16. Development Roadmap

How to build GharManager module by module, in an order that respects dependencies and gets a usable product in front of real households early.

Diagram numbers refer to the workflow diagrams in documents 03 to 15. Business rules (`BR-`) are in `17-business-rules.md`. Time estimates are **rough planning figures for one experienced full-time developer** (excluding review, design iteration, and holidays), not commitments.

## 1. Principles

1. **Vertical slices.** Each phase ends with something a household can use, not a layer of unused infrastructure.
2. **Money first, correctly.** Phases 2 and 3 carry the financial rules. They get the heaviest testing.
3. **Deploy early.** A staging deployment exists from the end of Phase 0 and is updated at the end of every phase. Backups and the restore drill start in Phase 1, not at the end.
4. **Cut scope before cutting quality.** If time is short, defer a feature; never defer authorization, idempotency, audit, or tests for money paths.
5. **Phase 0 is added** to the six phases in your brief. It is small, but the pieces in it (guards, idempotency, audit, error filter, clock, CI gates) are cross-cutting and expensive to retrofit.

## 2. Roadmap overview

```mermaid
flowchart LR
  P0["Phase 0<br/>Engineering foundation"] --> P1["Phase 1<br/>Identity and households"]
  P1 --> P2["Phase 2<br/>Core finance"]
  P2 --> P3["Phase 3<br/>Utilities, reminders,<br/>MVP hardening"]
  P3 --> MVP{{"MVP release"}}
  MVP --> P4["Phase 4<br/>Household planning"]
  P3 --> P5["Phase 5<br/>Reports and forecasting"]
  P4 --> P5
  P5 --> P6["Phase 6<br/>Smart features"]
  P4 -.-> P6
```

**MVP = Phases 0 to 3**, including the thin slices of reminders (bills, recurring expenses), monthly report with CSV export, and the deletion and export flows required for a responsible launch.

| Phase | Theme | Indicative effort | Release |
|---|---|---|---|
| 0 | Engineering foundation | 1-2 weeks | Staging only |
| 1 | Authentication, households, members | 2-3 weeks | Internal alpha |
| 2 | Expenses, categories, budgets, dashboard | 4-5 weeks | Private beta with a few households |
| 3 | Utilities, payments, reminders, hardening | 5-6 weeks | **MVP** |
| 4 | Groceries, maintenance, calendar, custom reminders | 3-4 weeks | v1.1 |
| 5 | Yearly reports, trends, forecast, PDF, rollover | 3-4 weeks | v1.2 |
| 6 | OCR, smart suggestions, natural-language entry | Open-ended | v2 |

## 3. Phase 0: Engineering foundation

| Aspect | Detail |
|---|---|
| **Features** | Monorepo with pnpm workspaces and Turborepo (`apps/web`, `apps/api`, `packages/shared`, `packages/config`; layouts in `20-frontend-architecture.md` and `19-design-patterns.md` section 6), strict TypeScript, ESLint with custom rules (no `$queryRawUnsafe`, household-scoped Prisma calls must filter by `householdId`, services and controllers may not query the database (repositories only), frontend feature-boundary zones, backend `domain/` folders free of framework imports), Prettier, Prisma setup and migration workflow, Docker Compose (api, web, postgres, Caddy, backup), CI (lint, type-check, Jest, migration check, Playwright smoke), `/health` endpoints, structured logging with request IDs |
| **Cross-cutting building blocks** | `ConfigModule` with Zod validation, `PrismaService`, `ClockService` (Karachi), global exception filter (diagram 57), `AuditService`, `IdempotencyService`, `StorageService` interface with local implementation, `MailService` interface with console and SMTP implementations, throttler configuration, shared Money and Date helpers (decimal strings, no floats) |
| **Dependencies** | None |
| **Database** | M001 (extensions, enums) |
| **APIs** | `GET /health/live`, `GET /health/ready`, `GET /config/public` (feature flags: email, push, OCR) |
| **Screens** | App shell, theme tokens, navigation skeleton, error boundary, offline banner, empty-state components — all interactive chrome on **shadcn/ui** (`components.json` New York + CSS variables; baseline primitives listed in `20-frontend-architecture.md` §16) |
| **Diagrams** | 2 to 7 (architecture), 57 (error handling) |
| **Testing** | Unit tests for Money helpers and clock; the exception filter's mapping table; CI proves a failing lint rule fails the build |
| **Definition of done** | A new endpoint can be added with guards, validation, audit, and idempotency in under an hour by following a documented template; staging deploys from `main` automatically; backups run nightly to off-site storage and one restore has been performed; a new screen can be built by composing existing shadcn primitives (or adding one with `shadcn add`) without introducing a second UI kit |

## 4. Phase 1: Foundation (identity and households)

| Aspect | Detail |
|---|---|
| **Features** | Registration, login, logout, refresh rotation, password reset (needs SMTP), email verification (soft), profile, change password, session list and revoke, household create and list, members, roles, invitations by link, acceptance, removal, leaving, ownership transfer, household settings, role guard |
| **Dependencies** | Phase 0 |
| **Database** | M002 (`users`, `user_sessions`, `auth_tokens`), M003 (`households`, `household_members`, `invitations`, `audit_logs`, `idempotency_keys`) |
| **APIs** | `/auth/*`, `/users/me*`, `/households`, `/households/:id/members*`, `/households/:id/invitations*`, `/invitations/preview`, `/invitations/accept`, `/households/:id/transfer-ownership` |
| **Screens** | Login, registration, password reset, household onboarding, household members, household settings, user profile, invitation landing — forms and dialogs on shadcn `Form` / `Input` / `Button` / `Dialog` / `Sheet` / `Select` per `14-frontend-design.md` §3.0 |
| **Diagrams** | 8, 9, 10, 11, 12, 13, 14, 15, 16 |
| **Testing** | Authentication suite (`03-user-management.md` section 9); role matrix tests; **tenant isolation suite generated from the route table (first version)**; concurrent invitation acceptance; ownership transfer concurrency; Playwright: register, create household, invite, accept in a second browser context |
| **Definition of done** | A person can register, create a household, invite a family member by link, and that member can join; cross-household access tests pass for every endpoint that exists; refresh-token reuse revokes the session; rate limits active |

## 5. Phase 2: Core financial management

| Aspect | Detail |
|---|---|
| **Features** | Categories and payment methods (seeded and custom), expenses (create, edit, void, history, search, filters, keyset pagination), receipts, recurring expenses with planned occurrences and confirmation, monthly budget with category limits and suggestions, budget utilization (computed on read), auto-copy budget job, dashboard with spent, category breakdown, month-over-month, budget, recent transactions, needs-confirmation, CSV export of expenses, household and account data export |
| **Dependencies** | Phase 1 (membership, guards, audit, idempotency) |
| **Database** | M004 (`expense_categories`, `payment_methods`, `attachments`), M005 (`expenses`, `recurring_expenses`, `recurring_occurrences`), M006 (`budgets`, `budget_categories`), M012 (`data_exports`) |
| **APIs** | `/expenses*`, `/expense-categories*`, `/payment-methods*`, `/recurring-expenses*`, `/recurring-occurrences*`, `/budgets*`, `/dashboard`, `/reports/export.csv`, attachment endpoints for expenses, `/households/:id/exports*`, `/users/me/exports*` |
| **Screens** | Dashboard, expense list, add expense, expense details, budget overview, category budgets, category and payment method settings, recurring expenses — lists, sheets, filters, and money forms compose shadcn primitives + `MoneyInput` / `DateField` wrappers |
| **Diagrams** | 17, 18, 19, 20, 21, 22, 33, 34, 35, 52 (partial), 53, 54 |
| **Notes** | The `expense.changed` event is introduced here (A31). Budget **alert notifications** arrive in Phase 3 together with the notifications engine; in Phase 2 the dashboard shows live status colours (OK, warning, exceeded) without push or inbox alerts |
| **Testing** | BR-EXP and BR-BUD rule tests; idempotency replay and key reuse; duplicate warning; recurring generation, month-end clamping, concurrent confirm; budget boundary values (79.9, 80.0, 100.0); upload validation matrix; export row cap and CSV injection; performance check on the dashboard with five years of seeded data (`EXPLAIN ANALYZE`) |
| **Definition of done** | A household can record spending in three taps, see where money goes against a budget, and confirm recurring costs; voiding is audited; totals match a hand-calculated golden dataset; dashboard p95 under 800 ms on the seeded dataset |

## 6. Phase 3: Utility management, reminders, and MVP hardening

| Aspect | Detail |
|---|---|
| **Features** | Utility providers (seeded), accounts, bills with line items, duplicate and high-bill detection, payments with partial payment and linked expenses, void payment and bill, meter readings, consumption analysis, bill attachments; **notifications engine** (inbox, unread count, preferences, push subscriptions, Web Push, optional email, retries); **system reminders** for bills and recurring expenses (sync, runner, delivery runner); budget alerts and the monthly auto-copy notification; dashboard widgets for upcoming bills, outstanding, attention; **monthly household report**; **account deletion and household deletion with restore and purge** |
| **Dependencies** | Phase 2 (linked expenses, budgets, attachments, idempotency) |
| **Database** | M007 (`utility_providers` plus seed, `utility_accounts`, `utility_bills`, `utility_payments`, `meter_readings`), M008 (`reminders`, `reminder_occurrences`, `notifications`, `notification_deliveries`, `push_subscriptions`, `notification_preferences`); user and household deletion columns from `12-database-design.md` |
| **APIs** | `/utility-providers`, `/utility-accounts*`, `/utility-bills*`, `/utility-payments*`, `/meter-readings*`, `/notifications*`, `/push/public-key`, `/push-subscriptions*`, `/users/me/notification-preferences/*`, `/reminders` (read, system only), `/reports/monthly`, `/reports/utilities`, `/reports/budget-performance`, `DELETE /users/me`, `/users/me/cancel-deletion`, `DELETE /households/:id`, `/households/:id/restore` |
| **Screens** | Utility accounts, utility bill history, add utility bill, bill details (payments, attachments, comparison), meter readings and analysis, notifications, notification settings, reports (monthly), account and household deletion dialogs — payment/void/deletion flows use shadcn `Sheet` / `AlertDialog` / `Dialog`; reports use `Tabs` |
| **Diagrams** | 23, 24, 25, 27, 28, 29, 30, 31, 32, 36, 45 (system path), 46, 47, 48, 49 (system cases), 50, 55, 56 |
| **Testing** | **The worked example in `17-business-rules.md` section 16 as an executable test**; payment concurrency (property test: total never exceeds the cap); failure injection mid-transaction (no orphan expense or payment); void and status recomputation; duplicate bills; high-bill recompute; meter sequence rules; reminder sync idempotency, runner crash simulation, delivery backoff and 410 handling; deletion and purge ordering against all foreign keys; integrity-check SQL; full tenant isolation run; accessibility and low-end-phone pass; monthly restore drill; staging security scan |
| **Definition of done (MVP gate)** | All of the following: a household records a bill, receives reminders, pays it in parts, and sees the correct outstanding and spent figures; no double-counting in any report; every endpoint passes tenant isolation tests; backups restored successfully in the last 30 days; account and household deletion work end to end; error budget: no known data-corrupting defects; privacy notice and terms reviewed; real households have used it for at least two billing cycles on staging or beta |

## 7. Phase 4: Household planning

| Aspect | Detail |
|---|---|
| **Features** | Shopping lists, purchase tracking, trip completion into one expense, frequent items, grocery summary; maintenance tasks, completion with cost, recurring schedules, undo; calendar feed; custom reminders; dashboard widgets for groceries, maintenance, upcoming reminders |
| **Dependencies** | Phase 3 (notifications and reminder engine, linked expenses) |
| **Database** | M009 (`shopping_lists`, `shopping_list_items`), M010 (`maintenance_tasks`, `maintenance_completions`) |
| **APIs** | `/shopping-lists*`, `/groceries/*`, `/maintenance-tasks*`, `/maintenance-completions/*`, `/calendar`, `/reminders` (create, edit, cancel) |
| **Screens** | Grocery lists, grocery list details, maintenance tasks, calendar — checklists and completion sheets on shadcn `Checkbox` / `Sheet` / `Button` |
| **Diagrams** | 39, 40, 41, 42, 43, 44, 45 (custom path), 49 (custom path) |
| **Testing** | Completion creates exactly one expense under concurrency; item edit versus completion lock; reopen and undo flows; next-due calculation table; calendar aggregation across modules; reminder sync for tasks and lists |
| **Definition of done** | A family can plan a shop, complete it into one grocery expense, and track AC and tank maintenance with reminders; the forecast inputs (`GROCERY_TRIP`, `MAINTENANCE`) appear in reports correctly |

## 8. Phase 5: Reports and analytics

| Aspect | Detail |
|---|---|
| **Features** | Yearly report, trends and rising categories, recurring summary, utility comparison across accounts, budget history and performance, **forecast**, **budget rollover**, PDF export of monthly and yearly reports |
| **Dependencies** | Phases 3 and 4 (history needed for averages) |
| **Database** | M011 (indexes found necessary by measurement). No new tables expected |
| **APIs** | `/reports/yearly`, `/reports/trends`, `/reports/recurring-summary`, `/reports/forecast`, `/budgets/history`, `/reports/*.pdf`; rollover fields on `/budgets/:month` |
| **Screens** | Reports (yearly, trends, forecast), budget history, PDF download — report chrome on shadcn `Tabs` / `Button` / `Skeleton`; charts remain Recharts |
| **Diagrams** | 37, 38, 51 |
| **Testing** | Golden-file yearly and forecast numbers; no double-counting between known and estimated parts; rounding (shares sum to 100.0); rollover with backdated entries; PDF rendering checks |
| **Definition of done** | A household can answer "how much should I reserve next month?" with a labelled projection and a visible breakdown; yearly report matches the sum of monthly reports |

## 9. Phase 6: Smart features (optional enhancements)

| Feature | Approach | Constraint |
|---|---|---|
| Bill scanning (diagram 26) | Tesseract.js in the browser, generic field extractor, mandatory user verification | Optional; manual entry stays primary (A28) |
| Anomaly detection beyond the simple rule | Per-category deviation from trailing averages, surfaced as "Attention" items | Deterministic and explainable first; no paid service |
| Utility consumption analysis | Seasonal comparison and cost-per-unit trends from existing data | Uses existing endpoints |
| Smart suggestions | Rule-based nudges (budget pacing, recurring candidates detected from repeated expenses) | Opt-in, dismissible |
| Natural-language expense entry | Rule-based parser for common patterns ("1500 groceries cash yesterday"), with a confirmation form. A paid or hosted model remains optional and off by default | Core app never depends on it; any model call is behind an adapter and a setting |
| Urdu and right-to-left UI | i18n catalogue, RTL layout, Urdu fonts, notification re-rendering from `notifications.data` | Revisit PDF generation (A45) |

Each Phase 6 item is independent and can ship alone. Define its own mini-spec before building, including how failure degrades to the manual path.

## 10. Cross-phase definition of done

A feature is done only when all of these hold:

- Strict TypeScript, no `any` without a comment; lint and type-check pass.
- Every endpoint has guard coverage, DTO validation, and household scoping, and is included in the tenant isolation suite.
- Business rules have unit tests that cite their `BR-` IDs; money paths have failure-injection tests.
- Financial writes are transactional, idempotent where specified, and audited.
- The corresponding document in `docs/` is updated in the same pull request as the code, including diagrams if behaviour changed.
- Screens work on a 360 px wide phone, have loading, empty, and error states, and meet 44 px touch targets.
- Interactive UI uses **shadcn/ui** primitives (or wrappers that compose them); no second component library and no styled raw controls for buttons, inputs, selects, or dialogs (`14-frontend-design.md` §3.0, `20-frontend-architecture.md` §8).
- A Playwright end-to-end test covers the primary journey of the feature.
- No new paid dependency, no secret in the repository, and migrations follow expand-and-contract.

## 11. First vertical slice (week 1-2 of Phase 1)

Build this thin path through the whole stack before broadening: **register, create a household, add one expense with a category, see it on a minimal dashboard**, deployed to staging with the guard chain, validation, audit, and one tenant isolation test. It proves the stack, the conventions, and the deployment early and gives the first real feedback on mobile usability.

## 12. Delivery risks and mitigations

| Risk | Mitigation |
|---|---|
| Scope creep (the brief is large) | The MVP gate in section 6; a written "not now" list; Phase 4 to 6 items need a justification to move earlier |
| Financial logic bugs | Worked example as a test, property tests for payments, integrity-check job, restore drill, beta households comparing against their own records |
| Reminder scheduler defects | Layered duplicate prevention (`10-reminders-notifications.md`), crash-injection tests, staging soak for at least two weeks before MVP |
| Single-developer bus factor | Documentation in the repository, conventions and templates from Phase 0, no clever abstractions |
| Free SMTP and push limitations | Invite links and in-app notifications are always sufficient; communicate limits in the UI |
| Data loss on a single VPS | Off-site encrypted backups from Phase 1 and monthly restore drills |
| Provider bill formats and Urdu content defeat OCR | OCR deferred and optional |
| Legal and privacy uncertainty | Counsel review before public launch; minimal data collection; deletion and export built in |

## 13. Diagram-to-phase index

| Diagrams | Phase |
|---|---|
| 1 to 7, 57 | 0 |
| 8 to 16 | 1 |
| 17 to 22, 33 to 35, 52 (partial), 53, 54 | 2 |
| 23 to 25, 27 to 32, 36, 45 to 50, 55, 56 | 3 |
| 39 to 44, 45 and 49 (custom reminders) | 4 |
| 37, 38, 51 | 5 |
| 26 | 6 |
