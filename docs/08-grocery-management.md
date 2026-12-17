# 08. Grocery Management (Phase 4)

Shopping lists, purchase tracking, and grocery spending. Deliberately simple: no inventory, no barcode, no stock levels. Diagrams 39-41.

Rules: `17-business-rules.md`. Tables: `shopping_lists`, `shopping_list_items` in `12-database-design.md`. Endpoints are relative to `/api/v1/households/:householdId`.

## 1. Design summary

| Topic | Decision |
|---|---|
| Shared lists | All members can create lists and edit items. Lists are household-wide |
| Prices | `estimated_price` and `actual_price` are the **line total for the quantity**, not a per-unit price (A35). This avoids rounding and matches how receipts read |
| Money rule | Ticking items purchased creates **no** expense. Completing the list creates exactly **one** expense for the trip (`source_type = GROCERY_TRIP`), keeping the single source of truth (D2) |
| Receipt total | The completion total defaults to the sum of purchased items' actual prices and can be overridden with the receipt total (bags, delivery, rounding) |
| Unbought items | Optionally carried over into a new list on completion |
| Corrections | ADMIN and OWNER can reopen a completed list (voids its expense, returns the list to `OPEN`) (A36) |
| Reports | Grocery spending is category-based (everything in the Groceries category, including manual expenses). Trip statistics come from completed lists |

New assumptions: **A35** prices are line totals. **A36** completed lists can be reopened by ADMIN and OWNER.

## 2. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET / POST | `/shopping-lists` | List (`status`), create | Member |
| GET / PATCH | `/shopping-lists/:id` | Details with items and totals; rename or change `plannedFor` | Member |
| DELETE | `/shopping-lists/:id` | Delete an `OPEN` list with its items | Creator, ADMIN, OWNER |
| POST | `/shopping-lists/:id/items` | Add one or many items | Member |
| PATCH / DELETE | `/shopping-lists/:id/items/:itemId` | Edit, mark purchased, remove | Member |
| POST | `/shopping-lists/:id/complete` | Record the trip as an expense (requires `Idempotency-Key`) | Member |
| POST | `/shopping-lists/:id/reopen` | Undo completion | ADMIN, OWNER |
| POST | `/shopping-lists/:id/archive` | Hide a completed or abandoned list | Member |
| GET | `/groceries/frequent-items` | Suggestions from past purchases | Member |
| GET | `/groceries/summary?from&to` | Grocery spending and trip statistics | Member |

## 3. List lifecycle

```mermaid
stateDiagram-v2
  [*] --> OPEN: create
  OPEN --> COMPLETED: complete trip, expense created
  COMPLETED --> OPEN: reopen, expense voided
  OPEN --> ARCHIVED: archive without buying
  COMPLETED --> ARCHIVED: archive
  OPEN --> [*]: delete
  ARCHIVED --> [*]
```

Limits: 20 `OPEN` lists per household, 100 items per list. Item name 1-80 characters, quantity above 0 up to 9,999.999, unit up to 20 characters, prices per BR-MNY (zero allowed for estimates).

---

## 4. Workflow: Shopping list creation (Diagram 39)

| Item | Detail |
|---|---|
| **Business objective** | Capture what the household needs before shopping, quickly, ideally from past lists |
| **Actors** | Any member |
| **Trigger** | "New list", "Copy last list", or adding frequently bought items |
| **Preconditions** | Fewer than 20 open lists |
| **Input data** | `name`, optional `plannedFor` (date), optional `items[]`, optional `copyFromListId` |
| **Validation** | Name 1-60 characters. `plannedFor` today or later (within 1 year). Source list for copying must be in this household. Total items at most 100. Each item per the limits above. Prices as decimal strings |
| **Authorization** | Any member |

```mermaid
flowchart TD
  A["POST /shopping-lists"] --> B{"Member of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Payload valid?<br/>name, plannedFor, items"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Open lists under 20?"}
  D -- No --> D1["409 LIST_LIMIT_REACHED"]
  D -- Yes --> E{"copyFromListId given?"}
  E -- Yes --> F{"Source list in this household?"}
  F -- No --> F1["404 NOT_FOUND"]
  F -- Yes --> G["Copy items: name, quantity, unit, estimated price<br/>purchased reset to false"]
  E -- No --> H["Use supplied items, if any"]
  G --> I{"Total items at most 100?"}
  H --> I
  I -- No --> I1["422 TOO_MANY_ITEMS"]
  I -- Yes --> J["BEGIN: INSERT shopping_lists OPEN,<br/>INSERT shopping_list_items"]
  J --> K["INSERT audit_logs, COMMIT"]
  K --> L["201 list with items and estimated total"]
```

