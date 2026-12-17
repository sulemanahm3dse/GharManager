# 11. Reports and Analytics

Covers the dashboard, the monthly and yearly household reports, trend and utility analyses, budget performance, the forecast, and exports. Diagrams 50-52.

All figures follow `17-business-rules.md` (BR-RPT, BR-BUD). Endpoints are relative to `/api/v1/households/:householdId`.

## 1. Design summary

| Topic | Decision |
|---|---|
| Source of truth | Spent figures come only from active `expenses` (BR-RPT-2). Bills and readings feed utility analysis only (BR-RPT-3) |
| Labels | Every number is tagged **Spent**, **Billed**, **Outstanding**, **Planned**, or **Projected** in the API (`metric` field) and in the UI (BR-RPT-1) |
| Computation | Live SQL at request time. No summary tables, no caches (BR-RPT-6), and therefore no stale numbers. Revisit only if `EXPLAIN` on realistic data proves it necessary |
| Module placement | A `reports` module depends on `expenses`, `budgets`, `utilities`, `categories`, and (from Phase 4) `groceries` and `maintenance`, and nothing depends on it |
| Money format | Decimal strings; percentages computed in `numeric` and rounded to one decimal at the edge. Rounded shares are corrected so groups sum to 100.0 |
| Exports | CSV in the MVP (the same query builders as the screens, BR-RPT-8). PDF in Phase 5 using `pdfmake` on the server (pure Node, no headless browser) (A45) |
| Reports are live | A past month's report can change if someone later backdates or voids an expense. Each response carries `generatedAt`. There is no month-closing in the MVP (A44) |

New assumptions: **A44** no month-closing or frozen snapshots. **A45** PDF export in Phase 5 via `pdfmake` (revisit when Urdu and right-to-left text arrive, since `pdfmake` has limited RTL support).

## 2. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Phase | Role |
|---|---|---|---|---|
| GET | `/dashboard` | All dashboard widgets in one response (`?widgets=` to refetch some) | 2+ | Member |
| GET | `/reports/monthly?month=YYYY-MM` | Monthly household report | MVP | Member |
| GET | `/reports/yearly?year=YYYY` | Yearly household report | 5 | Member |
| GET | `/reports/trends?months=12&groupBy=category` | Trends and rising categories | 5 | Member |
| GET | `/reports/utilities?from&to` | Billed, paid, outstanding, units per account and type | 3+ | Member |
| GET | `/reports/budget-performance?month=` | Utilization plus committed and projected | 2+ | Member |
| GET | `/reports/recurring-summary` | Recurring commitments, monthly equivalent | 5 | Member |
| GET | `/reports/forecast?month=` | Next-month estimate (`07-budget-management.md`) | 5 | Member |
| GET | `/reports/export.csv?type=&from&to` | `type` in `expenses`, `category-summary`, `utility-bills`, `budget` | MVP | Member |
| GET | `/reports/monthly.pdf?month=`, `/reports/yearly.pdf?year=` | PDF export | 5 | Member |

CSV exports are rate-limited (6 per hour per user), capped at 50,000 rows, written with formula-injection protection, and audited as `DATA_EXPORTED`.

---

## 3. Workflow: Dashboard data aggregation (Diagram 52)

| Item | Detail |
|---|---|
| **Business objective** | Show what matters now in one screen load: money out, budget left, what is due, what needs action |
| **Actors** | Any member |
| **Trigger** | Opening the dashboard, pull to refresh, or invalidation after a mutation |
| **Preconditions** | Active membership |
| **Input data** | Optional `widgets` list |
| **Validation** | `widgets` values must be known keys |
| **Authorization** | Any member |

**Widgets** (each is independent; a widget appears once its phase has shipped)

| Key | Content | Metric | Source and rule |
|---|---|---|---|
| `spentThisMonth` | Month-to-date total and count | Spent | Active expenses, `expense_date` in the current Karachi month |
| `categoryBreakdown` | Top 6 categories plus "Other" | Spent | Same grouped query as above (one query serves both widgets) |
| `monthOverMonth` | Change versus the **same day span** of the previous month, absolute and percent | Spent | If today is the 31st and last month had 30 days, the span ends at that month's last day. Percent is `null` when the base is 0 |
| `budget` | Total, spent, remaining, status, top 3 categories by utilization, elapsed fraction | Spent | `07-budget-management.md`. Absent with a "Set budget" prompt when none exists |
| `upcomingBills` | Open bills overdue or due within 14 days, sorted by due date | Outstanding | Outstanding as defined in BR section 2; overdue flagged; unusually high flagged |
| `outstandingTotal` | Sum of outstanding across open bills | Outstanding | Separate from spent, explicitly labelled |
| `needsConfirmation` | `PLANNED` recurring occurrences dated today or earlier, plus next 7 days | Planned | Count and the first five, each with a Confirm action |
| `recentTransactions` | Latest 10 active expenses | Spent | Includes source badge (manual, utility payment, recurring, grocery) |
| `attention` | Unusually high bills, overdue bills, budgets over 80% | n/a | Deterministic rules, ordered by severity |
| `groceries` (Phase 4) | Open lists, items left, this month's trip total | Spent | `08-grocery-management.md` |
| `maintenance` (Phase 4) | Overdue and due within 14 days | n/a | `09-maintenance-management.md` |
| `upcomingReminders` (Phase 4) | Next 7 days of calendar events | n/a | `10-reminders-notifications.md` |
| `unreadNotifications` | Unread count for this household | n/a | |

