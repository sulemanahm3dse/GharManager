---
name: Phase 4 groceries slice
overview: "Phase 4 stage 1 — groceries vertical slice (M009, shared Zod, Nest APIs, web) with doc 08 edge cases enforced in API and surfaced in UI. No unit tests. Maintenance/calendar later."
todos:
  - id: p4s1-db-shared
    content: M009 Prisma + shared Zod/error codes covering grocery edge cases
    status: pending
  - id: p4s1-api
    content: Nest groceries module with locks, complete/reopen, frequent+summary
    status: pending
  - id: p4s1-web
    content: Web list/detail UI handling limits, duplicates, complete/reopen edges
    status: pending
isProject: false
---

# Phase 4 stage 1: Groceries vertical slice

Phase 3 is done. Next is **Phase 4 groceries only** ([docs/08-grocery-management.md](docs/08-grocery-management.md), GRC-01–09 + frequent/summary). Maintenance, calendar, and custom reminders stay for later stages.

**No new `*.spec.ts`.** Edge cases below are **implemented in product logic** (API status codes + web messaging), not deferred to a test suite.

## Scope

### A) Shared + DB

- Zod schemas + error codes: `LIST_LIMIT_REACHED`, `LIST_NOT_OPEN`, `LIST_NOT_COMPLETED`, `TOO_MANY_ITEMS`, `PRICE_REQUIRES_PURCHASE`, `NO_PURCHASED_ITEMS`, `TOTAL_REQUIRED`, `CATEGORY_REQUIRED` (plus reuse `POSSIBLE_DUPLICATE_EXPENSE`, `IDEMPOTENCY_KEY_REUSED`, `REQUEST_IN_PROGRESS`)
- Prisma **M009**: `shopping_lists`, `shopping_list_items` per [docs/12](docs/12-database-design.md)
  - `expense_id` UNIQUE nullable FK
  - `normalized_name` on items; indexes `(shopping_list_id, sort_order)`, `(household_id, normalized_name)`
  - CHECKs: quantity > 0; money non-negative where set

### B) API — `apps/api/src/modules/groceries/`

| ID | Endpoint |
|---|---|
| GRC-01/02 | `GET/POST {H}/shopping-lists` |
| GRC-03/04 | `GET/PATCH/DELETE {H}/shopping-lists/:id` |
| GRC-05/06 | items add / patch / delete |
| GRC-07 | `POST …/complete` + Idempotency-Key → one `GROCERY_TRIP` expense |
| GRC-08/09 | reopen (A+), archive |
| GRC-10/11 | `GET /groceries/frequent-items`, `GET /groceries/summary?from&to` |

**Money rule:** purchase ticks create **no** expense; only complete creates exactly one expense (`source_type = GROCERY_TRIP`). Prices are **line totals** (A35).

**Concurrency (BR-CON-1):** item PATCH uses `FOR SHARE` on list; complete uses `FOR UPDATE` so item edits drain before completion.

Reuse expense create path, Groceries system category, audit, UoW, `expense.changed` after commit.

### C) Web

- Routes `/h/:id/groceries`, `/h/:id/groceries/[listId]`; shell **Groceries** link
- List: create, status filter, open-list count vs limit
- Detail: items, absolute purchased state, estimates/actuals, running totals, complete form (receipt override, carry-over), reopen (A+), archive/delete
- Invalidate spending/dashboard on complete/reopen
- Clear retry on failed writes (no offline queue)

## Edge cases (must handle)

### Lists

- Max **20 OPEN** lists → `409 LIST_LIMIT_REACHED`
- Max **100 items** per list (create + add) → `422 TOO_MANY_ITEMS`
- Empty OPEN list allowed; delete only when OPEN (creator or A+)
- Duplicate item **names allowed**; web warns when same normalized name appears twice
- `copyFromListId`: same household only; copy existing items with purchased reset; missing/other-household → 404
- `plannedFor`: today or later within 1 year (validation); empty allowed
- Two members adding the same name concurrently: both rows kept (no unique constraint on name)
- Archive OPEN or COMPLETED; DELETE only OPEN
- Cross-household ids → **404** on every endpoint (tenant isolation)

