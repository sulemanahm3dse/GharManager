# 14. Frontend Design and UX

Mobile-first, installable web app (Next.js, TypeScript, Tailwind CSS, **shadcn/ui**, React Hook Form, Zod, TanStack Query, Recharts). The architecture diagram is in `02-system-architecture.md` (diagram 3); the folder structure, layering rules, and code conventions are in `20-frontend-architecture.md`. This document defines navigation, shared patterns, and every screen.

**UI rule.** Every interactive control in every screen is built on **shadcn/ui** primitives under `apps/web/src/components/ui` (New York style, CSS variables, owned copies). Do not introduce a second component library, hand-rolled `<button>`/`<input>`/`<select>`/`<dialog>` styles, or one-off Radix wiring in feature code. Domain wrappers (`MoneyInput`, `DateField`, `ConfirmDialog`, …) compose those primitives; they do not replace them.

## 1. Design principles

1. **Speed of the two common actions.** Adding an expense takes three inputs (amount, category, save). Recording a bill payment takes one screen with the outstanding amount pre-filled.
2. **Actionable over decorative.** The dashboard answers "what do I need to do and how am I doing" before it shows charts. Charts appear in Reports, and the dashboard uses plain progress bars and numbers.
3. **Every number says what it is.** Labels **Spent**, **Billed**, **Outstanding**, **Planned**, **Projected** are used consistently (BR-RPT-1). Colour is never the only signal (icon plus text for status).
4. **Forgiving and safe.** Destructive and financial actions ask for confirmation only where the effect is hard to undo (void, remove member, delete). Errors say what to do next.
5. **Works on a low-end phone and a slow connection.** Small bundles, skeletons instead of spinners, cached last data when offline.
6. **Ready for Urdu.** No hard-coded strings in components (message catalogue from day one), logical CSS properties (`ms-`, `me-`, `ps-`, `pe-`) so right-to-left layout can follow without rework.
7. **One design system.** Screens compose shadcn/ui + shared form/feedback wrappers; visual variants go through `cva` on the primitive, not ad-hoc Tailwind on raw HTML.

## 2. Navigation and layout

**Route map** (the active household is in the URL, so links are shareable between members and a stale tab can never write to the wrong household):

```
/login  /register  /forgot-password  /reset-password  /invite/[token]
/onboarding
/h/[householdId]/dashboard
/h/[householdId]/expenses              /expenses/new        /expenses/[id]
/h/[householdId]/recurring
/h/[householdId]/utilities             accounts and bills
/h/[householdId]/utilities/accounts/[id]       analysis and meter readings
/h/[householdId]/utilities/bills/new           /utilities/bills/[id]
/h/[householdId]/budgets               /budgets/[month]/categories
/h/[householdId]/groceries             /groceries/[listId]            (Phase 4)
/h/[householdId]/maintenance                                           (Phase 4)
/h/[householdId]/calendar                                              (Phase 4)
/h/[householdId]/reports               monthly, yearly, trends, forecast
/h/[householdId]/members               /settings
/notifications     /profile
```

| Breakpoint | Layout |
|---|---|
| Phone (under 768 px) | **Bottom tab bar** with five items: Home, Expenses, Bills, Budget, More. A floating **Add** button on Home and Expenses opens "Add expense". "More" holds Groceries, Maintenance, Calendar, Reports, Members, Settings, Profile. Top bar shows household name (tap to switch) and a notification bell with unread count |
| Tablet and desktop | Left sidebar with all sections, household switcher at the top, content area with a maximum width of about 1,100 px, same screens in two-column layouts where useful (list plus detail panel) |

**Household switcher.** Lists households with role badges and a "Create household" entry. Switching navigates to the same section under the other household. Households pending deletion are shown separately to the owner with a Restore action.

## 3. Shared components and patterns

### 3.0 shadcn/ui primitives (required base)

Install missing primitives with the project CLI (`pnpm dlx shadcn@latest add <name>` from `apps/web`) so they land in `components/ui` with the existing `components.json` aliases. Feature and screen code imports from `@/components/ui/*` (or a thin wrapper in `components/forms` / `components/feedback`), never from `node_modules` UI kits.

