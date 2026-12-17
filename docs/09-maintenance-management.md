# 09. Home Maintenance Management (Phase 4)

Maintenance tasks, completion history with costs, and recurring schedules. Diagrams 42-44.

Rules: `17-business-rules.md`. Tables: `maintenance_tasks`, `maintenance_completions` (including the recurrence basis, anchor day, completion status, and previous due date columns in `12-database-design.md`). Endpoints are relative to `/api/v1/households/:householdId`.

## 1. Design summary

| Topic | Decision |
|---|---|
| Task model | One row per task. A **recurring** task stays a single row whose `due_date` advances after each completion; history lives in `maintenance_completions` |
| Money | Estimated cost never counts as spending. Completing a task with an actual cost above 0 creates one linked expense (`source_type = MAINTENANCE`) in the same transaction (D2) |
| Overdue | Derived: status `PENDING` and `due_date < today`. Never stored |
| Who can act | Any member can create, edit, and complete tasks (home upkeep is collaborative). Cancel: creator, ADMIN, OWNER. Undo a completion: ADMIN, OWNER |
| Recurrence | `DAY`, `WEEK`, `MONTH`, `YEAR` with an interval. Two modes: from completion date (default) or fixed calendar series (A37) |
| Categories | Free text (1-30 characters) with seeded suggestions: AC servicing, Water tank cleaning, Water filter, Refrigerator, Plumbing, Electrical, Generator, Pest control, Other |
| Reminders | Created by the reminders module's sync (seven days before and on the due date). Maintenance does not call it (A39) |

New assumption: **A37** recurring tasks default to `FROM_COMPLETION` (next due = completion date + interval, which suits AC and filter servicing); `FIXED` keeps the original calendar rhythm (suits water tank cleaning every quarter regardless of when it was done).

## 2. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET | `/maintenance-tasks` | List (`status`, `overdue`, `category`, `from`, `to`) | Member |
| POST | `/maintenance-tasks` | Create | Member |
| GET | `/maintenance-tasks/:id` | Details with completion history | Member |
| PATCH | `/maintenance-tasks/:id` | Edit title, category, due date, cost estimate, recurrence | Member |
| POST | `/maintenance-tasks/:id/cancel` | Cancel a pending task | Creator, ADMIN, OWNER |
| POST | `/maintenance-tasks/:id/complete` | Complete (requires `Idempotency-Key`) | Member |
| POST | `/maintenance-completions/:id/void` | Undo the latest completion | ADMIN, OWNER |
| GET | `/maintenance/suggestions` | Category suggestions | Member |

## 3. Lifecycles

```mermaid
stateDiagram-v2
  [*] --> PENDING: create
  PENDING --> PENDING: complete recurring task, due date advances
  PENDING --> DONE: complete one-off task
  PENDING --> CANCELLED: cancel
  DONE --> PENDING: completion voided
  PENDING --> PENDING: edit or void latest completion
```

A completion row is `ACTIVE` or `VOID`.

---

## 4. Workflow: Maintenance task creation (Diagram 42)

| Item | Detail |
|---|---|
| **Business objective** | Never forget routine home upkeep, and know what it usually costs |
| **Actors** | Any member |
| **Trigger** | "Add maintenance task" (often from a suggestion chip such as "AC servicing") |
| **Preconditions** | Fewer than 200 pending tasks |
| **Input data** | `title`, `category`, `description`, `dueDate`, `estimatedCost`, optional `recurrence { unit, every, basis }` |
| **Validation** | Title 1-80, category 1-30, description up to 1,000. `dueDate` not older than 1 year and not more than 5 years ahead (an old date creates an immediately overdue task, which is allowed because it models "we missed this"). `estimatedCost` at least 0, BR-MNY format. Recurrence: unit and every both present or both absent; `every` 1-60 for `DAY`, 1-52 `WEEK`, 1-24 `MONTH`, 1-5 `YEAR`; `basis` `FROM_COMPLETION` (default) or `FIXED` |
| **Authorization** | Any member |

For monthly and yearly units, the task's `recurrence_anchor_day` is set from the due date's day of month (used by `FIXED` to avoid drift after short months).

```mermaid
flowchart TD
  A["POST /maintenance-tasks"] --> B{"Member of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Payload valid?<br/>title, category, due date, cost"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Recurrence both unit and every,<br/>within range?"}
  D -- No --> D1["422 INVALID_RECURRENCE"]
  D -- Yes --> E{"Pending tasks under 200?"}
  E -- No --> E1["409 TASK_LIMIT_REACHED"]
  E -- Yes --> F["INSERT maintenance_tasks PENDING<br/>set anchor day for month and year units"]
  F --> G["INSERT audit_logs"]
  G --> H["201 task with isOverdue and nextDueIn days"]
  H -.-> I["Reminder sync later creates reminders"]
```