| Item | Detail |
|---|---|
| **API** | `POST /shopping-lists`, `POST /shopping-lists/:id/items`, `GET /groceries/frequent-items` |
| **DB operations** | INSERT `shopping_lists`, `shopping_list_items`, `audit_logs` |
| **Success** | `201` `{ id, name, status: "OPEN", plannedFor, items: [...], estimatedTotal: "4200.00" }` |
| **Failures** | 401/404; 422; 409 limit; 500 (rollback) |
| **Side effects** | If `plannedFor` is set, the reminders module's sync later creates a morning-of reminder (A39). No financial effect |
| **Edge cases** | Duplicate item names are allowed (the client warns). Empty list is allowed. Copy from a list with deleted items copies what exists. Two members add the same item at once (both are kept; the UI warns on duplicates). Estimated total ignores items without estimates and says so |
| **Business rules** | Estimates never count as spending (BR-RPT-1) |

**Frequent items.** `GET /groceries/frequent-items` returns up to 30 items bought on at least two completed lists in the last 180 days, grouped by `normalized_name` (lower-cased, trimmed), ordered by frequency, each with the most recent quantity, unit, and actual price. This is a plain grouped query, not a recommendation engine.

---

## 5. Workflow: Grocery purchase (Diagram 40)

| Item | Detail |
|---|---|
| **Business objective** | Tick items off while shopping and see running totals against the estimate |
| **Actors** | Any member, possibly several at once |
| **Trigger** | Tapping an item in the shop |
| **Preconditions** | List is `OPEN` |
| **Input data** | `isPurchased` (absolute value, not a toggle), optional `actualPrice`, optional edits to quantity or estimate |
| **Validation** | `actualPrice` is allowed only when the item is purchased (422 `PRICE_REQUIRES_PURCHASE`). Price per BR-MNY, zero allowed |
| **Authorization** | Any member |

Because the request sets an absolute state, repeating it (a retry or two people tapping) is harmless.

```mermaid
flowchart TD
  A["PATCH /shopping-lists/:id/items/:itemId<br/>isPurchased, actualPrice"] --> B{"Member, item in this household's list?"}
  B -- No --> B1["404 NOT_FOUND"]
  B -- Yes --> C["BEGIN, SELECT list FOR SHARE"]
  C --> D{"List status OPEN?"}
  D -- No --> D1["409 LIST_NOT_OPEN"]
  D -- Yes --> E{"actualPrice present and<br/>item not purchased?"}
  E -- Yes --> E1["422 PRICE_REQUIRES_PURCHASE"]
  E -- No --> F{"isPurchased true?"}
  F -- Yes --> G["SET is_purchased true, purchased_at now,<br/>actual_price if given"]
  F -- No --> H["SET is_purchased false, purchased_at null"]
  G --> I["UPDATE item, COMMIT"]
  H --> I
  I --> J["200 item and recomputed totals:<br/>estimatedTotal, actualTotal, remainingEstimated"]
```

Totals are computed on read: `estimatedTotal` = sum of all estimates; `actualTotal` = sum of actual prices of purchased items; `remainingEstimated` = sum of estimates of unpurchased items.

| Item | Detail |
|---|---|
| **API** | `PATCH /shopping-lists/:id/items/:itemId` |
| **DB operations** | `SELECT ... FOR SHARE` on the list row (so completion, which takes `FOR UPDATE`, waits for in-flight item edits), UPDATE item |
| **Success** | `200` item plus totals |
| **Failures** | 404; 409 `LIST_NOT_OPEN`; 422 |
| **Side effects** | None financial. No expense yet |
| **Edge cases** | Two shoppers editing different items (no conflict). Same item edited twice (last write wins; acceptable for shopping). Edit arriving after completion (409). Item un-ticked after entering a price (the price is kept but ignored until re-ticked, and totals only count purchased items). Lost connectivity in the shop (writes need connectivity in the MVP; the UI queues nothing and shows a clear retry) |
| **Business rules** | A35; totals are derived, never stored |

---

## 6. Workflow: Grocery expense recording (Diagram 41)

| Item | Detail |
|---|---|
| **Business objective** | Turn a finished shopping trip into exactly one correct expense |
| **Actors** | Any member |
| **Trigger** | "Finish shopping" |
| **Preconditions** | List `OPEN` with at least one purchased item |
| **Input data** | `totalAmount` (optional, receipt total), `expenseDate` (default today), `paymentMethodId`, `paidByMemberId`, `categoryId` (default: the Groceries category), `carryOverUnpurchased` (bool). Header `Idempotency-Key` |
| **Validation** | At least one purchased item (422 `NO_PURCHASED_ITEMS`). Total defaults to the sum of purchased actual prices; the final total must be above 0 (422 `TOTAL_REQUIRED` when item prices are all missing and none was supplied). Date per BR-DT-4. Category active and in the household (422 `CATEGORY_REQUIRED` if the default Groceries category was archived) |
| **Authorization** | Any member |