| Need on screens | shadcn/ui primitive | Notes |
|---|---|---|
| Primary / secondary / ghost actions, links-as-buttons | `Button` | Use `asChild` for Next.js `Link`; loading via `disabled` + label, not a second spinner component |
| Text fields | `Input`, `Textarea`, `Label` | Always pair controls with `Label` for a11y |
| Selects, filters, role pickers | `Select` | Replace native `<select>` |
| Checkboxes, switches, radios | `Checkbox`, `Switch`, `RadioGroup` | Terms, notification prefs, budget rollover |
| Bottom sheets / mobile filters / add flows | `Sheet` | Phone filter sheets, Add expense, Pay, Invite |
| Confirmations, void, re-auth | `Dialog` / `AlertDialog` | Destructive flows use `AlertDialog` where possible |
| Menus, overflow actions | `DropdownMenu` | Detail-screen overflow; member actions |
| Tabs (reports, utilities Accounts/Bills) | `Tabs` | |
| Badges and chips presentation | `Badge` | Status text still comes from `StatusBadge` wrapper |
| Toasts | `Sonner` or `Toast` | Prefer one toast system app-wide |
| Progress / utilization | `Progress` | Budget bars; pair with `MetricLabel` |
| Separators, skeletons | `Separator`, `Skeleton` | Match final layout |
| Form field wiring | `Form` (RHF) | Use with shared Zod schemas |

Domain-specific wrappers below **must** compose these primitives (for example `MoneyInput` wraps `Input` + `Label`; `ConfirmDialog` wraps `AlertDialog`).

| Component | Behaviour |
|---|---|
| `MoneyInput` | Built on shadcn `Input`; `inputmode="decimal"`, accepts digits and one decimal point, shows grouping as you type (for example 12,500.50), rejects more than two decimals, never uses floating-point arithmetic (decimal library). Amounts display as `Rs 12,500.50`. A profile option for lakh/crore grouping can follow post-MVP (A50) |
| `DateField` | Built on shadcn `Input` (and chips via `Button`/`ToggleGroup` if added); defaults to today; quick chips Today and Yesterday; native date picker on phones; blocks future dates where the rules require (BR-DT-4). Display format `8 Feb 2027`. Weeks start on Monday (A51) |
| `CategoryPicker` | Chips for the five most recently used categories, then "All categories" `Sheet` with search. Archived categories hidden |
| `MemberPicker`, `PaymentMethodPicker` | shadcn `Select` (or searchable `Command` in a `Sheet` when lists grow); default to the current member and the last used method |
| `StatusBadge` | Built on shadcn `Badge` plus icon: OK, Warning, Exceeded; Open, Partially paid, Paid, Overdue; Planned, Confirmed, Skipped; Void |
| `MetricLabel` | Small caption under every figure: Spent, Billed, Outstanding, Planned, Projected |
| `ConfirmDialog` | shadcn `AlertDialog`/`Dialog`; used for void, remove, leave, delete; destructive actions that need a reason have a required text field |
| `ReauthDialog` | shadcn `Dialog` + `Input` password prompt for transfers, exports, and deletions |
| `EmptyState` | Illustration-free: a sentence, and a primary `Button` ("Add your first expense") |
| `Skeletons` | shadcn `Skeleton` matching the final layout (rows, cards) to avoid layout shift |
| `ErrorState` | Message from the error code (not the raw server text), a Retry `Button`, and the request ID in small text for support |
| `Toast` | Short confirmations ("Expense saved") via the app toast primitive; errors that need action use inline messages instead |
| `OfflineBanner` | Shown when the browser is offline: "You are offline. Showing saved data. Changes need a connection." |

### 3.1 Forms

- React Hook Form with the shared Zod schemas and shadcn `Form` / `FormField` / `FormItem` / `FormLabel` / `FormMessage` where the control is a standard field; validation runs on blur and on submit. Server field errors (`422`) are mapped onto fields by `details[].field`.
- Controls inside forms are shadcn primitives (`Input`, `Select`, `Checkbox`, `Switch`, `Textarea`, `Button`) or the domain wrappers from section 3 that compose them.
- The `Idempotency-Key` is generated when a money form mounts and reused on retry. The submit `Button` is disabled while a request is pending, and a double tap cannot create two records.
- Money creates are **not** optimistic: the UI shows a pending state, then the server result. Only non-financial toggles (marking a shopping item purchased, marking a notification read) are optimistic, with rollback on failure.
- Confirmable warnings (`POSSIBLE_DUPLICATE_*`) open a shadcn `Dialog` listing the candidate records with "Save anyway" and "Cancel".
- Unsaved changes prompt on navigation for long forms (bill, budget).

### 3.2 Data fetching and cache invalidation

TanStack Query keys start with the household: `['h', householdId, 'expenses', filters]`. Default `staleTime` 30 s; `retry` 3 with backoff for GET only; mutations never auto-retry except with an idempotency key after a network error (one retry).

