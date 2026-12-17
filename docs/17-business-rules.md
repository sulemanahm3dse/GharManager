# 17. Business Rules and Financial Correctness

This is the authority for how money is counted. Every module document, API, and report must follow it. Rules have IDs (`BR-...`) so that tests and code comments can reference them.

## 1. Core principle

> **`expenses` is the only source of actual spending.** Bills are liabilities. Payments are cash events that create one linked expense each. Reports and budgets read only active expenses.

Because there is exactly one place where "money left the household" is recorded, double-counting is structurally impossible rather than something every query must remember to avoid.

## 2. Metric definitions

| Metric | Definition | Source | Counts as spending? |
|---|---|---|---|
| **Billed amount** | `amount_due` on a non-void bill: what the provider says is owed (on or before the due date) | `utility_bills` | No |
| **Paid amount** | Sum of active payments on a bill | `utility_payments` (cached in `utility_bills.paid_amount`) | Yes, via the linked expense |
| **Payable as of date d** | `amount_due` if `d <= due_date`, otherwise `COALESCE(amount_due_late, amount_due)` | Derived | No |
| **Outstanding** | For `OPEN` and `PARTIALLY_PAID` bills: `max(0, payable_as_of(today) - paid_amount)`. For `PAID` and `VOID`: 0 | Derived | No: it is a liability |
| **Overdue** | Outstanding > 0 and `due_date < today` | Derived | No |
| **Expense recognition** | An expense counts in the month of its `expense_date` | `expenses` | Yes |
| **Actual cash outflow (spent)** | `SUM(amount)` of `ACTIVE` expenses in a date range | `expenses` | This is the spending metric |
| **Planned future expense** | `PLANNED` recurring occurrences with a future or unconfirmed date | `recurring_occurrences` | No: forecast only |
| **Committed** | Outstanding on bills due in the period + planned occurrences in the period | Derived | No: shown separately |
| **Projected month-end** | `spent + committed` for the current month | Derived | No: it is a projection, labelled as such |

Basis: **cash basis**. A bill billed in January and paid in February is February spending.

## 3. Money and number rules

| ID | Rule |
|---|---|
| BR-MNY-1 | All amounts are PKR with two decimal places, stored as `numeric(14,2)`. No floating point anywhere, including the frontend (use a decimal library or integer paisa for arithmetic) |
| BR-MNY-2 | The API sends and accepts money as decimal **strings** (`"12500.50"`). Numbers with more than two decimals are rejected (422), not rounded silently |
| BR-MNY-3 | Percentages (budget utilization) are computed on the server in `numeric`, rounded half-up to one decimal for display, and never stored |
| BR-MNY-4 | Expense and payment amounts must be greater than 0 and at most 99,999,999.99. Zero-amount bills are allowed (a provider can bill 0) but cannot be paid |
| BR-MNY-5 | Negative amounts do not exist. Refunds, income, and reversals are out of the MVP (assumption A18). A mistaken entry is **voided**, not offset |
| BR-MNY-6 | One currency per household (PKR). No conversion |

## 4. Date and time rules

| ID | Rule |
|---|---|
| BR-DT-1 | Business dates (`expense_date`, `due_date`, `payment_date`, `reading_date`) are local calendar dates in `Asia/Karachi` (UTC+5; Pakistan currently observes no daylight saving, but the tz database is still used, not a fixed offset) |
| BR-DT-2 | "Today" always comes from `ClockService` using the household timezone, never from the client or the raw server clock |
| BR-DT-3 | A budget or report month is the calendar month: first day inclusive to last day inclusive, compared as plain dates |
| BR-DT-4 | Expense and payment dates cannot be in the future and cannot be more than 12 months in the past (A5). Bill due dates may be in the future |
| BR-DT-5 | System timestamps (`created_at`, `voided_at`) are UTC `timestamptz` |
| BR-DT-6 | Reminders fire at 09:00 local time by default |

## 5. Expense rules

