# 18. Consistency Review and Open Decisions

Final review of the GharManager blueprint (documents 01 to 17, with documents 19 and 20 added afterwards at the owner's request; see section 10). It records what was checked and how, what was fixed, where each of the 57 required diagrams lives, the consolidated MVP scope, and every decision and assumption in one place.

## 1. Result in brief

| Question | Answer |
|---|---|
| Are all 57 required diagrams present? | Yes. Each has a heading carrying its number (section 3). There are 79 Mermaid blocks in total: the 57 workflow and architecture diagrams, supporting state diagrams, 5 ER diagrams, and the class, layering, and data-flow diagrams in documents 19 and 20 |
| Do the diagrams parse? | Yes. All 79 blocks parse with the real Mermaid parser (version 10.9.3), and the checker was shown to reject deliberately broken diagrams. GitHub renders with a newer Mermaid release, which is backward compatible for these diagram types, but open the files once in GitHub or Mermaid Live Editor to confirm the visual layout |
| Do documents agree with each other? | After the fixes in section 4, yes on every check that can be automated (section 2). Semantic consistency (rules, state machines, money flows) was checked by cross-reading and is recorded in section 4, but it has not been tested with code |
| Is this implemented or tested? | **No.** This is a design. Performance figures are targets, effort figures are rough, and the Prisma and platform details listed in section 8 should be proven with a short spike before Phase 1 |
| What needs the owner's decision? | Section 7 lists the open decisions, with a recommendation and a default for each |

## 2. Checks performed

| Check | Method | Result |
|---|---|---|
| Mermaid syntax | Parsed every ` ```mermaid ` block in README and docs with the Mermaid 10.9.3 parser under jsdom. Sanity test: intentionally invalid flowchart, sequence, state, and ER inputs were rejected | 79 of 79 blocks valid (re-run after documents 19 and 20 were added) |
| Diagram coverage | Extracted `(Diagram N)` from headings and compared with 1 to 57 | None missing, none duplicated |
| Assumption and decision references | Compared every `A#` and `D#` reference with its definition | No dangling references. Some assumptions are defined in prose rather than a table row; section 6 consolidates all of them |
| Business-rule references | Compared every `BR-` reference with the rules in `17-business-rules.md` | All references resolve |
| Endpoints cited in module documents | Compared each cited `METHOD /path` with `13-api-specification.md` | One real mismatch (fixed). The remaining hits were shorthand such as `[/download]` |
| Error codes | Compared backticked codes in module documents with the registry in `13-api-specification.md` | No code used but unregistered |
| Tables and columns | Compared names in "DB operations" rows with `12-database-design.md`, and checked every table is used somewhere | All tables exist and are used; all referenced columns exist |
| Stale references | Searched for "Part N" wording left over from the staged writing | Replaced with document references |
| Fence integrity | Checked every code fence is closed | OK |

## 3. Diagram index (all 57)

Types: **F** flowchart, **S** sequence, **St** state. "+St" means a supporting state diagram sits beside the main one. Phase is the roadmap phase in which the workflow is built.

| # | Diagram | Document | Type | Phase |
|---|---|---|---|---|
| 1 | Product overview | 01 | F | 0 |
| 2 | High-level system architecture | 02 | F | 0 |
| 3 | Frontend architecture | 02 | F | 0 |
| 4 | Backend modular architecture | 02 | F | 0 |
| 5 | Module dependency | 02 | F | 0 |
| 6 | Deployment architecture | 02 | F | 0 |
| 7 | External service integration | 02 | F | 0 |
| 8 | User registration | 03 | F | 1 |
| 9 | Login, refresh, logout | 03 | S | 1 |
| 10 | Password reset | 03 | F | 1 |
| 11 | Household creation | 04 | F | 1 |
| 12 | Household invitation | 04 | F | 1 |
| 13 | Invitation acceptance and expiration | 04 | F + St | 1 |
| 14 | Member removal and leaving | 04 | F (+ membership St) | 1 |
| 15 | Ownership transfer | 04 | F | 1 |
| 16 | Role-based authorization | 04 | F | 1 |
| 17 | Create expense | 05 | F | 2 |
| 18 | Update expense | 05 | F | 2 |
| 19 | Void ("delete") expense | 05 | F (+ lifecycle St) | 2 |
| 20 | Expense validation | 05 | F | 2 |
| 21 | Recurring expense creation and lifecycle | 05 | F + St | 2 |
| 22 | Expense reporting | 05 | S | 2 |
| 23 | Utility account creation | 06 | F | 3 |
| 24 | Monthly utility bill creation | 06 | F (+ bill St) | 3 |
| 25 | Bill image upload | 06 | F | 3 |
| 26 | OCR extraction and confirmation | 06 | F | 6 |
| 27 | Meter reading submission | 06 | F | 3 |
| 28 | Utility consumption comparison | 06 | F | 3 |
| 29 | Bill payment | 06 | S | 3 |
| 30 | Partial payment (status recomputation) | 06 | F (+ bill St) | 3 |
| 31 | Bill duplicate detection | 06 | F | 3 |
| 32 | Unusually high bill detection | 06 | F | 3 |
| 33 | Monthly budget creation | 07 | F | 2 |
| 34 | Category budget allocation | 07 | F | 2 |
| 35 | Budget calculation | 07 | S | 2 |
| 36 | Budget exceeded notification | 07 | F | 3 |
| 37 | Monthly budget rollover | 07 | F | 5 |
| 38 | Household expense forecasting | 07 | F | 5 |
| 39 | Shopping list creation | 08 | F (+ list St) | 4 |
| 40 | Grocery purchase | 08 | F | 4 |
| 41 | Grocery expense recording | 08 | F | 4 |
| 42 | Maintenance task creation | 09 | F (+ task St) | 4 |
| 43 | Maintenance completion | 09 | F | 4 |
| 44 | Recurring maintenance scheduling | 09 | F | 4 |
| 45 | Reminder creation | 10 | F | 3 (system), 4 (custom) |
| 46 | Scheduled reminder execution | 10 | F (+ St) | 3 |
| 47 | Notification delivery | 10 | F | 3 |
| 48 | Notification retry and failure handling | 10 | St + F | 3 |
| 49 | Reminder cancellation | 10 | F (+ St) | 3 and 4 |
| 50 | Monthly report generation | 11 | S | 3 |
| 51 | Yearly report generation | 11 | F | 5 |
| 52 | Dashboard data aggregation | 11 | S | 2, completed in 3 |
| 53 | File upload and storage | 15 | S | 2 |
| 54 | Data export | 15 | F | 2 |
| 55 | Account deletion | 15 | F | 3 |
| 56 | Household deletion | 15 | F | 3 |
| 57 | API error handling | 15 | F | 0 |
| ERD | Complete ER diagram plus four domain ERDs | 12 | ER | n/a |

**On the earlier plan to merge trivial diagrams (decision D10):** in the end **no required diagram was dropped**. Three are deliberately compact because their logic is small: 19 (void), 30 (it shows status recomputation rather than repeating the payment flow), and 49 (cancellation). Two pairs share a section: 47 with 48, and 13 with its state diagram.

## 4. Inconsistencies found and corrected

Each of these was a real disagreement between documents. They were caught while writing later parts, or in this review, and fixed in the files.

| # | Disagreement | Resolution |
|---|---|---|
| 1 | Early design: expenses would hold a polymorphic `source_id`. Later analysis found no real foreign key was possible | The owning table holds `expense_id` (UNIQUE foreign key); `source_type` stays as a label (docs 12, 17) |
| 2 | Bill creation was described as creating reminders, but reminders are a leaf module | A sync job creates reminders; cancellation is checked at fire time (A29; docs 06, 10, 12, 17) |
| 3 | Budget alerts needed `expenses` to call `budgets`, which would create a dependency cycle | In-process `expense.changed` event (A31); `budgets` may call `notifications` (docs 02, 07) |
| 4 | Recurring confirmation could be voided "directly" yet also be read-only | `unconfirm` endpoint on the occurrence; same pattern for grocery reopen and maintenance undo (docs 05, 08, 09, 17) |
| 5 | Forecast variable estimate used only `MANUAL` expenses, which would drop groceries and maintenance after Phase 4 | Variable part includes `MANUAL`, `GROCERY_TRIP`, `MAINTENANCE` (docs 07, 11) |
| 6 | Integrity check flagged voided expenses that no longer have an owner row | Checks restricted to `ACTIVE` expenses (doc 12) |
| 7 | Maintenance task status had no value for a completed one-off task; recurrence basis and anchor day had nowhere to live | Added `DONE`, `recurrence_basis`, `recurrence_anchor_day`, completion `status` and `previous_due_date` (doc 12) |
| 8 | Delivery runner needed a claim marker; notifications needed structured data for later translation | `locked_at` on deliveries; `data` on notifications (doc 12) |
| 9 | Module endpoints were flat in the brief but need the household in the path for guard coverage | Nested under `/households/:householdId` (docs 04, 13) |
| 10 | OCR shown as server-side in the architecture, but designed browser-side | Architecture updated: browser by default, server adapter optional (A28; docs 02, 06) |
| 11 | Account and household deletion and export were referenced but had no storage | `data_exports` table, `PENDING_DELETION` status, `purge_after` column (doc 12) |
| 12 | `03-user-management` cited the notification-preferences endpoint without its household parameter | Corrected to `/users/me/notification-preferences/:householdId` |
| 13 | `01-product-requirements` listed custom reminders in the MVP; the roadmap and `10-reminders-notifications` place them in Phase 4 | Product requirements corrected to match; recorded as decision D14 |
| 14 | `01-product-requirements` said Urdu is "Later"; the roadmap lists it with Phase 6 | Wording aligned |
| 15 | "Part N" references from the staged delivery | Replaced by document and workflow references |

## 5. Consolidated MVP scope (Phases 0 to 3)

| Area | In the MVP | After the MVP |
|---|---|---|
| Accounts | Register, login, sessions, password reset (needs SMTP), soft email verification, profile, account deletion with cooling-off, account data export | Change of email address, Urdu |
| Households | Multiple households, OWNER/ADMIN/MEMBER, invitation links, removal, leaving, ownership transfer, settings, household deletion with restore, household data export | Fine-grained permissions, optional RLS |
| Expenses | Create, edit, void, categories (custom too), payment methods, receipts, search, filters, recurring rules with confirmation, CSV export | Splitting and settlement, bulk category merge |
| Utilities | Accounts, bills with line items and late amount, payments including partial, void, meter readings, consumption analysis, duplicate and high-bill detection, bill attachments | OCR scanning (Phase 6) |
| Budgets | Monthly budget, category limits, live utilization, suggestions, auto-copy, alerts at 80% and 100% | Rollover and forecast (Phase 5) |
| Dashboard | Spent, budget, bills due, outstanding, needs confirmation, attention, recent, breakdown, month-over-month | Grocery, maintenance, reminder widgets (Phase 4) |
| Reminders | System reminders for bills and recurring expenses; in-app inbox, Web Push (best effort), optional email, preferences, retries | Custom reminders, calendar (Phase 4) |
| Reports | Monthly report, utility and budget performance, CSV exports | Yearly, trends, PDF, forecast (Phase 5) |
| Platform | Audit log, idempotency, tenant isolation suite, backups with restore drill, PWA | Offline writes, native apps |
| Not in the MVP | Groceries, maintenance, calendar, custom reminders, yearly report, forecast, PDF, OCR, natural-language entry, expense splitting, income tracking, payments through banks or utility companies | See roadmap |

## 6. Complete picture, with pointers

| Deliverable | Where |
|---|---|
| Architecture | `02-system-architecture.md` (diagrams 2 to 7), `15-security-reliability.md` |
| Database and complete ERD | `12-database-design.md`: **32 tables**, constraints, indexes, migration order (M001 to M012), void and audit strategy, transaction boundaries, integrity checks |
| API | `13-api-specification.md`: 135 endpoint rows (about 147 operations) in 22 groups, shared schemas, error registry of 106 codes |
| Business and financial rules | `17-business-rules.md`: metric definitions, `BR-` rules, worked example |
| Workflows and diagrams | Section 3 above |
| Frontend design | `14-frontend-design.md`: navigation, patterns, 22 screens plus supporting screens, **shadcn/ui** primitive map (§3.0), assumption A55 |
| Frontend architecture and folder structure | `20-frontend-architecture.md`: monorepo layout, feature-based `apps/web` tree, **mandatory shadcn/ui** (§8), dependency rules, data flow, code conventions, recipes |
| Design patterns and backend code organization | `19-design-patterns.md`: the patterns used for each goal, patterns deliberately not used, `apps/api` folder structure, review checklist |
| Roadmap | `16-development-roadmap.md`: Phases 0 to 6, per-phase scope, database, APIs, screens, diagrams, tests, and definition of done |

### Single-page glossary of the money model

*Billed* is a liability. *Paid* is a payment, which creates exactly one linked expense. *Outstanding* is what is still owed on a bill. *Spent* is the sum of active expenses (cash basis). *Planned* and *Projected* are never counted as spent.

## 7. Open decisions

### 7.1 Decisions made earlier (approved)

D1 Prisma. D2 `expenses` as the single source of truth. D3 Configurable SMTP plus link invitations. D4 Rollover off by default. D5 MEMBER edits own expenses; only ADMIN and OWNER void. D6 Recurring items confirmed with one tap. D7 Overpayment rejected. D8 Application-level tenant isolation. D9 Docker Compose on one VPS. D10 Diagram merges (resolved in section 3).

### 7.2 Decisions that still need your answer

If you do not answer, the **default** applies and is recorded as an assumption.

| # | Decision | Recommendation | Default if unanswered |
|---|---|---|---|
| D11 | Postgres Row Level Security | Defer (a second isolation layer the composite foreign keys already partly provide) | Deferred |
| D12 | Recovery point: accept losing up to 24 hours (nightly dumps) or add WAL archiving | Accept for the MVP; revisit when households depend on it daily | 24 hours |
| D13 | Legal review of privacy position, terms, and consent wording for Pakistan before public launch | Do it; I cannot verify the current legal position | Not done: blocks public launch, not development |
| D14 | Pull custom reminders into the MVP (Phase 3) instead of Phase 4 | Keep in Phase 4: the engine exists, but the MVP is already large | Phase 4 |
| D15 | Hosting: VPS provider and region (good latency to Pakistan), domain name, SMTP provider, and off-site backup target | Choose before Phase 0 ends; all have free or low-cost options | Needs a choice; nothing deployable without it |
| D16 | Ownership transfer: immediate with password (A14) or two-step with acceptance | Immediate | Immediate |
| D17 | Do you need income tracking, refunds, or credits at any point (A18)? | Not in the MVP; budgets stay spending plans | Not included |
| D18 | Who receives budget alerts: OWNER and ADMIN only (A32), or all members | OWNER and ADMIN | OWNER and ADMIN |
| D19 | Digit grouping: Western (1,234,567) or lakh and crore (12,34,567) (A50) | Western now, user option later | Western |
| D20 | Generate an OpenAPI document from the code as the machine-readable twin of `13-api-specification.md` | Yes | Yes |

### 7.3 Assumptions register

All assumptions below are defaults I chose. Unless you object, treat them as approved. Items whose change would be costly later are repeated in section 7.2.

| # | Assumption | Doc |
|---|---|---|
| A1 | Minimum age 18 | 01 |
| A2 | Login by email and password; phone is optional profile data | 01 |
| A3 | Cash-basis accounting: an expense counts in the month of its date | 01 |
| A4 | Budget month is the calendar month in `Asia/Karachi` | 01 |
| A5 | Expenses may be backdated up to 12 months; future dates rejected | 01 |
| A6 | Attachments: JPEG, PNG, WebP, PDF; 10 MB; 5 per record | 01 |
| A7 | Void is permanent but visible | 01 |
| A8 | One currency (PKR) and one timezone per household | 01 |
| A9 | High bill: more than 1.5 times the average of the previous three bills | 01 |
| A10 | Invitation links last 7 days; single-use unless the owner issues a multi-use link | 01 |
| A11 | Email verification is optional and non-blocking | 03 |
| A12 | At most 5 owned and 10 joined households per user | 03 |
| A13 | OWNER invites ADMIN or MEMBER; ADMIN invites MEMBER only | 04 |
| A14 | Ownership transfer is immediate with password re-entry (see D16) | 04 |
| A15 | Changing email address is out of the MVP | 03 |
| A16 | At most 20 active members per household | 04 |
| A17 | A rejoining member reuses their old membership row | 04 |
| A18 | No income, refunds, or negative amounts in the MVP (see D17) | 17 |
| A19 | Category limits sum to at most the total budget | 17 |
| A20 | Linked expenses are read-only except description, notes, attachments | 17 |
| A21 | Bills have an on-time and a late payable amount; the cap depends on the payment date | 17 |
| A22 | Rollover is non-cumulative, one month | 17 |
| A23 | Payments cannot be edited, only voided and re-entered | 17 |
| A24 | Budget alerts at 80% and 100% | 17 |
| A25 | Duplicate warning: same amount and category within 2 days | 17 |
| A26 | 200 MB attachment quota per household | 05 |
| A27 | Consumption derived from readings within 3 days of period boundaries | 06 |
| A28 | OCR runs in the browser by default | 06 |
| A29 | Bill reminders come from the sync job and are cancelled lazily | 06 |
| A30 | Budgets can be created or edited from the current month to 12 months ahead | 07 |
| A31 | In-process `expense.changed` event | 07 |
| A32 | Budget alerts go to OWNER and ADMIN (see D18) | 07 |
| A33 | Suggestions and forecast use the trailing three complete months | 07 |
| A34 | Auto-copy uses the latest budget within the last three months | 07 |
| A35 | Grocery prices are line totals | 08 |
| A36 | Completed shopping lists can be reopened by ADMIN and OWNER | 08 |
| A37 | Recurring maintenance defaults to from-completion; fixed series optional | 09 |
| A38 | Reminder recipients by type | 10 |
| A39 | Fire at 09:00 local, with offsets per type | 10 |
| A40 | Push and email text omits amounts | 10 |
| A41 | Email notifications only to verified addresses, 20 per day | 10 |
| A42 | Delivery retries at 1, 5, 30, 120 minutes | 10 |
| A43 | Reminder occurrences more than 48 hours late are dropped | 10 |
| A44 | System reminder fire times are not user-editable in the MVP | 10 |
| A45 | PDF export from Phase 5 with `pdfmake` | 11 |
| A46 | Household export for OWNER and ADMIN; password required | 15 |
| A47 | Account deletion has a 7-day cooling-off | 15 |
| A48 | In-memory rate limits for a single instance | 15 |
| A49 | HEIC and SVG uploads rejected | 15 |
| A50 | Western digit grouping (see D19) | 14 |
| A51 | Weeks start Monday; no Hijri calendar | 14 |
| A52 | No offline writes in the MVP | 14 |
| A53 | Bottom tab bar: Home, Expenses, Bills, Budget, More | 14 |
| A54 | Dashboard without charts | 14 |
| A55 | shadcn/ui (New York, CSS variables) is the only UI primitive library; screens compose `components/ui` or thin wrappers | 14, 20 |

## 8. Known limits of this blueprint, and what to prove first

**Not done, deliberately:** visual design (colours, type, logo), copywriting and translations, test fixtures, CI and infrastructure scripts, an OpenAPI file, and legal texts.

**Figures that are targets, not measurements:** dashboard and report latencies, effort estimates in the roadmap, and bundle-size budgets.

**Phase 0 spikes (one to two days each) that remove the main technical uncertainty:**

1. **Prisma and PostgreSQL features** used by the design: composite foreign keys including nullable columns, partial unique indexes, check constraints through hand-edited migrations, and `FOR UPDATE SKIP LOCKED` through raw queries inside interactive transactions.
2. **Idempotency and payment path** end to end: the concurrency test in which two payments race for one bill must pass before any other money feature is built.
3. **Scheduler** under restart and two-instance conditions, using the advisory lock and claim pattern.
4. **Web Push on real devices**, including an installed PWA on an iPhone and a low-end Android phone.
5. **Strict CSP with Next.js nonces and a self-hosted Tesseract worker**, if OCR stays on the roadmap.
6. **Backup, encryption, and restore** on the chosen host.

## 9. Reading order for a developer

1. `README.md` and `01-product-requirements.md` (scope and decisions)
2. `17-business-rules.md` (money rules; read twice)
3. `12-database-design.md`
4. `02-system-architecture.md`, `19-design-patterns.md`, and `15-security-reliability.md`
5. `20-frontend-architecture.md` (before creating the repository)
6. `16-development-roadmap.md`
7. For the phase being built: the module document, its API rows in `13-api-specification.md`, and its screens in `14-frontend-design.md` (including the shadcn primitive map in §3.0)

## 10. Additions after the review: design patterns and frontend architecture

Two documents were added after the review at the owner's request.

| Document | What it adds | How it was reconciled with the rest |
|---|---|---|
| `19-design-patterns.md` | A goal-driven selection of patterns (unit of work, functional core, state machines, strategy, ports and adapters, policy-based authorization, idempotent receiver, query objects, queue in the database, and others), the patterns deliberately not used and when to revisit them, the `apps/api` folder structure, and a pull request checklist | Every pattern points to the document that defines its behaviour (`10`, `12`, `15`, `17`). The backend module list was aligned with `02-system-architecture.md`: members and invitations live inside households, recurring inside expenses, the calendar inside reminders, the dashboard inside reports, and a small `exports` module was added to the architecture diagrams |
| `20-frontend-architecture.md` | The industry-standard feature-based structure for Next.js (monorepo, `apps/web` tree, feature internals, shared contract package), enforced dependency rules, data flow, state rules, conventions, a screen-to-route-to-feature map, and a recipe for adding features | The short folder sketch in `02-system-architecture.md` was replaced by a pointer. `14-frontend-design.md` and `16-development-roadmap.md` now point to it. Query-key roots and the invalidation map implement the table in `14-frontend-design.md` section 3.2 |

**UI system clarification (shadcn/ui).** Documents 02, 14, 16, 18 (A55), 19, and 20, plus `CONTRIBUTING.md` and `apps/web/README.md`, now state that **shadcn/ui** is the only UI primitive library for the whole build process: screens compose `components/ui` (or thin wrappers); missing primitives are added with `shadcn add`; no second kit and no styled raw interactive controls in features.

All 79 diagrams were re-parsed after these additions. The cross-checks in section 2 do not cover the new documents' code sketches, which are illustrative and have not been compiled.

**Decision change after the review: repositories everywhere.** The documents first said "repository only where justified" (the wording of the original brief). They now require one concrete repository per module for **all** database access, household-scoped and transaction-aware, with no generic base class and no interface per repository, so that tenant isolation is enforced in one place (`19-design-patterns.md` section 3.12). Updated: documents 02, 15, 16, and 19.