**Behavior.** Widgets are computed concurrently with a concurrency limit of 4 and a per-widget timeout of 2 seconds. A failing or slow widget returns `{ status: "error" }` while the rest render; the client retries just that widget with `?widgets=key` through TanStack Query. The response is `Cache-Control: private, no-store`, while the client uses a 30-second `staleTime` and invalidates the dashboard key after expense, bill, payment, budget, and occurrence mutations.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant G as Guards
  participant R as DashboardService
  participant X as Domain services
  participant D as PostgreSQL

  C->>G: GET /dashboard
  G->>G: Authenticate, verify membership
  G->>R: build householdId, today in Karachi
  par spent and categories
    R->>X: ExpensesService.monthSummary
    X->>D: SUM by category, current month
    D-->>X: rows
  and previous span
    R->>X: ExpensesService.spanTotal
    X->>D: SUM for same day span last month
    D-->>X: total
  and budget
    R->>X: BudgetsService.getBudget
    X->>D: budget rows then reuse month summary
  and bills
    R->>X: UtilitiesService.upcoming
    X->>D: open bills due within 14 days or overdue
    D-->>X: rows with outstanding
  and occurrences
    R->>X: ExpensesService.planned
    X->>D: PLANNED occurrences due or within 7 days
  and recent
    R->>X: ExpensesService.recent
    X->>D: latest 10 active
  end
  R->>R: Derive attention items and month over month
  Note over R: Each widget has its own timeout and try/catch
  R-->>C: 200 widgets with status ok or error per widget
```

| Item | Detail |
|---|---|
| **API** | `GET /dashboard`, `GET /dashboard?widgets=budget,upcomingBills` |
| **DB operations** | About 8 read-only queries, each index-backed (`12-database-design.md` section 6); no writes |
| **Success** | `200` `{ generatedAt, today, widgets: { key: { status: "ok", metric, data } } }` |
| **Failures** | 401/404; per-widget `error` entries rather than a failed request; 500 only if guards or the household lookup fail |
| **Side effects** | None |
| **Edge cases** | New household with no data (every widget returns an empty state, not an error). Month rollover at midnight Karachi (the server decides the current month, so a tab left open crosses over correctly on the next fetch). Household with 5 years of data (queries are month-bounded). Budget exists but category deleted or archived (row flagged). Timeouts leave the other widgets intact |
| **Business rules** | BR-RPT-1, BR-RPT-4 |

---

## 4. Workflow: Monthly report generation (Diagram 50)

| Item | Detail |
|---|---|
| **Business objective** | Give the household a clear monthly picture of money out, budget performance, bills, and recurring commitments |
| **Actors** | Any member |
| **Trigger** | Opening Reports, choosing a month, or exporting |
| **Preconditions** | None (an empty month yields a zero report) |
| **Input data** | `month` |
| **Validation** | `YYYY-MM`, not after the current month, not before 2000-01 |
| **Authorization** | Any member |

**Sections** (all computed from the household's data for the month)

| Section | Content | Metric |
|---|---|---|
| Summary | Spent total, expense count, daily average (over elapsed days for the current month, over the full month otherwise), largest 5 expenses, change versus the previous month (same span for the current month, full month otherwise) | Spent |
| Budget | Total, spent, remaining, per-category limit, spent, utilization, status | Spent |
| By category | Amount, share, change versus previous month | Spent |
| By payer and payment method | Amount and share | Spent |
| Utilities | Per account: **billed** (bills whose billing period ends in the month), **paid in month** (active payments dated in the month), **outstanding now**, units and cost per unit when known, change versus previous bill | Billed, Spent, Outstanding |
| Recurring | Occurrences confirmed, skipped, and still planned, with amounts, and an "unconfirmed" count | Spent, Planned |
| Groceries and maintenance (Phase 4) | Trip count, total, average trip; completed tasks and cost | Spent |
| Notes | Data-quality hints (planned occurrences unconfirmed, bills overdue) | n/a |

The report never adds billed amounts to spent amounts, and "Paid in month" appears in the Utilities section as a **subset** of the spent total, labelled so (BR-RPT-3).

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant G as Guards
  participant R as ReportsService
  participant X as Domain services
  participant D as PostgreSQL

  C->>G: GET /reports/monthly?month=2027-02
  G->>R: generate householdId, month
  R->>R: Validate month, derive date range in Karachi
  alt invalid month
    R-->>C: 422 VALIDATION_ERROR
  else valid
    par
      R->>X: spent by category, payer, method, top 5
      X->>D: grouped queries on active expenses
    and
      R->>X: budget with utilization
      X->>D: budget rows and spent
    and
      R->>X: utility bills billed in month, payments in month, outstanding now
      X->>D: queries on bills and payments
    and
      R->>X: recurring occurrences in month
      X->>D: occurrence counts and amounts
    and
      R->>X: previous month figures
      X->>D: grouped totals
    end
    R->>R: Assemble sections, compute shares and changes, fix rounding
    R-->>C: 200 report with generatedAt and metric labels
  end
```