| ID | Rule |
|---|---|
| BR-EXP-1 | Required: amount, category, expense date. Optional: payment method, paid-by member, description, notes, attachments |
| BR-EXP-2 | Category and payment method must belong to the same household and be active. Archived ones remain visible on old records |
| BR-EXP-3 | `paid_by_member` must be an ACTIVE member of the household (or null). Past records keep the reference after the member leaves |
| BR-EXP-4 | **MEMBER** can edit only expenses they created. **ADMIN** and **OWNER** can edit all (D5). Editing records an audit entry with before and after values |
| BR-EXP-5 | **Only ADMIN and OWNER can void** an expense (D5). A reason is required. Voiding is permanent; a voided expense stays visible in history, excluded from totals |
| BR-EXP-6 | Hard deletion does not exist for expenses |
| BR-EXP-7 | **Linked expenses** (`source_type` other than `MANUAL`) are owned by their source. Their amount, date, category, and void status change only through the source record (payment, grocery list, maintenance completion, recurring occurrence). Direct edits are limited to description, notes, and attachments |
| BR-EXP-8 | Duplicate protection: every create call carries an `Idempotency-Key` (see section 11). In addition, a non-blocking warning `POSSIBLE_DUPLICATE_EXPENSE` is returned when an active expense with the same amount, category, and a date within 2 days exists. The user can confirm and save anyway |
| BR-EXP-9 | The search and report filters operate on active expenses by default. A "show voided" toggle exists for ADMIN and OWNER |

## 6. Utility bill rules

| ID | Rule |
|---|---|
| BR-UTL-1 | A bill belongs to one utility account in the same household. Required: billing period start and end, due date, `amount_due` |
| BR-UTL-2 | `billing_period_end >= billing_period_start`; period length at most 366 days; `due_date >= billing_period_start` |
| BR-UTL-3 | `amount_due_late`, if given, must be at least `amount_due` |
| BR-UTL-4 | **Duplicate detection.** A hard block (409 `DUPLICATE_BILL`) when a non-void bill exists for the same account and the same period start and end. A soft warning when another bill for the same account has the same `bill_reference`, or the same `amount_due` and a due date within 7 days |
| BR-UTL-5 | `line_items` are informational (energy charge, taxes, arrears, and so on). The only authoritative amounts are `amount_due` and `amount_due_late`. If line items are provided, the UI warns when their sum differs from `amount_due`, but does not block |
| BR-UTL-6 | Creating or editing a bill does **not** create an expense. It changes no spending figure |
| BR-UTL-7 | A bill's `amount_due` and `amount_due_late` may be edited while status is `OPEN`. When payments exist, edits are allowed only if the new payable amount stays at or above `paid_amount`; status is recomputed afterwards |
| BR-UTL-8 | A bill can be voided only when it has no active payments. Void the payments first. Voiding a bill stops its reminders: the reminder runner re-checks the bill before delivering, and the hourly sync cancels leftovers (A29) |
| BR-UTL-9 | **Unusually high bill.** Flag when `amount_due` is greater than 1.5 times the average `amount_due` of the previous three non-void bills of the same account (needs at least three; ordered by billing period end). If `units_consumed` is present on the new bill and on at least three previous bills, the same test applies to units, and either condition flags it. The flag is advisory. Thresholds are constants for the MVP (A9) |
| BR-UTL-10 | Month-to-month bill comparison uses the **billed amount** grouped by the month of `billing_period_end`. This is a bill analysis, separate from spending reports, and must be labelled "Billed" |
| BR-UTL-11 | Meter readings: value must be at least the previous reading for the account unless `is_reset` is true (then it starts a new baseline). One reading per account per date. A reading dated earlier than the latest is allowed (backfill), and consumption is recomputed across neighbours. Consumption between readings is derived, never stored |
| BR-UTL-12 | Units are configured per utility type (kWh for electricity; m3 or MMBTU for gas; litres or m3 for water). The unit is stored on the account and never converted |
| BR-UTL-13 | No provider-specific rules exist in code. Providers are rows; everything provider-specific is data (line items, reference formats) |