| Mutation | Invalidate |
|---|---|
| Create, edit, void expense | expenses, expense summary, dashboard, budgets, reports |
| Confirm, skip, unconfirm occurrence | occurrences, recurring, expenses, dashboard, budgets |
| Create or edit bill | bills, account analysis, dashboard, reports |
| Record or void payment | bill detail, bills, payments, expenses, dashboard, budgets, reports |
| Meter reading | readings, account analysis |
| Budget save | budgets, dashboard |
| Complete shopping list, reopen | lists, expenses, dashboard, budgets |
| Complete maintenance, undo | tasks, expenses, dashboard, calendar |
| Mark notification read | notifications, unread count |
| Member, role, invitation changes | members, invitations, household |

### 3.3 Auth handling

On `401 TOKEN_EXPIRED` the API client refreshes once and replays the request; concurrent calls share one refresh. `SESSION_INVALID` or `SESSION_REVOKED` clears all caches and redirects to login with a message and a `returnTo` path (relative only). A restricted session (`ACCOUNT_PENDING_DELETION`) shows only a "Cancel deletion" screen.

### 3.4 PWA and offline

- Web app manifest (name, icons, `display: standalone`, theme colour) and a service worker.
- **App shell** cached (stale-while-revalidate). **API GET responses** for dashboard, expense list (first page), bills, budget, and notifications are cached with network-first, so the last known data shows offline with a visible "saved data" marker and timestamp.
- **No offline writes in the MVP.** Forms stay editable offline, but Save explains that a connection is needed. (Queued offline writes with idempotency keys are a later enhancement.)
- Install prompt after the second visit with a short benefit sentence.
- Web Push opt-in is requested only after the user chooses it in notification settings or after their first reminder-relevant action, never on first load. On iPhone the UI explains that push needs the app added to the Home Screen.

### 3.5 Accessibility and performance

- WCAG 2.1 AA: labels on all inputs, visible focus, dialogs trap and restore focus, 44 px touch targets, contrast at least 4.5:1, status conveyed by text and icon, reduced-motion respected, screen-reader announcements for toasts and form errors.
- Performance budget: first-route JavaScript at most about 200 KB gzipped; Recharts and the OCR bundle loaded lazily only on the screens that use them; images lazy-loaded; target Lighthouse performance 90 or more on a mid-range Android profile; interactions under 100 ms.

---

## 4. Screens

Each table lists purpose, main components, user actions, data shown, loading, empty and error states, and mobile behaviour. Data comes from the endpoints in `13-api-specification.md` (IDs in brackets).

### 4.1 Login (`/login`)

| | |
|---|---|
| **Purpose** | Sign in |
| **Components** | Email and password fields (password reveal toggle), "Forgot password" link (hidden when email is not configured), Register link |
| **Actions** | Submit; go to forgot password or registration; handle `returnTo` |
| **Data** | None (writes via AUTH-02) |
| **Loading** | Button shows progress and is disabled; fields stay editable only after failure |
| **Empty** | n/a |
| **Error** | Generic "Email or password is incorrect" for `INVALID_CREDENTIALS`; rate-limit message with wait time for `429`; field errors inline |
| **Mobile** | Single column, large inputs, password manager friendly (`autocomplete` attributes) |

### 4.2 Registration (`/register`)

| | |
|---|---|
| **Purpose** | Create an account |
| **Components** | Name, email, password with strength hint and requirements (10+ characters), terms checkbox with link |
| **Actions** | Submit (AUTH-01); go to login |
| **Data** | Password rules from the shared schema |
| **Loading** | Disabled submit with progress |
| **Empty** | n/a |
| **Error** | `EMAIL_TAKEN` with a link to login; `WEAK_PASSWORD` with the reason; field errors inline |
| **Mobile** | Keyboard types set per field; no horizontal scrolling |

Supporting: **Forgot and reset password** (AUTH-06, AUTH-07) follow the same layout. If email is not configured, the page explains that password reset is unavailable and who to contact. **Invitation landing** (`/invite/[token]`, HH-15, HH-16) shows household name, inviter, and role, then Join (after login or registration, preserving the token); expired or used links show a clear message asking for a new link.

### 4.3 Household onboarding (`/onboarding`)

