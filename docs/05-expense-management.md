# 05. Expense Management

Covers expenses, categories, payment methods, receipts, recurring expenses, and expense reporting. Diagrams 17-22. Financial semantics come from `17-business-rules.md` (`BR-` IDs are referenced throughout); tables from `12-database-design.md`.

All endpoints below are relative to `/api/v1/households/:householdId` and pass through the guard chain described in `04-household-management.md` (workflow 16).

## 1. Summary of design decisions

| Topic | Decision |
|---|---|
| "Delete" | There is no hard delete. Authorized users **void** an expense with a reason (BR-EXP-5, BR-EXP-6). API exposes `POST /expenses/:id/void`, not `DELETE` |
| Linked expenses | Expenses created by utility payments, recurring confirmations, and (later) grocery and maintenance flows are read-only except description, notes, and attachments (BR-EXP-7) |
| Receipts | Uploaded **after** the expense is created (`POST /expenses/:id/attachments`), up to 5 files of 10 MB (A6). A failed upload never loses the expense; the UI offers retry |
| Duplicates | Idempotency key for retries (BR-IDEM) plus a non-blocking "possible duplicate" confirmation (BR-EXP-8) |
| Concurrency | Edits carry `updatedAt`; stale writes get 409 (BR-CON-2) |
| Budget effect | None stored. Budgets compute utilization on read (BR-BUD-4). After every committed expense change an in-process event `expense.changed` is emitted so budget alerts can be evaluated (see `07-budget-management.md`) |
| Search | Filters plus trigram text search on description, keyset pagination |

New assumption: **A26** Each household may store up to 200 MB of attachments in total (MVP quota, adjustable by configuration).

## 2. Lifecycle

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: create
  ACTIVE --> ACTIVE: edit
  ACTIVE --> VOID: void with reason
  VOID --> [*]
```

A voided expense is final. To "restore" one, create a new expense. This keeps the audit trail simple (A18, A23 spirit).

## 3. Endpoints (summary; schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET | `/expenses` | List with filters, search, keyset pagination | Member |
| POST | `/expenses` | Create (requires `Idempotency-Key`) | Member |
| GET | `/expenses/:id` | Details with attachments and linked source | Member |
| PATCH | `/expenses/:id` | Edit | Own (MEMBER), all (ADMIN, OWNER) |
| POST | `/expenses/:id/void` | Void with reason | ADMIN, OWNER |
| GET | `/expenses/:id/history` | Audit trail | ADMIN, OWNER |
| GET | `/expenses/summary` | Aggregates (`groupBy` category, member, paymentMethod, day, month) | Member |
| GET | `/expenses/export.csv` | CSV export with the same filters | Member |
| POST / GET / DELETE | `/expenses/:id/attachments[/:attachmentId]` | Receipts | Uploader or ADMIN+ to delete |
| GET / POST / PATCH | `/expense-categories`, `/expense-categories/:id`; POST `/:id/archive` | Categories | Read: Member. Write: ADMIN, OWNER |
| GET / POST / PATCH | `/payment-methods`, `/payment-methods/:id`; POST `/:id/archive` | Payment methods | Read: Member. Write: ADMIN, OWNER |
| GET / POST / PATCH | `/recurring-expenses[/:id]`; POST `/:id/pause`, `/resume`, `/end` | Rules | Read: Member. Write: ADMIN, OWNER |
| GET | `/recurring-occurrences?status=&from=&to=` | Planned and resolved occurrences | Member |
| POST | `/recurring-occurrences/:id/confirm`, `/skip` | Resolve an occurrence | Member |
| POST | `/recurring-occurrences/:id/unconfirm` | Void the linked expense and return to `PLANNED` | ADMIN, OWNER |

**List filters:** `from`, `to` (dates), `categoryId` (repeatable), `paymentMethodId`, `paidByMemberId`, `createdByMemberId`, `sourceType`, `minAmount`, `maxAmount`, `q` (text), `status` (`ACTIVE` default; `VOID` or `ALL` for ADMIN+), `sort` (`date_desc` default, `date_asc`, `amount_desc`), `cursor`, `limit` (20 default, 100 max). Pagination is keyset on `(expense_date, id)`.

---

## 4. Workflow: Create expense (Diagram 17)

| Item | Detail |
|---|---|
| **Business objective** | Record a cash outflow in three taps: amount, category, save |
| **Actors** | Any household member |
| **Trigger** | "Add expense" |
| **Preconditions** | Active membership; at least one active category (seeded at household creation) |
| **Input data** | `amount` (string), `categoryId`, `expenseDate`, optional `paymentMethodId`, `paidByMemberId`, `description`, `notes`, `confirmDuplicate` (bool). Header `Idempotency-Key` |
| **Validation** | See Diagram 20 |
| **Authorization** | MEMBER, ADMIN, OWNER can create. `householdId` comes from the path and is verified by the guard |

**Steps**

1. Guard chain verifies the membership.
2. Idempotency check: replay a stored response, or reserve the key.
3. Validate the payload (Diagram 20).
4. Run the possible-duplicate check unless `confirmDuplicate` is true.
5. In one transaction: INSERT expense (`source_type = MANUAL`, `created_by_member_id` = actor), INSERT audit, complete the idempotency row.
6. After commit, emit `expense.changed` (budget alerts). Return `201`.
7. Client uploads receipts, if any, against the returned ID.

```mermaid
flowchart TD
  A["POST /expenses with Idempotency-Key"] --> B{"Authenticated member<br/>of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Idempotency key"}
  C -- "Seen, same body" --> C1["Replay stored response"]
  C -- "Seen, different body" --> C2["422 IDEMPOTENCY_KEY_REUSED"]
  C -- "In progress" --> C3["409 REQUEST_IN_PROGRESS"]
  C -- New --> D["Validate payload: Diagram 20"]
  D -- Invalid --> D1["422 VALIDATION_ERROR with field list"]
  D -- Valid --> E{"Similar active expense exists<br/>and confirmDuplicate is false?"}
  E -- Yes --> E1["409 POSSIBLE_DUPLICATE_EXPENSE<br/>with candidates, nothing stored"]
  E -- No --> F["BEGIN transaction"]
  F --> G["INSERT expenses<br/>MANUAL, ACTIVE"]
  G --> H["INSERT audit_logs"]
  H --> I["Store idempotency response"]
  I --> J{"Commit OK?"}
  J -- No --> J1["ROLLBACK, 500 and the key stays reusable"]
  J -- Yes --> K["Emit expense.changed"]
  K --> L["201 Created: expense"]
  L --> M["Client: optional receipt uploads"]