## 7. Utility payment rules (the critical section)

| ID | Rule |
|---|---|
| BR-PAY-1 | A payment belongs to exactly one bill and carries amount, payment date, optional method, payer, and reference |
| BR-PAY-2 | Amount must be greater than 0, with at most two decimals |
| BR-PAY-3 | `payment_date` must not be in the future, must be at least `billing_period_start`, and is within the 12-month window |
| BR-PAY-4 | **Overpayment is rejected** (D7). The rule: `paid_amount_before + amount <= payable_as_of(payment_date)`. Violations return 422 `BILL_OVERPAYMENT` with `maxAllowedAmount` so the UI can offer a one-tap "pay remaining" |
| BR-PAY-5 | **Partial payments** are allowed. Status becomes `PARTIALLY_PAID` when `0 < paid_amount < payable` |
| BR-PAY-6 | **Settlement.** After every payment or void, recompute: let `d` be the latest `payment_date` among active payments. If `paid_amount >= payable_as_of(d)` the status is `PAID`; if `paid_amount > 0` otherwise `PARTIALLY_PAID`; with no active payments `OPEN`. Because settlement is judged at the latest payment date, a bill paid in full on time stays `PAID` after the due date passes, and a bill completed late is settled against the late amount |
| BR-PAY-7 | A bill with `amount_due = 0` cannot receive payments and is set to `PAID` at creation |
| BR-PAY-8 | A `PAID` or `VOID` bill rejects further payments with 409 `BILL_ALREADY_PAID` or `BILL_VOID` |
| BR-PAY-9 | **Atomic recording.** In one database transaction: lock the bill row (`FOR UPDATE`), validate BR-PAY-3 to 8, insert the linked expense, insert the payment, update `paid_amount` and `status`, write the audit entry, complete the idempotency record. If any step fails, nothing is stored |
| BR-PAY-10 | **Linked expense content.** `amount` = payment amount; `expense_date` = payment date; `category` = the account's expense category; `paid_by` and `payment_method` copied from the payment; `source_type = UTILITY_PAYMENT`; description generated, for example "K-Electric, bill for Jan 2027" |
| BR-PAY-11 | **Voiding a payment** (ADMIN and OWNER, reason required) voids its linked expense in the same transaction and recomputes the bill (BR-PAY-6). The expense cannot be voided on its own (BR-EXP-7) |
| BR-PAY-12 | Payments are **not editable**. To correct one, void it and record a new one. This keeps the audit trail simple and the status logic provable |
| BR-PAY-13 | Concurrency: two simultaneous payments on one bill serialize on the bill row lock. The second validates against the updated `paid_amount`. Both succeed only if the total still fits |
| BR-PAY-14 | Who can record payments: any member (OWNER, ADMIN, MEMBER). Who can void: ADMIN and OWNER |
| BR-PAY-15 | When a payment makes the bill `PAID`, no further reminder for it is delivered: the reminder runner re-checks the bill's status before delivering and the hourly sync cancels leftovers (A29) |
| BR-PAY-16 | The system records payments; it never moves money and never contacts a utility company or bank |

## 8. Recurring expense rules