| | |
|---|---|
| **Purpose** | Get a new user to a working household in under a minute |
| **Components** | Two choices: "Create a household" (name field) or "I have an invitation link" (paste link or code); after creation, a three-item checklist: set a monthly budget, add a utility account, invite a family member |
| **Actions** | Create (HH-01); open invitation; skip checklist items |
| **Data** | Household list (HH-02) to skip onboarding when the user already belongs to one |
| **Loading** | Button progress; checklist state from data (budget, accounts, members) |
| **Empty** | This screen is the empty state for a user with no households |
| **Error** | `HOUSEHOLD_LIMIT_REACHED` explained; network errors with Retry |
| **Mobile** | Full-screen steps with large choice cards |

### 4.4 Dashboard (`/h/:id/dashboard`)

| | |
|---|---|
| **Purpose** | Show what needs attention and how the month is going |
| **Components** | Header with month and household; widgets as vertically stacked cards on phones, two columns on desktop: **Spent this month** with month-over-month change; **Budget** (progress bar, remaining, status, top categories); **Upcoming and overdue bills** (each with due date, outstanding, and a Pay button); **Needs confirmation** (planned recurring items with Confirm and Skip); **Attention** (high bills, overdue, budgets above 80%); **Category breakdown** (top six as horizontal bars); **Recent transactions** (10 rows); later widgets for groceries, maintenance, and reminders |
| **Actions** | Add expense (floating button); Pay (opens the payment sheet pre-filled with the outstanding amount); Confirm or Skip an occurrence; drill into any widget; pull to refresh |
| **Data** | DSH-01 (one request), refetched per widget on failure |
| **Loading** | Skeleton cards in final positions; widgets appear as their data arrives (first paint from the single response) |
| **Empty** | Per widget: "No budget set. Set a budget" ; "No bills yet. Add a utility account"; a brand-new household shows a short guided checklist at the top |
| **Error** | A failed widget shows an inline "Could not load. Retry" while the others render |
| **Mobile** | Priority order: attention items, upcoming bills, budget, spent, needs confirmation, recent, breakdown. Everything reachable with one thumb; sticky Add button above the tab bar |

### 4.5 Expense list (`/h/:id/expenses`)

| | |
|---|---|
| **Purpose** | Find, review, and manage expenses |
| **Components** | Search box; filter sheet (date range presets: This month, Last month, Custom; category, payment method, paid by, source, amount range); summary bar (count and total for the filter); grouped list by date with category icon, description, amount, source badge (Manual, Utility payment, Recurring, Grocery); infinite scroll |
| **Actions** | Add expense; open details; apply and clear filters (shown as removable chips); export CSV (EXP-08); show voided (A+ only) |
| **Data** | EXP-01 with totals |
| **Loading** | Skeleton rows; subsequent pages show a small footer loader |
| **Empty** | "No expenses match these filters" with Clear filters; for a new household "No expenses yet. Add the first one" |
| **Error** | Retry panel; filter errors (`422` range) inline in the sheet |
| **Mobile** | Filters in a bottom sheet; swipe actions are avoided (hard to discover and easy to trigger); tap opens details |

### 4.6 Add expense (`/h/:id/expenses/new`, also a bottom sheet from the Add button)

| | |
|---|---|
| **Purpose** | Record spending in as few taps as possible |
| **Components** | Amount (autofocus, decimal keypad), category chips (recent first), date chips (Today, Yesterday, other), "More details" collapsed section (payment method, paid by, description, notes), Save and Save and add another; after saving, an optional "Attach receipt" prompt |
| **Actions** | Save (EXP-02 with idempotency key); handle duplicate warning dialog; upload receipt (EXP-09) |
| **Data** | Categories (CAT-01), payment methods (PM-01), members (HH-08); last-used values remembered per household on the device |
| **Loading** | Save button progress; the form is disabled only for the duration of the request |
| **Empty** | n/a (categories are seeded) |
| **Error** | Field errors by code (`AMOUNT_PRECISION`, `DATE_IN_FUTURE`, `CATEGORY_INACTIVE` which reloads categories); `POSSIBLE_DUPLICATE_EXPENSE` dialog; network failure keeps the form with a Retry that reuses the key; receipt upload failure leaves the saved expense and offers Retry |
| **Mobile** | Opens as a full-height sheet; Save pinned above the keyboard; numeric keypad by default |

### 4.7 Expense details (`/h/:id/expenses/:expenseId`)