| Item | Detail |
|---|---|
| **API** | `POST /maintenance-tasks`, `PATCH /maintenance-tasks/:id` |
| **DB operations** | INSERT `maintenance_tasks`, `audit_logs` |
| **Success** | `201` `{ id, title, category, dueDate, estimatedCost, status: "PENDING", recurrence, isOverdue }` |
| **Failures** | 401/404; 422; 409 limit; 500 |
| **Side effects** | Appears on dashboard, calendar, and (via the sync) reminders. No financial effect |
| **Edge cases** | Editing the due date of a recurring task (resets the anchor day). Editing recurrence on a pending task (applies from the next completion). Cancelling stops reminders on the next sync or delivery check. Duplicate titles are allowed (two ACs need two tasks) |
| **Business rules** | Estimated cost is informational (BR-RPT-1) |

---

## 5. Workflow: Maintenance completion (Diagram 43)

| Item | Detail |
|---|---|
| **Business objective** | Record that the work was done, what it cost, and schedule the next occurrence |
| **Actors** | Any member |
| **Trigger** | "Mark done" |
| **Preconditions** | Task is `PENDING` |
| **Input data** | `completedOn` (default today), `actualCost` (optional), `notes`, `paymentMethodId`, `paidByMemberId`, `categoryId` (default: Repairs category), header `Idempotency-Key` |
| **Validation** | `completedOn` not in the future and within 12 months back; `actualCost` at least 0 in BR-MNY format; method, payer, and category valid for the household when a cost above 0 is given |
| **Authorization** | Any member |

**Steps**

1. Idempotency, then `SELECT task FOR UPDATE`; require `PENDING`.
2. INSERT completion with `previous_due_date` = the task's current due date.
3. If `actualCost > 0`: INSERT expense (`MAINTENANCE`, dated `completedOn`) and set `completion.expense_id`.
4. Recurring: compute the next due date (Diagram 44) and update the task; the task stays `PENDING`. One-off: set `DONE`.
5. Audit, idempotency response, commit; emit `expense.changed` if an expense was created.

```mermaid
flowchart TD
  A["POST /maintenance-tasks/:id/complete<br/>with Idempotency-Key"] --> B{"Member of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Idempotency key"}
  C -- "Seen, same body" --> C1["Replay stored response"]
  C -- "Seen, different body" --> C2["422 IDEMPOTENCY_KEY_REUSED"]
  C -- New --> D["BEGIN, SELECT task FOR UPDATE"]
  D --> E{"Status PENDING?"}
  E -- No --> E1["409 TASK_NOT_PENDING"]
  E -- Yes --> F{"Date and cost valid?<br/>method, payer, category valid when cost above 0"}
  F -- No --> F1["ROLLBACK 422"]
  F -- Yes --> G["INSERT maintenance_completions<br/>ACTIVE, previous_due_date = current due"]
  G --> H{"actualCost above 0?"}
  H -- Yes --> I["INSERT expenses MAINTENANCE<br/>link completion.expense_id"]
  H -- No --> J["No expense"]
  I --> K{"Task recurring?"}
  J --> K
  K -- Yes --> L["Compute next due date: Diagram 44<br/>UPDATE task due_date, stays PENDING"]
  K -- No --> M["UPDATE task status DONE"]
  L --> N["INSERT audit_logs, store idempotency response"]
  M --> N
  N --> O["COMMIT, emit expense.changed if expense created"]
  O --> P["201 completion, expense id, next due date"]
```

**Undo (`POST /maintenance-completions/:id/void`, ADMIN or OWNER).** Allowed only for the task's **latest active** completion (409 `NOT_LATEST_COMPLETION` otherwise). In one transaction: completion `VOID` (reason required), linked expense `VOID`, task `due_date` restored to `previous_due_date`, status back to `PENDING`, audit.