| ID | Rule |
|---|---|
| BR-REC-1 | A recurring expense is a **rule** (amount, category, frequency, start, optional end). It never counts as spending by itself |
| BR-REC-2 | The daily job generates `PLANNED` occurrences up to 35 days ahead, never for dates before today. A unique key `(rule, scheduled_date)` makes generation idempotent |
| BR-REC-3 | Monthly rules use `day_of_month`; days beyond the month end clamp to the last day (31 becomes 28 or 29 in February) |
| BR-REC-4 | **Confirmation (default, D6).** A member taps Confirm on a planned occurrence, can adjust the amount, and an expense is created with `source_type = RECURRING` dated the scheduled date (or today if the user chooses). The occurrence becomes `CONFIRMED` with the expense linked. One transaction, row locked |
| BR-REC-5 | **Skip** marks the occurrence `SKIPPED`. No expense is created |
| BR-REC-6 | **Auto-confirm** rules (for example rent, if opted in): on the scheduled date the job creates the expense at the rule amount, with `created_by` set to the rule creator and `resolved_by` null. This is visibly labelled "Auto-recorded" and can be voided |
| BR-REC-7 | An occurrence left `PLANNED` after its date shows as "Needs confirmation" and is never counted as spending until confirmed |
| BR-REC-8 | Editing a rule changes only future `PLANNED` occurrences (they are regenerated); confirmed and skipped ones are untouched. Pausing stops generation. Ending sets `ENDED` and removes future planned occurrences |
| BR-REC-9 | Confirming an occurrence whose date already has a similar manual expense triggers the same duplicate warning as BR-EXP-8 |

## 9. Budget rules

| ID | Rule |
|---|---|
| BR-BUD-1 | One budget per household per calendar month: a total amount and optional category limits |
| BR-BUD-2 | The sum of category limits must not exceed the total (422). A difference is "unallocated" |
| BR-BUD-3 | **Spent (total)** = `SUM(amount)` of all active expenses in the month, regardless of category limits. **Spent (category)** = the same, filtered by category. Utilization = spent / limit. Remaining = limit minus spent, shown as negative "over by X" when exceeded |
| BR-BUD-4 | Utilization is **computed on read** and never stored. Backdated entries and voids therefore change it automatically with no drift |
| BR-BUD-5 | **Partially paid bills.** Only the money actually paid (via payment expenses) counts as spent. The unpaid balance is shown separately as committed, and projected month-end spending is `spent + committed` |
| BR-BUD-6 | **Alerts** fire when utilization first crosses 80% and again at 100%, per category and for the total, per month (assumption A24). Deduplicated by `dedupe_key` (for example `BUDGET_100:2027-02:CATEGORY:uuid`). Alerts are evaluated when an expense is created, edited, or voided, only for the current month's budget. Voiding that drops utilization below a threshold does not retract the notification |
| BR-BUD-7 | **Monthly creation.** If `auto_copy_budget` is on, at 00:05 on the first day of each month the job copies the previous month's total and category limits when no budget exists yet. If there is none to copy, the dashboard prompts the user. Creation is idempotent (unique `(household, month)`) |
| BR-BUD-8 | Only ADMIN and OWNER can create or edit budgets. Mid-month edits are allowed and audited |
| BR-BUD-9 | **Rollover (Phase 5, off by default per D4).** If enabled for a category: `carry_in = max(0, previous_month_limit - previous_month_spent)`, effective limit = `limit + carry_in`. Carry is **not cumulative** beyond one month (assumption A22). Overspending never creates negative carry |
| BR-BUD-10 | A budget is a **spending plan**, not tied to income. Income is not tracked in the MVP |

## 10. Reporting, dashboard, and forecast rules

| ID | Rule |
|---|---|
| BR-RPT-1 | Every figure on the dashboard and reports carries a label that says which metric it is: **Spent** (cash outflow), **Billed**, **Outstanding**, **Planned**, or **Projected** |
| BR-RPT-2 | **Spent** figures, category breakdowns, trends, and CSV exports come from active expenses only |
| BR-RPT-3 | Utility analysis (consumption, bill comparison) uses bills and meter readings. It never adds billed amounts to spent figures |
| BR-RPT-4 | Dashboard widgets: **Spent this month**; **Budget remaining**; **Upcoming and overdue bills** (outstanding > 0, due within 14 days or overdue); **Outstanding total**; **Planned and needing confirmation**; **Recent transactions**; **Category breakdown**; **Month-over-month**: compares spent for the same day-of-month span of the previous month, so a partial month is not compared to a full one |
| BR-RPT-5 | **Forecast (Phase 5).** Next-month estimate = known obligations + estimated variable spending. Known: outstanding bills due next month and planned occurrences next month. Variable: trailing three-month average of active spending per category, **excluding** spending already represented by a known obligation (for example electricity is represented by its bill, so it is not also estimated from history when a bill is known). For utility accounts with no bill yet for next month, estimate from the account's trailing three-bill average, not from expenses. An item is never in both parts |
| BR-RPT-6 | Reports are computed from the database at request time for the MVP. No materialized summary table until measurements justify it |
| BR-RPT-7 | Voided and other inactive records are excluded everywhere unless the report explicitly says "including voided" |
| BR-RPT-8 | CSV exports use the same queries as the screens, so on-screen totals and exported totals cannot differ |