| | |
|---|---|
| **Purpose** | See and correct a single expense |
| **Components** | Amount, category, date, payer, method, description, notes; source banner for linked expenses ("Created by a payment on K-Electric bill, view bill"); attachments gallery; History panel (A+); Edit, Void actions |
| **Actions** | Edit (EXP-04, hidden or limited per BR-EXP-4 and BR-EXP-7); Void with reason (EXP-05, A+ only); add or remove attachments; open linked bill, occurrence, or list |
| **Data** | EXP-03, EXP-06 |
| **Loading** | Skeleton header and rows |
| **Empty** | "No attachments" with an add button |
| **Error** | `STALE_WRITE` offers Reload and re-apply; `LINKED_EXPENSE` explains which screen to use; voided expenses show a "Void" banner with the reason and no edit controls |
| **Mobile** | Full-screen page; actions in an overflow menu; attachment viewer opens full screen |

### 4.8 Utility accounts (`/h/:id/utilities`)

| | |
|---|---|
| **Purpose** | See each utility connection with its latest bill and balance |
| **Components** | Cards per account: type icon, nickname, provider, account number (masked in part), latest bill status, outstanding, due date; "Add account" (A+); a shortcut "Add bill" on each card; segmented control to switch between Accounts and Bills |
| **Actions** | Add or edit account (UTL-04, UTL-06); archive (UTL-07); open account analysis and readings |
| **Data** | UTL-03, latest bills |
| **Loading** | Skeleton cards |
| **Empty** | "Add your first utility account (electricity, gas, water, internet or mobile)" with shortcuts per type |
| **Error** | Retry panel; `ACCOUNT_HAS_OPEN_BILLS` explained on archive |
| **Mobile** | Single-column cards; the Add account form is a sheet with the provider list searchable |

### 4.9 Utility bill history (`/h/:id/utilities` Bills tab)

| | |
|---|---|
| **Purpose** | Review all bills and spot overdue and unusual ones |
| **Components** | Filter chips (All, Unpaid, Overdue, Paid, High), account filter, list rows with period, due date, billed amount, paid, outstanding, status badge, "High" flag; per-account trend sparkline in the account detail |
| **Actions** | Open bill; add bill; filter; open account analysis |
| **Data** | BILL-01 |
| **Loading** | Skeleton rows |
| **Empty** | "No bills recorded for this filter" or first-use prompt |
| **Error** | Retry panel |
| **Mobile** | Rows show the three facts that matter: due date, outstanding, status |

### 4.10 Add utility bill (`/h/:id/utilities/bills/new`)