### Items / purchase (Diagram 40)

- `isPurchased` is **absolute**, not a toggle (retries/idempotent taps safe)
- `actualPrice` only when purchased → else `422 PRICE_REQUIRES_PURCHASE`
- Un-tick after setting price: keep `actual_price` stored but **totals ignore** until re-purchased
- Zero money allowed for estimates/actuals (BR-MNY)
- Edit after list completed → `409 LIST_NOT_OPEN`
- Concurrent edits on different items: OK; same item last-write-wins
- Totals derived on read only: `estimatedTotal`, `actualTotal`, `remainingEstimated`; estimated total notes when some items lack estimates

### Complete trip (Diagram 41)

- Requires ≥1 purchased item → else `422 NO_PURCHASED_ITEMS`
- Default total = sum of purchased actuals; if all missing and no `totalAmount` → `422 TOTAL_REQUIRED`
- Receipt override allowed; response includes `itemSum` and `difference`
- Default category = Groceries system key; if archived/missing → `422 CATEGORY_REQUIRED` (or require explicit `categoryId`)
- Date per BR-DT-4 (not future / not too old)
- **Idempotency-Key** required: same body replay; different body → `422 IDEMPOTENCY_KEY_REUSED`; in-flight → `409 REQUEST_IN_PROGRESS`
- Double complete / two members: row lock + idempotency → **exactly one** expense; failure rolls back (list stays OPEN, no orphan expense)
- `carryOverUnpurchased`: new OPEN list `"<name> (carried over)"` with unpurchased items (estimates kept); skip if none
- Possible duplicate vs manual grocery expense → `409 POSSIBLE_DUPLICATE_EXPENSE`, retry with `confirmDuplicate`
- Linked expense is read-only for amount/date/category/void (BR-EXP-7); changes via reopen only

### Reopen / archive

- Reopen: **OWNER/ADMIN** only; list must be COMPLETED → else `409 LIST_NOT_COMPLETED`
- Reopen voids linked expense, clears `expense_id`, status → OPEN; voided expense remains history
- After reopen, a fresh complete is allowed (new expense)
- Archive hides completed/abandoned lists from default open views

### Frequent items + summary

- Frequent: up to 30 items from **completed** lists only, last 180 days, ≥2 lists, group by `normalized_name`
- Ignore OPEN/ARCHIVED lists in frequent query
- Summary: `grocerySpent` = active Groceries-category expenses (manual + trips); trip stats from completed lists by expense date; `estimateAccuracy` only when every purchased item has both prices; `vsPreviousPeriod` equal-length prior window

### Web UX edges

- Show open-list limit before create fails
- Duplicate-name warning (non-blocking)
- Complete disabled until ≥1 purchased; prompt for receipt total when actuals missing
- Show itemSum vs receipt difference after complete
- Link to created expense; A+ see reopen with reason
- Surface error codes via message catalogue / `errorText` (not raw server message)

## Out of this stage

- Maintenance (M010), calendar, custom reminder CRUD
- Dashboard grocery widget (follow-up once API exists)
- Reminder sync for `plannedFor` morning-of (A39) — optional hook only if existing sync accepts GROCERY entity cheaply; otherwise leave for reminders stage
- Bill attachments / hard purge / data-export UI
- Unit/e2e tests (concurrency properties deferred)

## Done when

- Typecheck passes (shared, api, web)
- Happy path: create → purchase → complete → one `GROCERY_TRIP` expense on expenses/dashboard
- Edge paths return the codes above (limits, PRICE_REQUIRES_PURCHASE, NO_PURCHASED_ITEMS, TOTAL_REQUIRED, LIST_NOT_OPEN, reopen void)
- Admin/owner can reopen and complete again
- Frequent-items ignores non-completed lists; summary figures are coherent for a household with trips

## Later Phase 4 stages

2. Maintenance + completions  
3. Calendar + custom reminders + dashboard widgets  
