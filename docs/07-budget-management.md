# 07. Budget Management

Covers monthly budgets, category allocation, utilization calculation, overspending alerts, rollover (Phase 5), and forecasting (Phase 5). Diagrams 33-38.

Rules are in `17-business-rules.md` (BR-BUD, BR-RPT). Tables: `budgets`, `budget_categories` in `12-database-design.md`. Endpoints are relative to `/api/v1/households/:householdId`.

## 1. Design summary

| Topic | Decision |
|---|---|
| What a budget is | A monthly **spending plan**: one total plus optional category limits. Not linked to income (BR-BUD-10) |
| What counts as spent | All active expenses in the month, from `expenses` only (BR-BUD-3). Utility bills count only when paid |
| Stored versus computed | Only the plan is stored. **Utilization, remaining, and status are computed on read** (BR-BUD-4), so backdating, edits, and voids can never leave stale numbers |
| Committed and projected | Computed by the reports module, which may read utilities and recurring data. The budget module itself depends only on expenses and categories, keeping the dependency graph acyclic (`02-system-architecture.md`) |
| Alerts | Triggered after an expense change commits, via an in-process event, with an hourly safety-net job. Deduplicated in the database |
| Rollover | Phase 5, off by default, per category, calculated on read, non-cumulative |
| Forecast | Phase 5, deterministic arithmetic over known obligations and trailing averages. No AI |

New assumptions:

| # | Assumption |
|---|---|
| A30 | A budget can be created or edited for the current month through 12 months ahead. Past months are read-only so history cannot be rewritten (the plan can still be viewed) |
| A31 | `expense.changed` is an in-process domain event (EventEmitter2). This is the first justified use of events: it lets the budgets module react to expense changes without the expenses module importing it (which would create a dependency cycle). `NotificationsService` is a lower-level provider that budgets may call |
| A32 | Budget alerts go to OWNER and ADMIN members |
| A33 | Budget suggestions and the forecast use the trailing three **complete** calendar months |
| A34 | The monthly auto-copy uses the most recent earlier budget within the last three months |

## 2. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET | `/budgets/:month` | Budget with utilization (`month` as `YYYY-MM`). 404 if none | Member |
| GET | `/budgets?from=YYYY-MM&to=YYYY-MM` | List budgets and headline utilization | Member |
| PUT | `/budgets/:month` | Create or replace the plan (total plus categories) atomically | ADMIN, OWNER |
| POST | `/budgets/:month/copy-from-previous` | Create from the most recent earlier budget | ADMIN, OWNER |
| DELETE | `/budgets/:month` | Remove a current or future month's plan | ADMIN, OWNER |
| GET | `/budgets/suggestions?month=` | Suggested category limits from trailing averages | ADMIN, OWNER |
| GET | `/budgets/history?months=12` | Budget versus actual per month | Member |
| GET | `/reports/budget-performance?month=` | Utilization plus committed and projected month-end | Member |
| GET | `/reports/forecast?month=` | Next-month estimate (Phase 5) | Member |

---

## 3. Workflow: Monthly budget creation (Diagram 33)

| Item | Detail |
|---|---|
| **Business objective** | Make sure every month has a plan with minimal effort |
| **Actors** | ADMIN, OWNER (manual); scheduled job (auto-copy) |
| **Trigger** | "Set budget" on the dashboard or budget screen; or the monthly job at 00:05 on the 1st (Asia/Karachi) |
| **Preconditions** | No budget yet for the target month |
| **Input data** | Manual: `month`, `totalAmount`, optional categories (workflow 34). Copy: `month` only |
| **Validation** | `month` is `YYYY-MM` within current month to +12 months (A30). `totalAmount` at least 0 and within BR-MNY limits. One budget per household per month (409 `BUDGET_EXISTS` on create; `PUT` is an upsert for existing months) |
| **Authorization** | ADMIN, OWNER |

**Steps (auto-copy job)**

1. For each non-deleted household with `auto_copy_budget = true` and no budget for the new month, find the most recent earlier budget within three months (A34).
2. In one transaction per household: INSERT the budget with the same total, copy category rows (limits and rollover flags) for categories that are still active, audit with `actor = system`.
3. Notify OWNER and ADMIN in-app: "Your February budget was created from January. Review it."
4. If there is nothing to copy, do nothing; the dashboard shows a prompt.