| Item | Detail |
|---|---|
| **API** | `GET /reports/monthly?month=`; CSV via `GET /reports/export.csv?type=category-summary&from&to`; PDF in Phase 5 |
| **DB operations** | Read-only grouped queries; the report is all-or-nothing (unlike the dashboard) so a printed or exported report is never silently incomplete |
| **Success** | `200` `{ month, generatedAt, currency, summary, budget, byCategory, byPayer, byPaymentMethod, utilities, recurring, notes }` |
| **Failures** | 422; 401/404; 500 if any section fails |
| **Side effects** | None for JSON. CSV and PDF exports are audited |
| **Edge cases** | Month with no data (zeros and empty arrays). Current month (partial; the summary says "month to date"). Voided expenses excluded. Utilities billed in one month and paid in another (shows under billed in the first and paid in the second; the outstanding-now column explains the gap). Percent changes with a zero base are `null` with an "n/a" label. Category archived during the month still appears with its name |
| **Business rules** | BR-RPT-1 to 3, 5 (no), 6, 7, 8 |

---

## 5. Workflow: Yearly report generation (Diagram 51, Phase 5)

| Item | Detail |
|---|---|
| **Business objective** | Show the shape of the year: seasonality, biggest costs, budget discipline, utility trends |
| **Actors** | Any member |
| **Trigger** | Opening the yearly report |
| **Preconditions** | None |
| **Input data** | `year` |
| **Validation** | Four-digit year, 2000 to the current year |
| **Authorization** | Any member |

**Sections**

| Section | Content |
|---|---|
| Summary | Year total, average per month (over **elapsed complete months** for the current year, flagged `isPartialYear`), highest and lowest month, change versus the previous year where data exists |
| Monthly series | 12 values of spent, with budget total per month where a budget existed and a flag for months over budget |
| Category by month | Matrix of amounts (12 months by categories), plus year totals and shares |
| Budget discipline | Months over total budget, categories most often over their limit |
| Utilities | Per account: billed per month, year total, average bill, change versus last year, highest bill |
| Recurring | Annual cost of recurring rules (confirmed occurrences in the year) and the monthly-equivalent commitment |
| Top items | Top 10 expenses of the year |

One grouped query returns `(month, category_id, SUM(amount))` for the year (at most 12 times the number of categories rows). Budget and utility sections use their own grouped queries, and everything is assembled in memory.

```mermaid
flowchart TD
  A["GET /reports/yearly?year=2027"] --> B{"Member, year valid?"}
  B -- No --> B1["401, 404 or 422"]
  B -- Yes --> C["Date range 1 Jan to 31 Dec in Karachi"]
  C --> D["Query: SUM amount grouped by month and category<br/>active expenses"]
  C --> E["Query: budgets for the year<br/>and category limits"]
  C --> F["Query: bills by account and month,<br/>payments by month"]
  C --> G["Query: recurring occurrences confirmed<br/>and rule monthly equivalents"]
  C --> H["Query: top 10 expenses"]
  C --> I["Previous year totals for comparison"]
  D --> J["Assemble sections"]
  E --> J
  F --> J
  G --> J
  H --> J
  I --> J
  J --> K{"Current year?"}
  K -- Yes --> K1["Mark isPartialYear,<br/>average over elapsed complete months"]
  K -- No --> L["Use all 12 months"]
  K1 --> M["200 report"]
  L --> M
```