## 11. Duplicate submission and concurrency

| ID | Rule |
|---|---|
| BR-IDEM-1 | Expense creation, payment creation, recurring confirmation, and list completion require an `Idempotency-Key` header (client UUID, generated when the form opens, reused on retry) |
| BR-IDEM-2 | First request: insert the key row as `IN_PROGRESS` inside the business transaction, store the response on success. Same key and same body: return the stored response (`200`/`201`, header `Idempotent-Replay: true`). Same key and different body: 422 `IDEMPOTENCY_KEY_REUSED`. Same key still in progress: 409 `REQUEST_IN_PROGRESS` |
| BR-IDEM-3 | Keys expire after 24 hours |
| BR-CON-1 | Row locks (`FOR UPDATE`) serialize operations that read-then-write a balance: bills (payments), recurring occurrences (confirm), shopping lists (complete), maintenance tasks (complete) |
| BR-CON-2 | Optimistic concurrency for edits: update requests include `updatedAt` (or a version). A stale write returns 409 `STALE_WRITE`, and the UI offers to reload |

## 12. Double-counting prevention

| Scenario | Prevention |
|---|---|
| Bill recorded, then paid | The bill never creates an expense. Only the payment does |
| One payment recorded twice | Idempotency key; plus the BR-PAY-4 cap catches true duplicates that exceed the balance |
| Payment recorded **and** the user also types a manual expense for the same cash | Warning BR-EXP-8; reports show "Linked" and "Manual" badges. Cannot be fully prevented without the user's input, so the warning is the control |
| Grocery trip completed and a manual "Groceries" expense entered | Same warning. The shopping list completion creates one expense for the actual total |
| Recurring rent confirmed twice | Occurrence row lock plus `UNIQUE expense_id` |
| Linked expense voided separately from its payment | Blocked (BR-EXP-7) |
| A bill counted as "spent" in reports | Reports never read `utility_bills` for spent figures (BR-RPT-2, BR-RPT-3) |
| Projected totals adding the same obligation twice | BR-RPT-5 exclusion rule |

## 13. Void and cascade rules

| Action | Effect | Who |
|---|---|---|
| Void manual expense | Expense becomes `VOID` | ADMIN, OWNER |
| Void utility payment | Payment `VOID`, linked expense `VOID`, bill recomputed, audit | ADMIN, OWNER |
| Void bill | Allowed only with no active payments; reminders cancelled | ADMIN, OWNER |
| Undo a recurring confirmation (`POST /recurring-occurrences/:id/unconfirm`) | Linked expense `VOID`; the occurrence returns to `PLANNED` so it can be re-confirmed or skipped. The expense cannot be voided directly (BR-EXP-7) | ADMIN, OWNER |
| Reopen a completed shopping list (`POST /shopping-lists/:id/reopen`, Phase 4) | Linked expense `VOID`, list returns to `OPEN`, list's `expense_id` cleared | ADMIN, OWNER |
| Void the latest maintenance completion (`POST /maintenance-completions/:id/void`, Phase 4) | Completion and linked expense `VOID`, task due date and status restored | ADMIN, OWNER |
| Archive category, payment method, or account | Hidden from pickers; history preserved. Archiving an account with unpaid bills is blocked | ADMIN, OWNER |