The unique `(household_id, month)` key makes the job safe to run twice, and a household that fails does not stop the others.

```mermaid
flowchart TD
  subgraph Manual["Manual path"]
    A["PUT or POST budget for month"] --> B{"Role ADMIN or OWNER?"}
    B -- No --> B1["403"]
    B -- Yes --> C{"Month within current to +12 months?"}
    C -- No --> C1["422 MONTH_OUT_OF_RANGE"]
    C -- Yes --> D["Allocation validation: Diagram 34"]
  end

  subgraph Auto["Scheduled path: 00:05 on the 1st"]
    J["Job starts"] --> K["Households with auto_copy_budget<br/>and no budget this month"]
    K --> L{"Earlier budget within<br/>last 3 months?"}
    L -- No --> L1["Skip: dashboard will prompt"]
    L -- Yes --> M["BEGIN per household"]
    M --> N["INSERT budgets and budget_categories<br/>copy limits, skip archived categories"]
    N --> O["INSERT audit_logs actor system"]
    O --> P["COMMIT"]
    P --> Q["In-app notification to OWNER and ADMIN"]
    N -- "error" --> R["ROLLBACK household,<br/>log, continue with next"]
  end

  D --> S["INSERT budgets, audit"]
  S --> T["201 budget"]
```

| Item | Detail |
|---|---|
| **API** | `PUT /budgets/:month`, `POST /budgets/:month/copy-from-previous`, `DELETE /budgets/:month` |
| **DB operations** | INSERT `budgets`, `budget_categories`, `audit_logs`; job also INSERT `notifications` |
| **Success** | `201` (created) or `200` (replaced) budget with computed utilization |
| **Failures** | 403; 422 month or amounts; 409 exists (copy endpoint); 404 nothing to copy |
| **Side effects** | Dashboard budget widgets appear. Alerts become possible for the month |
| **Edge cases** | Job runs late after downtime (it processes every household missing the current month's budget, not only "the 1st"). Household created mid-month (no previous budget, so prompt). Previous budget references an archived category (skipped, noted in the notification). Copy requested twice (second returns 409). Delete of a budget removes its category rows but not any expenses |
| **Business rules** | BR-BUD-1, BR-BUD-7, BR-BUD-8 |

---

## 4. Workflow: Category budget allocation (Diagram 34)

| Item | Detail |
|---|---|
| **Business objective** | Split the monthly total into category limits that reflect real household priorities |
| **Actors** | ADMIN, OWNER |
| **Trigger** | Saving the budget form |
| **Preconditions** | Categories exist and are active |
| **Input data** | `totalAmount`, `categories: [{ categoryId, limitAmount, rolloverEnabled? }]`, `updatedAt` (when editing) |
| **Validation** | No duplicate categories; each category active and in this household (`INVALID_REFERENCE`); at most 40 rows; `limitAmount >= 0`; **sum of limits at most total** (BR-BUD-2, 422 `ALLOCATION_EXCEEDS_TOTAL` with `{ total, allocated, excess }`); `rolloverEnabled` rejected until Phase 5 (422 `FEATURE_NOT_AVAILABLE`); stale `updatedAt` gives 409 `STALE_WRITE` |
| **Authorization** | ADMIN, OWNER |

**Helper: suggestions.** `GET /budgets/suggestions?month=` returns, per active category, the average of that category's active expenses over the trailing three complete months (A33), rounded up to the nearest 500, plus the sum. This is a deterministic helper to pre-fill the form; nothing is saved until the user submits.

```mermaid
flowchart TD
  A["Submit budget form"] --> B{"Role ADMIN or OWNER?"}
  B -- No --> B1["403"]
  B -- Yes --> C{"Total valid, month in range?"}
  C -- No --> C1["422"]
  C -- Yes --> D{"No duplicate categories,<br/>all active and in household,<br/>at most 40 rows?"}
  D -- No --> D1["422 INVALID_REFERENCE or CATEGORY_INACTIVE"]
  D -- Yes --> E{"Sum of limits at most total?"}
  E -- No --> E1["422 ALLOCATION_EXCEEDS_TOTAL<br/>shows the excess"]
  E -- Yes --> F["BEGIN"]
  F --> G{"Existing budget?"}
  G -- Yes --> H{"updatedAt matches?"}
  H -- No --> H1["ROLLBACK 409 STALE_WRITE"]
  H -- Yes --> I["UPDATE budgets total"]
  G -- No --> I2["INSERT budgets"]
  I --> J["Diff categories: delete removed,<br/>update changed, insert new"]
  I2 --> J
  J --> K["INSERT audit_logs before and after"]
  K --> L["COMMIT"]
  L --> M["200 or 201: budget with<br/>unallocated and utilization"]
```

| Item | Detail |
|---|---|
| **API** | `PUT /budgets/:month`, `GET /budgets/suggestions` |
| **DB operations** | UPSERT `budgets`; diff `budget_categories`; INSERT `audit_logs` |
| **Success** | `200`/`201` `{ month, totalAmount, allocatedAmount, unallocatedAmount, categories: [...] }` |
| **Failures** | 403; 422; 409 stale; 500 (rollback, plan unchanged) |
| **Side effects** | Utilization and alert thresholds change immediately because they are computed on read. If a raised limit means previously fired alerts no longer apply, they are not retracted (BR-BUD-6). Because the limit is part of the dedupe key, a new alert can fire later if spending reaches the new limit |
| **Edge cases** | Lowering a limit below current spending (allowed; shows as exceeded, and the 100% alert fires on the next evaluation). Removing a category row (its spending still counts in the total, under "no limit"). Two admins saving together (stale write). Total set to 0 with limits 0 (a valid "no spending planned" month). Category later archived (row remains, flagged "archived") |
| **Business rules** | BR-BUD-2, BR-BUD-8, BR-BUD-4 |

---

## 5. Workflow: Budget calculation (Diagram 35)

| Item | Detail |
|---|---|
| **Business objective** | Show how much of the budget is used and what remains, always consistent with the ledger |
| **Actors** | Any member |
| **Trigger** | Dashboard, budget overview, category budgets, any alert evaluation |
| **Input data** | `month` |
| **Validation** | Valid `YYYY-MM` |
| **Authorization** | Any member |

**Formulas (BR-BUD-3)**

| Quantity | Definition |
|---|---|
| `spentTotal` | `SUM(amount)` of active expenses with `expense_date` in the month |
| `spentCategory(c)` | Same, filtered to category `c` |
| `utilization` | `spent / limit` as numeric, shown to one decimal. `null` when `limit = 0` |
| `remaining` | `limit - spent` (negative means over budget; shown as "over by X") |
| `status` | `OK` below 80%, `WARNING` from 80% up to 100%, `EXCEEDED` from 100%. With limit 0: `EXCEEDED` if spent is above 0, else `OK` |
| `noLimitSpent` | `spentTotal - SUM(spentCategory(c))` over categories that have limits |
| `elapsedFraction` | Days elapsed in the month divided by days in the month (for pace display; the current month only) |

Only the money actually paid counts. A half-paid utility bill contributes only its payments (BR-BUD-5). Committed and projected figures come from `GET /reports/budget-performance`, defined in `11-reports-analytics.md`.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API guards
  participant B as BudgetsService
  participant E as ExpensesService
  participant D as PostgreSQL

  C->>A: GET /budgets/2027-02
  A->>A: Authenticate, verify membership
  A->>B: getBudget householdId, 2027-02
  B->>D: SELECT budget and budget_categories
  alt no budget for month
    B-->>C: 404 BUDGET_NOT_FOUND with hint to create or copy
  else budget found
    B->>E: spentByCategory householdId, 2027-02-01 to 2027-02-28
    E->>D: SELECT category_id, SUM amount WHERE ACTIVE and date range
    D-->>E: rows
    E-->>B: totals per category and overall
    B->>B: Compute utilization, remaining, status, noLimitSpent
    B-->>C: 200 budget with figures
  end
```

| Item | Detail |
|---|---|
| **API** | `GET /budgets/:month`, `GET /budgets?from&to`, `GET /budgets/history` |
| **DB operations** | Read-only: budget rows plus one grouped aggregate over `expenses` (`(household_id, category_id, expense_date)` index) |
| **Success** | `200` `{ month, totalAmount, spentTotal, remaining, utilizationPct, status, elapsedFraction, categories: [{ categoryId, name, limit, spent, remaining, utilizationPct, status, archived }], noLimitSpent, unallocated }` |
| **Failures** | 404 no budget; 422 bad month |
| **Side effects** | None |
| **Edge cases** | Backdated expense into a past month changes that month's history on next read, with no stored value to fix. Voided expenses vanish from totals immediately. Expense in an archived category still counts. Month with budget but no spending (0%). Large decimals handled in `numeric`, never floats |
| **Business rules** | BR-BUD-3 to 5, BR-RPT-1, BR-RPT-2 |

---

## 6. Workflow: Budget exceeded notification (Diagram 36)

| Item | Detail |
|---|---|
| **Business objective** | Warn the people who manage the budget when spending nears or passes a limit, once, without spam |
| **Actors** | System; OWNER and ADMIN recipients (A32) |
| **Trigger** | `expense.changed` event after an expense is created, edited, or voided (payments produce expenses, so they trigger it too); plus an hourly safety-net job |
| **Preconditions** | A budget exists for the current month (Karachi) |
| **Input data** | Event: `{ householdId, affected: [{ month, categoryId }] }` |
| **Validation** | Only the **current** month's budget is evaluated. Past-month backdating does not alert |
| **Authorization** | System |

**Thresholds (BR-BUD-6, A24):** 80% and 100%, for the total and for each affected category with a limit.

**Dedupe key** (stored in `notifications.dedupe_key`, unique per user): `BUDGET_{threshold}:{month}:{TOTAL|categoryId}:{limit}`. Including the limit re-arms an alert when the limit changes.

```mermaid
flowchart TD
  A["Expense committed"] --> B["Emit expense.changed after commit"]
  B --> C["BudgetAlerts listener"]
  H["Hourly safety-net job<br/>households with expense changes since last run"] --> C
  C --> D{"Affected month is the current month<br/>and a budget exists?"}
  D -- No --> D1["Stop"]
  D -- Yes --> E["Compute spent for total and affected categories<br/>Diagram 35"]
  E --> F{"Utilization at least 80% or 100%<br/>for any item?"}
  F -- No --> F1["Stop"]
  F -- Yes --> G["Build notification per crossed threshold"]
  G --> I["INSERT notifications for OWNER and ADMIN<br/>ON CONFLICT dedupe_key DO NOTHING"]
  I --> J{"Row inserted?"}
  J -- No --> J1["Already notified: stop"]
  J -- Yes --> K["Create deliveries: IN_APP now,<br/>PUSH and EMAIL per preferences"]
  K --> L["Delivery runner sends,<br/>retries on failure"]
  C -- "Listener error" --> M["Log and continue:<br/>expense request is never failed,<br/>safety-net job retries"]
```

Both thresholds can fire from one expense (a jump from 70% to 105%). The 100% notification is sent and the 80% one is also recorded but suppressed in delivery if the 100% alert for the same item was created in the same evaluation, to avoid two messages for one event.

| Item | Detail |
|---|---|
| **API** | No endpoint. Notifications appear through `GET /notifications` (`10-reminders-notifications.md`) |
| **DB operations** | SELECT aggregates; INSERT `notifications`, `notification_deliveries` with `ON CONFLICT DO NOTHING` |
| **Success** | One in-app notification per threshold per item per month per recipient |
| **Failures** | Listener failure never affects the expense write. The safety-net job re-evaluates and the unique key prevents duplicates. Push failure follows the retry flow (diagram 48) |
| **Side effects** | Badge count; optional push and email |
| **Edge cases** | Voiding an expense lowers utilization (no retraction). Editing a limit re-arms the alert (limit is in the key). Concurrent expenses crossing the threshold at once (unique key, one notification). Recipient who left the household (only active OWNER and ADMIN receive). Month boundary at midnight (current month decided by Karachi date). Budget total 0 (alert only when spent is above 0, at the 100% level) |
| **Business rules** | BR-BUD-6 |

Example text: "Groceries is at 85% of your Rs 30,000 budget (Rs 25,500 spent, Rs 4,500 left)."

---

## 7. Workflow: Monthly budget rollover (Diagram 37, Phase 5)

Rollover is a **read-time calculation**, so there is no end-of-month job that can fail or double-apply. The only write is copying `rollover_enabled` flags when a budget is created (workflow 33).

| Item | Detail |
|---|---|
| **Business objective** | Let unused money in chosen categories (for example groceries or healthcare) benefit the next month |
| **Actors** | ADMIN, OWNER enable it per category; system calculates |
| **Trigger** | Reading a budget whose category row has `rollover_enabled = true` |
| **Preconditions** | Phase 5; earlier month budget exists with that category |
| **Input data** | Current and previous month's budget rows and spending |
| **Validation** | Flag accepted on `PUT` only from Phase 5 |
| **Authorization** | Enable: ADMIN, OWNER. Calculation: automatic |

**Rules (BR-BUD-9, A22)**

- `carryIn(c) = max(0, previousBaseLimit(c) - previousSpent(c))`, where `previousBaseLimit` is the previous month's **base** limit (without its own carry), so carry is not cumulative.
- `effectiveLimit(c) = limit(c) + carryIn(c)` when this month's row has rollover enabled; otherwise `limit(c)`.
- `effectiveTotal = totalAmount + SUM(carryIn)` over rollover-enabled categories, so the total never contradicts its categories.
- Overspending never creates negative carry. No previous budget or no previous row for the category means `carryIn = 0`.

```mermaid
flowchart TD
  A["Read budget for month M"] --> B{"Category row has<br/>rollover_enabled?"}
  B -- No --> B1["effectiveLimit = limit"]
  B -- Yes --> C{"Budget exists for M-1<br/>with this category?"}
  C -- No --> C1["carryIn = 0"]
  C -- Yes --> D["previousSpent = active expenses in M-1<br/>for this category"]
  D --> E["carryIn = max 0, previous base limit minus previousSpent"]
  C1 --> F["effectiveLimit = limit + carryIn"]
  E --> F
  B1 --> G["Continue utilization calculation:<br/>Diagram 35 using effective limits"]
  F --> G
  G --> H["effectiveTotal = total + sum of carryIn"]
```

**Worked example.** Groceries limit Rs 30,000 in both months, rollover on in February. January spent Rs 26,000, so `carryIn` = 4,000 and February's effective limit is Rs 34,000. On 3 February the user enters a forgotten January grocery expense of Rs 2,000 (backdated): January spent becomes 28,000, carry becomes 2,000 and February's effective limit drops to Rs 32,000. This is intended: the plan reflects what January actually cost. If February spending then reaches Rs 30,000, March's carry is `max(0, 30,000 - 30,000) = 0`.

| Item | Detail |
|---|---|
| **API** | `PUT /budgets/:month` (flag), `GET /budgets/:month` (returns `carryIn` and `effectiveLimit`) |
| **DB operations** | Read-only calculation; flags copied at budget creation |
| **Success** | Budget response includes `carryIn`, `effectiveLimit` per rollover category |
| **Failures** | 422 `FEATURE_NOT_AVAILABLE` before Phase 5 |
| **Side effects** | Alert thresholds use effective limits |
| **Edge cases** | Backdated entries into the previous month change the carry (shown with an explanation). Category archived (carry still computed; row flagged). Previous month limit changed late (uses its final value). Chain of months with no budgets (carry 0). Alerts already fired under a smaller effective limit are not retracted |
| **Business rules** | BR-BUD-9, D4 (off by default) |

---

## 8. Workflow: Household expense forecasting (Diagram 38, Phase 5)

| Item | Detail |
|---|---|
| **Business objective** | Answer "how much should I reserve for next month?" without double-counting |
| **Actors** | Any member |
| **Trigger** | Forecast widget or screen |
| **Preconditions** | At least 2 complete months of history for variable estimates (otherwise only known obligations are shown) |
| **Input data** | `month` (default next month) |
| **Validation** | Month is the current month through 3 months ahead |
| **Authorization** | Any member |

**Method (BR-RPT-5, A33)**

1. **Known obligations**: outstanding amount of open bills (including overdue ones, shown as "carried over") with due date in the target month or earlier; `PLANNED` recurring occurrences dated in the target month.
2. **Expected bills not yet received**: for each active utility account with no bill whose due date falls in the target month, estimate using the account's trailing three-bill average `amount_due`. Skipped if the account has fewer than three bills.
3. **Variable spending**: for each category, the average over the trailing three complete months of active expenses with `source_type` in `MANUAL`, `GROCERY_TRIP`, and `MAINTENANCE`. Utility payment expenses and recurring confirmations are excluded because steps 1 and 2 already represent them, so nothing is counted twice. (Before Phase 4 only `MANUAL` exists among the included types.)
4. **Total** = (1) + (2) + (3). Also report a low and high band, taking the variable part from the cheapest and the dearest of the three months.
5. Compare with the target month's budget if one exists.

```mermaid
flowchart TD
  A["GET /reports/forecast?month=2027-03"] --> B{"Member, month in range?"}
  B -- No --> B1["403/404 or 422"]
  B -- Yes --> C["Known: outstanding bills due by end of target month"]
  C --> D["Known: PLANNED occurrences in target month"]
  D --> E["Utility accounts with no bill due in target month"]
  E --> F{"Account has 3 or more bills?"}
  F -- Yes --> F1["Estimate = average amount_due of last 3 bills"]
  F -- No --> F2["No estimate: listed as unknown"]
  F1 --> G["Variable: for each category, average of last 3 complete months<br/>manual, grocery and maintenance expenses"]
  F2 --> G
  G --> H{"At least 2 complete months of history?"}
  H -- No --> H1["Variable part omitted:<br/>return known obligations with notice"]
  H -- Yes --> I["Sum known + expected bills + variable;<br/>low and high from cheapest and dearest month"]
  H1 --> J["Compare with target budget if present"]
  I --> J
  J --> K["200 forecast with labelled components"]
```

| Item | Detail |
|---|---|
| **API** | `GET /reports/forecast?month=` |
| **DB operations** | Read-only aggregates over `utility_bills`, `recurring_occurrences`, `expenses` |
| **Success** | `200` `{ month, estimate, low, high, components: { carriedOver, knownBills, plannedRecurring, expectedBills, variable: [{categoryId, amount}] }, unknown: [accountIds], budget: { total, difference } }`. Every figure is labelled **Projected** (BR-RPT-1) |
| **Failures** | 422; 403/404 |
| **Side effects** | None |
| **Edge cases** | New household (known obligations only, with a clear notice). Household that records electricity manually and also has a bill account (possible overlap; documented as a limitation and the UI lets users exclude a category from variable estimates later). One-off big purchase in a trailing month inflates the average (the low and high band shows the spread). Bills already fully paid in the target month are not "outstanding", but their cash has already left, so they appear in spent, not forecast. Overdue bills are included once, as carried over |
| **Business rules** | BR-RPT-5 (no item appears in both known and estimated parts) |

---

## 9. Tests required

- Calculation: utilization boundaries at 79.9, 80.0, 99.9, 100.0 percent; limit 0; negative remaining; backdated and voided expenses change results immediately.
- Allocation: sum equals total allowed, excess rejected, duplicates rejected, archived categories, stale write.
- Auto-copy job: idempotent, skips existing, handles failure of one household, copies only active categories.
- Alerts: single notification under concurrency, re-arm when limit changes, no alert for past months, listener failure does not fail the expense request, safety-net job creates no duplicates.
- Rollover: carry formula, non-cumulative behaviour, backdating effect, effective total.
- Forecast: no double-counting between bills and variable spending, insufficient-history behaviour.
- Cross-household access returns 404 on every endpoint.

## 10. Consistency notes

- The budget module imports `ExpensesService` (spent by category), `CategoriesService`, and `NotificationsService`. It does not import utilities or recurring data; those figures come from the reports module (matches the dependency diagram in `02-system-architecture.md`, updated for A31).
- All thresholds referenced here are the single constants in section 15 of `17-business-rules.md`.