| Item | Detail |
|---|---|
| **API** | `GET /reports/yearly?year=`; PDF `GET /reports/yearly.pdf?year=` |
| **DB operations** | Read-only grouped queries |
| **Success** | `200` yearly report with `generatedAt`, `isPartialYear` |
| **Failures** | 422; 401/404; 500 |
| **Side effects** | None (exports audited) |
| **Edge cases** | Household created mid-year (earlier months are zero and excluded from averages, using the first month with data). Year with budgets in only some months (budget columns blank, not zero). Leap years (month boundaries are dates). Very high category counts (matrix is limited to the top 12 categories plus "Other" in the PDF, full in the JSON) |
| **Business rules** | BR-RPT-1 to 3, 6 to 8, A44 |

---

## 6. Other analyses

**Expense trends** (`GET /reports/trends?months=12&groupBy=category|total`). Returns monthly series for complete months, a 3-month moving average, month-over-month percentage, and `risingCategories`: categories whose spending increased by at least 10% for **three consecutive** months and exceeds Rs 1,000 a month. This answers "Are our expenses increasing?" with a deterministic rule that is easy to explain. Constants live with the other thresholds.

**Utility comparison** (`GET /reports/utilities?from&to`). Per utility type and account: billed total, paid in range, outstanding now, units, average cost per unit, change versus the previous equal-length period. Per-account month series comes from the analysis endpoint in `06-utility-management.md`.

**Recurring summary** (`GET /reports/recurring-summary`). For each active rule: amount, frequency, next occurrence, **monthly equivalent** (monthly: amount divided by interval; weekly: amount times 52 divided by 12 and by the interval; yearly: amount divided by 12 and by the interval), confirmed this year, plus the total monthly commitment. Equivalents are calculated in `numeric` and shown to two decimals.

**Budget performance** (`GET /reports/budget-performance?month=`). Extends the budget response (`07-budget-management.md`) with:

| Figure | Definition | Metric |
|---|---|---|
| `committedBills` | Outstanding of open bills due on or before the month's last day (overdue ones included and labelled "carried over") | Outstanding |
| `plannedRecurring` | `PLANNED` occurrences dated in the month not yet confirmed | Planned |
| `projectedMonthEnd` | `spentTotal + committedBills + plannedRecurring` | Projected |
| `projectedVsBudget` | `totalAmount - projectedMonthEnd` | Projected |

Projection applies to the current and future months only. Because bills and planned occurrences are removed from "committed" as they are paid or confirmed (and enter spent), nothing is counted twice (BR-RPT-5).

**Forecast.** Method and diagram are in `07-budget-management.md`, workflow 38. The variable-spending component uses trailing three-month averages of expenses with `source_type` in `MANUAL`, `GROCERY_TRIP`, and `MAINTENANCE`; utility payments and recurring confirmations are excluded because known and expected bills and planned occurrences already represent them.

## 7. Exports

| Export | Content | Notes |
|---|---|---|
| `expenses` CSV | Date, amount, category, payment method, paid by, created by, source, description, notes, status | Same filters as the list screen. Voided rows only with `status=ALL` (ADMIN, OWNER) |
| `category-summary` CSV | Category, amount, share, count for a range | Same query as the summary |
| `utility-bills` CSV | Account, provider, period, due date, billed, late amount, paid, status, units | Billed, not spent |
| `budget` CSV | Month, category, limit, spent, utilization | |
| PDF (Phase 5) | Monthly and yearly reports as formatted documents | `pdfmake`; fonts bundled; one page-per-section layout |

CSV rules: UTF-8 with a byte order mark so Excel reads rupee symbols and Urdu text, `\r\n` line endings, ISO dates, decimal point amounts without thousands separators, and any cell starting with `=`, `+`, `-`, or `@` prefixed with a single quote. Whole-household data export for account portability is a separate flow (`15-security-reliability.md`, workflow 54).

## 8. Performance notes

- Queries are bounded by month or year ranges and use the indexes in `12-database-design.md` section 6.
- Target: monthly report under 500 ms and dashboard under 800 ms server time (p95) for 5 years of data (about 1,200 expenses).
- Validate with `EXPLAIN ANALYZE` on a seeded database before the end of Phase 2 (dashboard) and Phase 5 (yearly). Add a summary table only if measurements demand it, and then as a rebuildable cache, never as a source of truth.

## 9. Tests required

- Golden-file tests: a seeded household with known data must produce exact monthly and yearly numbers, including the worked example in `17-business-rules.md` section 16.
- Metric separation: a billed but unpaid bill appears in Billed and Outstanding, never in Spent; a payment appears once in Spent.
- Month-over-month span clamping (31st versus 30-day month, February, leap years).
- Rounding: shares always sum to 100.0.
- Dashboard: one widget failing or timing out leaves the others intact; empty household renders all empty states.
- Budget performance: projection removes items as they are paid or confirmed.
- Exports: formula injection sanitizing, row cap, rate limit, audit entry.
- Cross-household access returns 404 on every endpoint.