```

| Item | Detail |
|---|---|
| **API** | `POST /expenses` |
| **DB operations** | INSERT `expenses`, `audit_logs`, `idempotency_keys` (one transaction); duplicate-check SELECT before it |
| **Success** | `201` `{ id, amount: "1500.00", expenseDate, category: {id, name}, status: "ACTIVE", createdAt, updatedAt, warnings: [] }` |
| **Failures** | 401/404 access; 400 `IDEMPOTENCY_KEY_REQUIRED`; 422 validation; 409 possible duplicate, in progress; 422 key reused; 429; 500 (rolled back) |
| **Side effects** | Audit entry; budget alert evaluation after commit; dashboard figures change on next read |
| **Edge cases** | Double tap (same key returns the first result). Retry after a timeout where the first attempt committed (replay). Client clock wrong (date comes from the form and is validated against server "today" in Karachi). Category archived between form open and submit (422 `CATEGORY_INACTIVE`). The duplicate 409 does not consume the idempotency key because its transaction never committed. The same key may be reused with `confirmDuplicate: true` |
| **Business rules** | BR-EXP-1 to 3, BR-EXP-8, BR-MNY-1 to 5, BR-DT-4, BR-IDEM-1 to 3 |

---

## 5. Workflow: Expense validation (Diagram 20)

Validation runs in a fixed order and **returns all field errors at once** where fields are independent, so a user fixes the form in one pass. Cross-record checks run only after schema checks pass.

```mermaid
flowchart TD
  A["Incoming payload"] --> B{"Schema valid?<br/>types, required, string lengths"}
  B -- No --> X["422 with every schema error"]
  B -- Yes --> C{"Amount: string, 2 decimals max,<br/>0.01 to 99,999,999.99?"}
  C -- No --> X
  C -- Yes --> D{"Date: not in future,<br/>within 12 months back?"}
  D -- No --> X
  D -- Yes --> E{"Category exists in this household<br/>and is active?"}
  E -- No --> X
  E -- Yes --> F{"Payment method, if given:<br/>same household, active?"}
  F -- No --> X
  F -- Yes --> G{"Paid by, if given:<br/>ACTIVE member of this household?"}
  G -- No --> X
  G -- Yes --> H{"Description under 500,<br/>notes under 2000?"}
  H -- No --> X
  H -- Yes --> I["Validation passed"]