| Item | Detail |
|---|---|
| **API** | `POST /maintenance-tasks/:id/complete`, `POST /maintenance-completions/:id/void` |
| **DB operations** | SELECT FOR UPDATE; INSERT `maintenance_completions`, optional `expenses`; UPDATE `maintenance_tasks`; INSERT `audit_logs`, idempotency row |
| **Success** | `201` `{ completion: {id, completedOn, actualCost, expenseId}, task: {status, dueDate}, nextDueDate }` |
| **Failures** | 404; 409 not pending, in progress; 422; 500 (rollback) |
| **Side effects** | Spent figures rise when there is a cost; reminders for the old due date are skipped; new ones follow for the next |
| **Edge cases** | Completing twice at once (lock plus status check). Completion with no cost (history only). Cost entered later (not supported; void and re-complete, to keep one clear money path). Completing a long-overdue task (history shows the late date; FIXED mode skips missed periods). Completing early (FIXED mode keeps the next calendar date, FROM_COMPLETION shifts) |
| **Business rules** | D2, BR-EXP-7, BR-IDEM-1, BR-CON-1 |

---

## 6. Workflow: Recurring maintenance scheduling (Diagram 44)

| Item | Detail |
|---|---|
| **Business objective** | Compute the next due date predictably, whichever way the household thinks about the schedule |
| **Actors** | System, on completion; any member when editing recurrence |
| **Trigger** | Completion of a recurring task, or edit of its recurrence or due date |
| **Input data** | Task (`due_date`, unit, every, basis, anchor day) and `completedOn` |
| **Validation** | Recurrence validity as in workflow 42 |
| **Authorization** | Automatic |

**Rules**

- **`FROM_COMPLETION`**: `next = completedOn + every units`.
- **`FIXED`**: take the series `previousDue + k * every units` (month and year arithmetic uses the stored anchor day, clamped to month end), `k = 1, 2, ...`, and pick the **first date strictly after `completedOn`**. This skips periods that were missed rather than creating a backlog, and completing early still lands on the next calendar slot.
- Month arithmetic clamps to the last day of the target month (31 January + 1 month = 28 or 29 February). For `FROM_COMPLETION` the clamped result becomes the new base, which is acceptable because the next period starts from the actual completion.

```mermaid
flowchart TD
  A["Completion recorded for recurring task"] --> B{"Basis"}
  B -- FROM_COMPLETION --> C["next = completedOn + every units<br/>clamp to month end"]
  B -- FIXED --> D["k = 1"]
  D --> E["candidate = previous due + k times every units<br/>using anchor day, clamped"]
  E --> F{"candidate after completedOn?"}
  F -- No --> G["k = k + 1"]
  G --> E
  F -- Yes --> H["next = candidate"]
  C --> I["UPDATE task due_date = next"]
  H --> I
  I --> J["Task stays PENDING"]
```

**Worked examples (every 3 months)**

| Situation | Basis | Previous due | Completed on | Next due |
|---|---|---|---|---|
| On time | `FIXED` | 15 Mar | 15 Mar | 15 Jun |
| Done 3 weeks late | `FIXED` | 15 Mar | 5 Apr | 15 Jun |
| Very late (missed one period) | `FIXED` | 15 Mar | 20 Jun | 15 Sep |
| Done early | `FIXED` | 15 Mar | 1 Mar | 15 Jun |
| Done 3 weeks late | `FROM_COMPLETION` | 15 Mar | 5 Apr | 5 Jul |
| Anchor day 31, monthly | `FIXED` | 28 Feb (clamped) | 28 Feb | 31 Mar |

| Item | Detail |
|---|---|
| **API** | Internal to completion; the result appears in the completion response and task details |
| **DB operations** | UPDATE `maintenance_tasks.due_date` (and `recurrence_anchor_day` when the due date is edited manually) |
| **Success** | New due date |
| **Failures** | None (pure calculation, covered by unit tests) |
| **Side effects** | Reminder schedule shifts at the next sync |
| **Edge cases** | Voiding the latest completion restores `previous_due_date`. Editing the due date manually mid-cycle redefines the series. `DAY` and `WEEK` units have no clamping. Leap years handled by date arithmetic, not by day counts. Daylight saving does not apply (dates, not timestamps) |
| **Business rules** | A37 |

## 7. Reports and dashboard

- Dashboard widget "Pending maintenance": overdue tasks first, then due within 14 days, each with estimated cost.
- Maintenance spend is the sum of active expenses with `source_type = MAINTENANCE`, shown in reports by category (Repairs) and as a separate line "Maintenance" in the monthly report.
- Task estimated costs for the next month are displayed beside the forecast as information and are not added to its total (see `07-budget-management.md` and `11-reports-analytics.md`), because the variable-spending average already includes past maintenance expenses.

## 8. Tests required

- Next-due calculation table above as executable cases, including leap years and anchor-day clamping.
- Completion with and without cost; idempotent replay; concurrent completion.
- Void completion restores due date and status; only the latest completion can be voided.
- Overdue derivation uses the household timezone.
- Cross-household access returns 404 on every endpoint.