**Steps**

1. Idempotency check.
2. Begin a transaction and lock the list `FOR UPDATE` (waits for in-flight item edits).
3. Require status `OPEN`. Compute the item sum and the final total.
4. INSERT the expense: `source_type = GROCERY_TRIP`, description "Groceries: <list name>", amount = final total, date, category, payer, method.
5. UPDATE list: `COMPLETED`, `completed_at`, `expense_id`.
6. If requested, create a new `OPEN` list "<name> (carried over)" containing the unpurchased items (estimates kept).
7. Audit, store the idempotent response, commit. After commit emit `expense.changed` (budget alerts).

```mermaid
flowchart TD
  A["POST /shopping-lists/:id/complete<br/>with Idempotency-Key"] --> B{"Member of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Idempotency key"}
  C -- "Seen, same body" --> C1["Replay stored response"]
  C -- "Seen, different body" --> C2["422 IDEMPOTENCY_KEY_REUSED"]
  C -- New --> D["BEGIN, SELECT list FOR UPDATE"]
  D --> E{"Status OPEN?"}
  E -- No --> E1["409 LIST_NOT_OPEN"]
  E -- Yes --> F{"At least one purchased item?"}
  F -- No --> F1["422 NO_PURCHASED_ITEMS"]
  F -- Yes --> G["itemSum = sum of purchased actual prices<br/>total = supplied totalAmount or itemSum"]
  G --> H{"Total above 0,<br/>date and category valid?"}
  H -- No --> H1["ROLLBACK 422"]
  H -- Yes --> I["INSERT expenses GROCERY_TRIP ACTIVE"]
  I --> J["UPDATE list COMPLETED, completed_at, expense_id"]
  J --> K{"carryOverUnpurchased and<br/>unpurchased items exist?"}
  K -- Yes --> L["INSERT new OPEN list with unpurchased items"]
  K -- No --> M["Skip"]
  L --> N["INSERT audit_logs, store idempotency response"]
  M --> N
  N --> O["COMMIT, emit expense.changed"]
  O --> P["201 list, expense, carried-over list id"]
```

| Item | Detail |
|---|---|
| **API** | `POST /shopping-lists/:id/complete`; undo with `POST /shopping-lists/:id/reopen` |
| **DB operations** | SELECT FOR UPDATE; INSERT `expenses`; UPDATE `shopping_lists`; optional INSERT list and items; INSERT `audit_logs`, idempotency row |
| **Success** | `201` `{ list: {status: "COMPLETED", expenseId}, expense: {id, amount}, itemSum: "3890.00", difference: "110.00", carriedOverListId }` |
| **Failures** | 404; 409 `LIST_NOT_OPEN`, `REQUEST_IN_PROGRESS`; 422; 500 (rollback: list stays open, no expense) |
| **Side effects** | Spent and budget figures rise; Groceries category utilization updates; alerts evaluated |
| **Edge cases** | Double tap or two family members complete at once (row lock plus idempotency: one expense). Receipt total differs from item sum (allowed; the difference is shown). Item prices missing but receipt total known (use `totalAmount`). User also entered a manual grocery expense (possible-duplicate warning from BR-EXP-8 applies, returned as 409 `POSSIBLE_DUPLICATE_EXPENSE`, repeatable with `confirmDuplicate`). Reopen: ADMIN or OWNER voids the linked expense, clears the list's `expense_id`, sets the list back to `OPEN`, audits. The voided expense remains as history |
| **Business rules** | D2, BR-EXP-7 (the expense is read-only except notes, so changes go through reopen), BR-IDEM-1, BR-CON-1 |

---

## 7. Grocery reports

`GET /groceries/summary?from&to` returns:

| Figure | Definition |
|---|---|
| `grocerySpent` | Sum of active expenses in the Groceries category (manual and trips) |
| `tripCount`, `tripTotal`, `averageTrip` | Completed lists whose linked expense date is in range |
| `estimateAccuracy` | For completed lists where every purchased item has both prices: sum of actual divided by sum of estimated |
| `topItems` | Most frequently purchased items in range |
| `vsPreviousPeriod` | Same measures for the preceding equal-length period |

## 8. Tests required

- Completion creates exactly one expense under concurrency and idempotent replay; rollback leaves list open.
- Totals: line-total semantics, receipt override, difference reporting.
- Item edit versus completion race (shared versus exclusive lock).
- Reopen voids the expense and allows a fresh completion.
- Frequent items query ignores open and archived lists.
- Cross-household access returns 404 on every endpoint.