```

| Field | Rule | Error code |
|---|---|---|
| `amount` | Decimal string, positive, max 2 decimals, within limit | `AMOUNT_INVALID`, `AMOUNT_TOO_LARGE`, `AMOUNT_PRECISION` |
| `expenseDate` | `YYYY-MM-DD`, not after today (Karachi), not older than 12 months | `DATE_IN_FUTURE`, `DATE_TOO_OLD` |
| `categoryId` | UUID, same household, active | `CATEGORY_INACTIVE`, `INVALID_REFERENCE` |
| `paymentMethodId` | Optional, same household, active | `INVALID_REFERENCE` |
| `paidByMemberId` | Optional, ACTIVE member of this household. Default: the actor | `INVALID_REFERENCE` |
| `description`, `notes` | Trimmed, bounded | `TEXT_TOO_LONG` |

Foreign references are validated against the **path household**, so an ID from another household returns `INVALID_REFERENCE` and the composite foreign keys in the database back this up (`12-database-design.md` section 5).

---

## 6. Workflow: Update expense (Diagram 18)

| Item | Detail |
|---|---|
| **Business objective** | Correct mistakes while keeping history and preventing lost updates |
| **Actors** | Creator (MEMBER), or ADMIN/OWNER |
| **Trigger** | Edit form submit |
| **Preconditions** | Expense exists in the household and is `ACTIVE` |
| **Input data** | Partial body plus `updatedAt` as read by the client |
| **Validation** | As Diagram 20 for the fields present. Date validated only if changed |
| **Authorization** | MEMBER: only if `created_by_member_id` equals the actor (D5). ADMIN and OWNER: any |

**Steps**

1. Load the expense with `WHERE id AND household_id` (404 otherwise), `FOR UPDATE` in the transaction.
2. Reject if `VOID`, if the actor lacks permission, or if `updatedAt` differs from the stored value.
3. If `source_type` is not `MANUAL`, allow only `description`, `notes`.
4. Validate changed fields; apply; write audit with before and after.
5. After commit, emit `expense.changed` with old and new category and date, so both affected months can be re-evaluated.

```mermaid
flowchart TD
  A["PATCH /expenses/:id with updatedAt"] --> B{"Expense found in<br/>this household?"}
  B -- No --> B1["404 NOT_FOUND"]
  B -- Yes --> C["BEGIN, SELECT FOR UPDATE"]
  C --> D{"Status ACTIVE?"}
  D -- No --> D1["409 EXPENSE_VOID"]
  D -- Yes --> E{"MEMBER and not creator?"}
  E -- Yes --> E1["403 FORBIDDEN"]
  E -- No --> F{"updatedAt matches?"}
  F -- No --> F1["409 STALE_WRITE: reload"]
  F -- Yes --> G{"Linked expense editing<br/>amount, date or category?"}
  G -- Yes --> G1["409 LINKED_EXPENSE<br/>edit via the source record"]
  G -- No --> H{"Changed fields valid?"}
  H -- No --> H1["422 VALIDATION_ERROR"]
  H -- Yes --> I["UPDATE expenses"]
  I --> J["INSERT audit_logs before and after"]
  J --> K["COMMIT"]
  K --> L["Emit expense.changed"]
  L --> M["200 updated expense"]