| | |
|---|---|
| **Purpose** | Record a bill quickly and accurately |
| **Components** | Account picker; billing period (start and end, with the previous bill's end pre-filling the start); due date; amount due; "Amount after due date" (optional); units consumed; bill reference; "Line items" (collapsed, optional); optional meter reading row; photo or PDF attachment picker; "Scan bill" button (Phase 6); warnings area |
| **Actions** | Save (BILL-02); handle duplicate dialogs (`DUPLICATE_BILL` blocks with a link to the existing bill, `POSSIBLE_DUPLICATE_BILL` confirms); upload attachment after save (BATT-01) |
| **Data** | Accounts (UTL-03), the previous bill for pre-fills |
| **Loading** | Save progress; attachment upload progress |
| **Empty** | If no accounts exist, the form is replaced by "Add a utility account first" |
| **Error** | Field errors; `READING_OUT_OF_SEQUENCE` shows the neighbouring readings; after save, a "High bill" banner when flagged; upload failure keeps the saved bill |
| **Mobile** | Sticky Save; due date and amount fields first; secondary fields collapsed |

### 4.11 Bill details (`/h/:id/utilities/bills/:billId`)

| | |
|---|---|
| **Purpose** | See what is owed and record payments |
| **Components** | Header with account, period, due date and status; amount panel (Billed, After due date, Paid, **Outstanding**, with the payable amount today highlighted); **Pay** button; payments list (date, amount, method, payer, reference, Void for A+); comparison panel (versus last bill, last year, 3-bill average; high-bill explanation); attachments; line items; History (A+); Edit and Void bill (A+) |
| **Actions** | Record payment (PAY-01) in a sheet pre-filled with the payable outstanding, with a "Pay full amount" chip; void a payment (PAY-03); edit bill (BILL-04); attach file; void bill (BILL-05) |
| **Data** | BILL-03, UTL-08 comparison, attachments |
| **Loading** | Skeleton panels; the payment sheet disables while submitting |
| **Empty** | "No payments yet" |
| **Error** | `BILL_OVERPAYMENT` shows the maximum and a button to use it; `BILL_ALREADY_PAID` refreshes; `BILL_HAS_PAYMENTS` explains void order; `STALE_WRITE` reloads |
| **Mobile** | Outstanding and Pay are visible without scrolling; the payment form is a bottom sheet |

### 4.12 Budget overview (`/h/:id/budgets`)

| | |
|---|---|
| **Purpose** | See the month's plan versus reality |
| **Components** | Month selector; total budget card (spent, remaining, percent, status, elapsed-days marker); **Projected month-end** line labelled as projection (from `budget-performance`); category list with bars sorted by utilization; "Unallocated" and "Other spending without a limit" lines; actions to edit or copy the previous month |
| **Actions** | Edit budget (opens Category budgets); copy previous (BUD-04); switch month; open a category to see its expenses |
| **Data** | BUD-01, RPT-05, BUD-02 |
| **Loading** | Skeleton bars |
| **Empty** | "No budget for February" with two actions: Set budget, Copy January |
| **Error** | Retry; `404 BUDGET_NOT_FOUND` is the empty state, not an error |
| **Mobile** | Total card pinned at top; categories as a scrollable list |

### 4.13 Category budgets (`/h/:id/budgets/:month/categories`)

| | |
|---|---|
| **Purpose** | Set the total and split it into category limits |
| **Components** | Total amount field; category rows with limit fields; live "Allocated / Unallocated" meter that turns red when limits exceed the total; "Suggest from last 3 months" button; rollover toggles (Phase 5) |
| **Actions** | Save (BUD-03); fetch suggestions (BUD-06); add or remove category rows |
| **Data** | BUD-01 for existing values, CAT-01, BUD-06 |
| **Loading** | Skeleton form |
| **Empty** | New month: empty rows with the suggestion button prominent |
| **Error** | `ALLOCATION_EXCEEDS_TOTAL` highlights the excess and offers "Raise total to match"; `STALE_WRITE` offers reload |
| **Mobile** | One category per row, number keypad; Save pinned |

### 4.14 Grocery lists (`/h/:id/groceries`, Phase 4)

| | |
|---|---|
| **Purpose** | Plan shopping and keep lists shared |
| **Components** | Open lists as cards (name, items left, estimated total, planned date); completed lists in a collapsed section; "New list" with options Blank, Copy last list; grocery spending summary for the month |
| **Actions** | Create list (GRC-02); open; archive; delete open list |
| **Data** | GRC-01, GRC-11 |
| **Loading** | Skeleton cards |
| **Empty** | "No lists yet. Create one" and suggestions from frequent items |
| **Error** | `LIST_LIMIT_REACHED` explained |
| **Mobile** | Large cards; the New list button above the tab bar |

### 4.15 Grocery list details (`/h/:id/groceries/:listId`, Phase 4)

| | |
|---|---|
| **Purpose** | Build the list, then tick items off in the shop |
| **Components** | Quick add field with frequent-item suggestions; item rows (checkbox, name, quantity and unit, estimated price, actual price when purchased); sticky footer with Estimated, Actual so far, Remaining; "Finish shopping" button opening the completion sheet (total prefilled from items and editable to match the receipt, date, payment method, paid by, carry over unbought items) |
| **Actions** | Add, edit, remove items (GRC-05, GRC-06); tick purchased with optional price (optimistic); complete (GRC-07 with idempotency key); reopen (A+, GRC-08) |
| **Data** | GRC-03 |
| **Loading** | Skeleton rows; item actions are optimistic with rollback |
| **Empty** | "Add your first item" with frequent items |
| **Error** | `LIST_NOT_OPEN` (someone else finished it): refresh with a banner; `NO_PURCHASED_ITEMS` and `TOTAL_REQUIRED` explained; offline shows a banner and does not queue |
| **Mobile** | Designed for one-handed use in a shop: large checkboxes, bottom-sheet price entry, sticky totals |

### 4.16 Maintenance tasks (`/h/:id/maintenance`, Phase 4)

| | |
|---|---|
| **Purpose** | Keep up with home upkeep and know costs |
| **Components** | Sections: Overdue, Due soon (14 days), Later, Done recently; task rows with title, category, due date, estimated cost, recurrence badge; Add task form with suggestion chips (AC servicing, Water tank cleaning, ...); completion sheet (date, actual cost, notes, payment method) |
| **Actions** | Add, edit, cancel (MNT-02, MNT-03, MNT-04); mark done (MNT-05); undo latest completion (A+, MNT-06) |
| **Data** | MNT-01, MNT-07 |
| **Loading** | Skeleton rows |
| **Empty** | "No tasks. Start with AC servicing or water tank cleaning" chips |
| **Error** | `TASK_NOT_PENDING` refresh; `INVALID_RECURRENCE` field message |
| **Mobile** | Mark done is a clear button on the row; the completion sheet is short |

### 4.17 Calendar (`/h/:id/calendar`, Phase 4)

| | |
|---|---|
| **Purpose** | See everything due in a month in one place |
| **Components** | Month grid on desktop; on phones an agenda list grouped by date with a compact month strip; colour and icon per type (bill due, planned recurring, maintenance, shopping, reminder); overdue items first; "Add reminder" |
| **Actions** | Open an event's detail; confirm a planned occurrence; add custom reminder (REM-02) |
| **Data** | CAL-01 |
| **Loading** | Skeleton agenda |
| **Empty** | "Nothing due this month" |
| **Error** | Retry; `RANGE_TOO_LARGE` cannot occur with month navigation |
| **Mobile** | Agenda view is the default |

### 4.18 Notifications (`/notifications`)

| | |
|---|---|
| **Purpose** | Read alerts and reminders |
| **Components** | List with unread emphasis, type icon, title, body, time, household label when viewing all households; Mark all read; link to Notification settings |
| **Actions** | Open (navigates to the entity and marks read); mark read (NOT-03); change settings (USR-07); enable browser push with an explanation |
| **Data** | NOT-01, NOT-02 (badge polled every 60 s while visible and on focus) |
| **Loading** | Skeleton rows |
| **Empty** | "You are all caught up" |
| **Error** | Retry; a banner "Browser notifications are off" when push is unavailable or revoked |
| **Mobile** | Bell in the top bar with a count; push permission requested from the settings switch, not automatically |

### 4.19 Reports (`/h/:id/reports`)

| | |
|---|---|
| **Purpose** | Understand spending over time |
| **Components** | Tabs: Monthly (MVP), Yearly, Trends, Utilities, Forecast (Phase 5). Monthly: month picker, summary cards (Spent, change, daily average), category breakdown (bar chart and table), budget performance, utilities (Billed, Paid in month, Outstanding now), recurring, notes; Export menu (CSV, PDF in Phase 5) |
| **Actions** | Switch month and tab; export (RPT-08); drill from a category into the filtered expense list |
| **Data** | RPT-01 to RPT-07 |
| **Loading** | Skeleton cards and chart placeholders; Recharts loaded lazily |
| **Empty** | "No spending recorded for this month" |
| **Error** | Report is all-or-nothing: one retry panel; `422` for impossible months prevented by the picker |
| **Mobile** | Charts simplified to horizontal bars and sparklines; tables scroll inside their own container; no horizontal page scroll |

### 4.20 Household members (`/h/:id/members`)

| | |
|---|---|
| **Purpose** | See who is in the household and manage access |
| **Components** | Member list (name, role badge, joined date, "You"); Pending invitations list (role, expiry, Revoke); **Invite** button opening a sheet (role, optional email, optional multi-use for owners) that shows the link with **Copy** and **Share on WhatsApp** buttons; per-member menu (Change role, Remove) according to the viewer's role; "Leave household" for non-owners |
| **Actions** | Invite (HH-12); revoke (HH-14); change role (HH-09); remove (HH-10); leave (HH-11); transfer ownership (HH-07, with password) |
| **Data** | HH-08, HH-13 |
| **Loading** | Skeleton rows |
| **Empty** | Only you: "Invite your family" with the invite sheet |
| **Error** | `ROLE_GRANT_NOT_ALLOWED`, `MEMBER_LIMIT_REACHED`, `OWNER_CANNOT_LEAVE` explained with the next step; the invitation link is shown once with a note that it cannot be viewed again |
| **Mobile** | Menus as action sheets; the share button uses the native share sheet when available |

### 4.21 Household settings (`/h/:id/settings`)

| | |
|---|---|
| **Purpose** | Configure the household |
| **Components** | Name; auto-copy budget switch; Categories manager; Payment methods manager; Utility providers (custom); Recurring expenses link; Data export (A+); Danger zone for the owner: Transfer ownership, Delete household |
| **Actions** | Edit settings (HH-04); manage categories and methods (CAT-02 to CAT-04, PM-01, PM-02); request export (HH-17); delete (HH-05, with typed name and password); restore if pending deletion (HH-06) |
| **Data** | HH-03, CAT-01, PM-01, HH-18 |
| **Loading** | Skeleton sections |
| **Empty** | n/a |
| **Error** | `NAME_TAKEN`, `CATEGORY_IN_USE` explained; `CONFIRMATION_MISMATCH` inline; non-admins see a read-only view |
| **Mobile** | Sections as a list that opens detail screens; Danger zone at the bottom, visually separated |

### 4.22 User profile (`/profile`)

| | |
|---|---|
| **Purpose** | Manage the account |
| **Components** | Name and phone; email with verification status and Resend; Change password; Active sessions with Revoke and "Log out all"; Notification settings per household; Language (English only for now); Data export; Delete account (with the cooling-off explanation) |
| **Actions** | USR-02, USR-03, USR-04, USR-05, USR-07, USR-08, USR-10, AUTH-05, AUTH-08 |
| **Data** | USR-01, USR-04, USR-06 |
| **Loading** | Skeleton sections |
| **Empty** | n/a |
| **Error** | `REAUTH_REQUIRED` on a wrong current password; `OWNS_SHARED_HOUSEHOLD` lists the households and links to ownership transfer |
| **Mobile** | Settings-style list with detail screens |

---

## 5. Supporting screens and dialogs

| Screen | Purpose |
|---|---|
| Recurring expenses (`/recurring`) | List of rules with next occurrence and monthly equivalent; create and edit sheet; occurrences needing confirmation at the top with Confirm, Skip |
| Utility account detail (`/utilities/accounts/:id`) | Bill history, trend chart (billed per bill, units, cost per unit), comparison table, meter readings list with Add reading |
| Occurrence confirmation sheet | Amount (editable), date, method, payer; Confirm |
| Payment sheet | Amount pre-filled with payable outstanding, date (today), method, payer, reference; shows the maximum allowed |
| Void dialogs | Required reason field, summary of the effect ("This also voids the linked expense") |
| Reauthentication dialog | For exports, ownership transfer, deletions |
| Export status | A small panel showing Pending, Ready (Download, expires in N days), Failed |
| Pending-deletion screen | For a restricted session: the scheduled date and a Cancel deletion button |
| 404 and error pages | Friendly text; "Go to dashboard"; request ID on errors |

## 6. Message catalogue and localisation

All user-visible strings live in a message catalogue keyed by purpose (`expense.add.title`, `error.BILL_OVERPAYMENT`). English only at launch. Error messages are chosen by **error code**, never by displaying the server `message`. Dates and numbers are formatted through shared helpers. For Urdu later: right-to-left layout through logical CSS properties, an Urdu-capable font, mirrored icons where directional, Eastern Arabic numerals as an option, and notification text re-rendered from `notifications.data`.

## 7. Frontend decisions and assumptions

| # | Item |
|---|---|
| A50 | Amounts display with Western digit grouping (1,234,567). Lakh and crore grouping (12,34,567) is a later profile option |
| A51 | Weeks start on Monday; dates display as `8 Feb 2027`; the Hijri calendar is out of scope |
| A52 | No offline writes in the MVP; read-only offline with cached recent data |
| A53 | The bottom tab bar items are Home, Expenses, Bills, Budget, More; the Add button is a floating action on Home and Expenses |
| A54 | Dashboard uses progress bars and numbers, not charts; Recharts is used only in Reports and account analysis |
| A55 | **shadcn/ui** (New York, CSS variables) is the only UI primitive library. Screens and features compose `components/ui` (or wrappers in `components/forms` / `components/feedback`); no second kit, no styled raw controls for interactive elements |

## 8. Frontend tests required

- **Component tests** (Vitest and Testing Library): `MoneyInput` (grouping, precision, paste), `DateField` limits, `StatusBadge` text and icon, error-code to message mapping.
- **Form tests**: server `422` field errors map onto fields; idempotency key reused on retry; submit disabled while pending.
- **Cache invalidation**: each mutation in section 3.2 refreshes the listed queries (tested with a mocked client).
- **Playwright end-to-end**, run on a phone viewport and a desktop viewport:
  1. Register, create a household, add an expense, see it on the dashboard.
  2. Invite a second user (second browser context), accept, verify role-limited UI.
  3. Add a utility account and bill, record a partial payment, then the remaining payment; check outstanding, spent totals, and the overpayment message.
  4. Set a budget, add expenses until the 80% status shows.
  5. Void an expense as ADMIN; confirm a MEMBER cannot see the Void action.
  6. Offline: load the dashboard, go offline, see saved data and the offline banner.
- **Accessibility**: automated axe checks on every screen and a keyboard-only pass on the add expense and payment flows.
- **Performance**: Lighthouse CI budget on the dashboard and add expense routes.