## 14. Permission summary for financial actions

| Action | OWNER | ADMIN | MEMBER |
|---|:-:|:-:|:-:|
| Create expense, bill, payment, meter reading | Yes | Yes | Yes |
| Edit expense | All | All | Own |
| Edit bill | Yes | Yes | Own, while `OPEN` and unpaid |
| Void expense, payment, bill | Yes | Yes | No |
| Manage budget, categories, methods, accounts, recurring rules | Yes | Yes | No |
| Confirm or skip a recurring occurrence | Yes | Yes | Yes |
| Export reports | Yes | Yes | Yes |

The full household-level matrix is in `04-household-management.md`.

## 15. Validation constants

| Item | Limit |
|---|---|
| Expense amount | 0.01 to 99,999,999.99 |
| Description / notes | 500 / 2,000 characters |
| Category name | 1-40 characters |
| Attachments per record | 5; 10 MB each; JPEG, PNG, WebP, PDF (A6) |
| Backdating window | 12 months (A5) |
| Recurring generation horizon | 35 days |
| High-bill threshold | 1.5 times the trailing three-bill average (A9) |
| Budget alert thresholds | 80% and 100% (A24) |
| Idempotency key retention | 24 hours |
| Pagination | Default 20, maximum 100 |

## 16. Worked example

**Bill:** K-Electric, billing period 1-31 Jan 2027. `amount_due` 10,000.00 (by the due date), `amount_due_late` 10,500.00, `due_date` 10 Feb 2027. February budget total: 80,000. Spent in February before this bill: 50,000.

| Step | Action | Bill result | February **Spent** | Outstanding |
|---|---|---|---|---|
| 1 | Record the bill on 3 Feb | `OPEN`, paid 0 | 50,000 (unchanged: BR-UTL-6) | 10,000 |
| 2 | Pay 6,000 on 8 Feb | `PARTIALLY_PAID`, paid 6,000 | 56,000 | 4,000 as of 9 Feb |
| 3 | Look on 11 Feb (past due) | still `PARTIALLY_PAID` | 56,000 | **4,500** (payable is now 10,500, minus 6,000) |
| 4 | Try to pay 5,000 on 12 Feb | Rejected: 6,000 + 5,000 = 11,000 > 10,500. `BILL_OVERPAYMENT`, `maxAllowedAmount: "4500.00"` | 56,000 | 4,500 |
| 5 | Pay 4,500 on 12 Feb | Latest payment date 12 Feb, payable 10,500, paid 10,500, so `PAID` | **60,500** | 0 |
| 6 | Void the 4,500 payment on 13 Feb | Payment and its expense `VOID`; paid 6,000; latest payment date 8 Feb, payable 10,000, so `PARTIALLY_PAID` | 56,000 | 4,500 as of 13 Feb |

Total spent for the bill across the lifecycle is 10,500, counted once, in February, even though the bill is for January and was also "billed" at 10,000. The billed-versus-spent difference (the 500 late surcharge) is visible and explainable.

Budget view on 12 Feb after step 5: spent 60,500 of 80,000 (75.6%), remaining 19,500, no 80% alert yet. A later 4,000 expense takes spent to 64,500 (80.6%) and fires the 80% alert once.

## 17. Assumptions added in this document

| # | Assumption |
|---|---|
| A18 | No income, refunds, or negative amounts in the MVP; mistakes are voided |
| A19 | Category limits must sum to at most the total budget |
| A20 | Linked expenses are read-only except description, notes, and attachments |
| A21 | Bills have two payable amounts (on or before the due date, and after), with `payable_as_of(date)` as defined in section 2 |
| A22 | Rollover carries only the previous month's unused amount (non-cumulative) |
| A23 | A payment cannot be edited, only voided and re-entered |
| A24 | Budget alerts fire at 80% and 100% |
| A25 | Possible-duplicate warnings use same amount, same category, and a date within 2 days |