```

| Item | Detail |
|---|---|
| **API** | `PATCH /expenses/:id` |
| **DB operations** | SELECT FOR UPDATE, UPDATE `expenses`, INSERT `audit_logs` |
| **Success** | `200` full expense with new `updatedAt` |
| **Failures** | 404; 403; 409 void, stale, linked; 422; 500 |
| **Side effects** | Audit; budget evaluation for old and new months; reports change immediately on next read |
| **Edge cases** | Two admins editing simultaneously (second gets `STALE_WRITE`). Old expense (more than 12 months) edited without changing the date: allowed. Moving an expense to another month: both months' utilization change, since neither is stored. Empty patch: 422 `NO_CHANGES`. Setting description to null clears it |
| **Business rules** | BR-EXP-4, BR-EXP-7, BR-CON-2, BR-DT-4 |

---

## 7. Workflow: Void expense (Diagram 19)

"Delete expense" in the brief is implemented as void (BR-EXP-6). This workflow is small, so its diagram is shown together with the lifecycle above.

| Item | Detail |
|---|---|
| **Business objective** | Remove a mistaken or cancelled expense from totals while keeping the audit trail |
| **Actors** | ADMIN or OWNER |
| **Trigger** | "Void expense" with reason |
| **Preconditions** | Expense is `ACTIVE`, `source_type = MANUAL` |
| **Input data** | `reason` (3-300 chars) |
| **Authorization** | ADMIN or OWNER only (D5). MEMBER receives 403 even for their own expense |

```mermaid
flowchart TD
  A["POST /expenses/:id/void with reason"] --> B{"Role ADMIN or OWNER?"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"Found in this household?"}
  C -- No --> C1["404 NOT_FOUND"]
  C -- Yes --> D["BEGIN, SELECT FOR UPDATE"]
  D --> E{"Already VOID?"}
  E -- Yes --> E1["409 ALREADY_VOID"]
  E -- No --> F{"source_type is MANUAL?"}
  F -- No --> F1["409 LINKED_EXPENSE<br/>details.action tells which source action to use"]
  F -- Yes --> G{"Reason valid?"}
  G -- No --> G1["422 VALIDATION_ERROR"]
  G -- Yes --> H["UPDATE status VOID, voided_at, voided_by, void_reason"]
  H --> I["INSERT audit_logs EXPENSE_VOIDED"]
  I --> J["COMMIT, emit expense.changed"]
  J --> K["200 expense with status VOID"]
```

| Item | Detail |
|---|---|
| **API** | `POST /expenses/:id/void` |
| **DB operations** | UPDATE `expenses`, INSERT `audit_logs` |
| **Success** | `200` expense (`status: "VOID"`) |
| **Failures** | 403, 404, 409 `ALREADY_VOID` / `LINKED_EXPENSE`, 422 |
| **Side effects** | Excluded from totals immediately; attachments stay readable; no notification retraction (BR-BUD-6) |
| **Edge cases** | Linked expense from a utility payment: 409 with `action: "VOID_UTILITY_PAYMENT"`. From a recurring confirmation: `action: "UNCONFIRM_OCCURRENCE"`. Double click: second call returns `ALREADY_VOID` (the UI treats it as success) |
| **Business rules** | BR-EXP-5, BR-EXP-6, BR-EXP-7 |

---

## 8. Workflow: Recurring expense creation and lifecycle (Diagram 21)

| Item | Detail |
|---|---|
| **Business objective** | Capture predictable costs (rent, staff salary, internet, school fee) as rules that create reviewable planned occurrences |
| **Actors** | ADMIN or OWNER (create and manage); any member (confirm or skip) |
| **Trigger** | "Make recurring", or Add recurring expense |
| **Preconditions** | Active category; fewer than 50 active rules |
| **Input data** | `name`, `categoryId`, `amount`, `frequency` (`WEEKLY`, `MONTHLY`, `YEARLY`), `intervalCount`, `dayOfMonth` or `weekday`, `startDate`, `endDate`, `autoConfirm`, `paymentMethodId`, `paidByMemberId` |
| **Validation** | `MONTHLY`: `dayOfMonth` 1-31 (defaults to the start date's day; clamped to month end). `WEEKLY`: `weekday` 0-6. `YEARLY`: month and day from `startDate`. `endDate >= startDate`. Amount per BR-MNY. `intervalCount` 1-12 |
| **Authorization** | ADMIN, OWNER |

**Steps**

1. Validate; insert the rule (`ACTIVE`).
2. In the same transaction, generate `PLANNED` occurrences for dates from `max(startDate, today)` to today + 35 days, within `endDate` (`ON CONFLICT DO NOTHING`). No backfill of past dates.
3. A daily job (00:10 Karachi) repeats generation for all active rules and auto-confirms due occurrences of `autoConfirm` rules (including any missed during downtime, using the scheduled date).
4. Reminder generation for planned occurrences belongs to the reminders module (`10-reminders-notifications.md`), which reads them. The expenses module does not call it.

```mermaid
flowchart TD
  A["POST /recurring-expenses"] --> B{"Role ADMIN or OWNER?"}
  B -- No --> B1["403"]
  B -- Yes --> C{"Valid? frequency fields,<br/>dates, amount, category, limit 50"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D["BEGIN transaction"]
  D --> E["INSERT recurring_expenses ACTIVE"]
  E --> F["Compute dates from max of start and today<br/>to today plus 35 days, within end date"]
  F --> G["INSERT recurring_occurrences PLANNED<br/>ON CONFLICT DO NOTHING"]
  G --> H["INSERT audit_logs"]
  H --> I["COMMIT, 201 rule and next occurrences"]

  I -.-> J["Daily job 00:10 Karachi"]
  J --> K["Generate occurrences for all ACTIVE rules"]
  K --> L{"Rule auto_confirm and<br/>occurrence due?"}
  L -- Yes --> M["Create expense RECURRING<br/>occurrence CONFIRMED"]
  L -- No --> N["Stay PLANNED: needs confirmation"]
  M --> O{"Category archived or<br/>creator unusable?"}
  O -- Yes --> P["Leave PLANNED, PAUSE rule,<br/>notify ADMINs"]
  O -- No --> Q["Done"]
```

**Occurrence lifecycle**

```mermaid
stateDiagram-v2
  [*] --> PLANNED: generated
  PLANNED --> CONFIRMED: member confirms or auto-confirm
  PLANNED --> SKIPPED: member skips
  CONFIRMED --> PLANNED: ADMIN unconfirm, expense voided
  SKIPPED --> PLANNED: ADMIN reopens
```

**Confirm** (`POST /recurring-occurrences/:id/confirm`, body `{ amount?, expenseDate?, paymentMethodId?, paidByMemberId? }`, requires `Idempotency-Key`): in one transaction lock the occurrence, require `PLANNED`, create the expense (`RECURRING`, default amount from the occurrence, date from the scheduled date unless overridden, subject to BR-DT-4), set `CONFIRMED` with `expense_id`, audit. A concurrent second confirm sees `CONFIRMED` and returns 409 `OCCURRENCE_NOT_PLANNED`.

| Item | Detail |
|---|---|
| **API** | `POST /recurring-expenses`, `PATCH /recurring-expenses/:id`, `POST .../pause`, `.../resume`, `.../end`, `POST /recurring-occurrences/:id/confirm`, `.../skip`, `.../unconfirm` |
| **DB operations** | INSERT `recurring_expenses`, `recurring_occurrences`, `expenses`; UPDATE occurrences; audit |
| **Success** | `201` rule with `nextOccurrences`; confirm `200` with the expense |
| **Failures** | 403; 422; 409 limit reached, not planned; 404 |
| **Side effects** | Planned occurrences appear on dashboard ("Needs confirmation") and calendar; reminders created by the reminders module; planned amounts are included in forecasts and projected month-end (BR-RPT-5) but never in spent figures (BR-REC-7) |
| **Edge cases** | Monthly on the 31st clamps to the last day. Rule edited: future `PLANNED` occurrences regenerated, resolved ones untouched (BR-REC-8). Rule created with a past start date: no backfill; the UI explains this and offers "add past expenses manually". Server down for days: the job catches up auto-confirms using scheduled dates; planned occurrences are simply generated late. Rule paused and resumed: occurrences between are not generated. Creator later removed from the household: rule continues; expenses record the historical creator, labelled "Auto-recorded" |
| **Business rules** | BR-REC-1 to 9, D6 |

---

## 9. Workflow: Expense reporting (Diagram 22)

Monthly and yearly household reports are documented in `11-reports-analytics.md`. This workflow is the expense-level aggregation they build on.

| Item | Detail |
|---|---|
| **Business objective** | Answer "how much, on what, by whom" for any date range |
| **Actors** | Any member |
| **Trigger** | Expense list totals, category breakdown, CSV export |
| **Input data** | Same filters as the list; `groupBy` |
| **Validation** | `from <= to`; range at most 5 years; `groupBy` in the allowed set |
| **Authorization** | Any member (all household expenses are visible to members) |

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API guards
  participant S as ExpensesService
  participant D as PostgreSQL

  C->>A: GET /expenses/summary?from&to&groupBy=category
  A->>A: Authenticate, verify membership
  A->>S: summarize filters and householdId from context
  S->>S: Validate range and groupBy
  S->>D: SELECT category_id, SUM amount, COUNT group by category<br/>WHERE household_id and status ACTIVE and date range
  D-->>S: rows
  S->>S: Join category names, compute shares as numeric
  S-->>A: total, rows with amount and percentage
  A-->>C: 200 JSON
  Note over C,D: CSV export reuses the same filters and query builder, streamed
  C->>A: GET /expenses/export.csv with filters
  A->>S: export
  S->>D: cursor query ordered by date
  S-->>C: streamed CSV with sanitized cells
```

```sql
SELECT category_id, SUM(amount) AS total, COUNT(*) AS n
FROM expenses
WHERE household_id = $1 AND status = 'ACTIVE'
  AND expense_date BETWEEN $2 AND $3
GROUP BY category_id
ORDER BY total DESC;
```

| Item | Detail |
|---|---|
| **API** | `GET /expenses/summary`, `GET /expenses/export.csv` |
| **DB operations** | Read-only aggregates; supported by `(household_id, category_id, expense_date)` |
| **Success** | `200` `{ from, to, total: "184500.00", groups: [{ key, label, amount, count, percentage }] }` |
| **Failures** | 422 bad range; 429 for exports (max 6 per hour per user); 403/404 |
| **Side effects** | Export event recorded in audit (`DATA_EXPORTED`) |
| **Edge cases** | Empty range returns a zero total, not an error. Percentages sum to 100.0 by assigning rounding remainder to the largest group. CSV cells beginning with `=`, `+`, `-`, or `@` are prefixed with `'` to prevent spreadsheet formula injection. Export capped at 50,000 rows (422 `EXPORT_TOO_LARGE` with advice to narrow filters). Voided rows only when ADMIN+ passes `status=ALL` |
| **Business rules** | BR-RPT-1, BR-RPT-2, BR-RPT-7, BR-RPT-8 |

---

## 10. Categories and payment methods

| Rule | Detail |
|---|---|
| Names | 1-40 characters, unique per household case-insensitively among non-archived rows (409 `NAME_TAKEN`) |
| System categories | Seeded with a `system_key`. They can be renamed, recolored, and hidden (`is_active = false`). They cannot be archived while an active utility account uses them (409 `CATEGORY_IN_USE`) |
| Custom categories | Created by ADMIN or OWNER; up to 60 per household |
| Archiving | Hides from pickers; existing expenses, budgets, and reports keep showing it with an "archived" marker. Archiving a category used by an active budget category row or recurring rule is blocked until they are changed |
| Merge | Not in MVP. Reassigning expenses in bulk is deferred |
| Payment methods | Same rules. Types: `CASH`, `BANK_TRANSFER`, `DEBIT_CARD`, `CREDIT_CARD`, `WALLET`, `OTHER`. Wallets (JazzCash, Easypaisa) and Raast/1Bill are seeded as names with the appropriate type |

## 11. Receipts and attachments on expenses

- Upload: `POST /expenses/:id/attachments` (multipart). Limits and validation follow the generic file flow (`15-security-reliability.md`, workflow 53) and A6: JPEG, PNG, WebP, PDF; 10 MB; at most 5 per expense; household quota 200 MB (A26).
- Who can upload: the expense creator, ADMIN, OWNER. Who can delete: the uploader, ADMIN, OWNER. Deleting is a soft delete (`deleted_at`).
- Download goes through the API (`GET .../attachments/:id`), which re-checks household access every time; there are no public file URLs.
- Voided expenses keep their attachments readable but not editable.

## 12. Tests required

- Create: idempotent replay, key reuse with a different body, duplicate warning and confirm, validation matrix (Diagram 20), cross-household category reference rejected.
- Update: MEMBER own versus other's; linked expense field restrictions; stale write; moving between months.
- Void: MEMBER forbidden; linked expense blocked; double void.
- Recurring: month-end clamping, generation idempotency, catch-up auto-confirm, concurrent confirm, rule edit regenerates only planned future occurrences.
- Reporting: totals exclude voided; CSV formula-injection sanitizing; percentages sum to 100.
- Every endpoint: cross-household access returns 404.
