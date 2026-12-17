# 01. Product Requirements

## 1. Vision

GharManager helps Pakistani individuals and families run their household: know what they spend, what they owe, what is due, and what needs doing. It must be practical, simple, and reliable in everyday Pakistani life.

## 2. Target users and personas

| Persona | Description | Key needs |
|---|---|---|
| **Household owner** | Adult managing the home finances (often the earner or the eldest member) | Full visibility, budget control, manage members |
| **Family member / admin** | Spouse or adult child helping with bills and shopping | Record expenses and payments quickly, see what is due |
| **Single-person household** | Individual or student/professional living alone or in shared housing | Simple tracking, bill reminders |
| **Co-tenants** | Unrelated people sharing a home | Shared expense view (splitting is deferred) |

A person may belong to multiple households (e.g. own home and parents' home).

## 3. Regional defaults

- Currency PKR (stored per household, not user-editable in MVP). Timezone `Asia/Karachi`. English first, Urdu and RTL later.
- Payment methods seeded: Cash, Bank transfer, Debit card, Credit card, JazzCash, Easypaisa, Raast, 1Bill, Other. Household-editable.
- Providers are **data**: seeded with K-Electric, LESCO, IESCO, FESCO, GEPCO, MEPCO, PESCO, HESCO, SSGC, SNGPL, WASA/KWSC, PTCL, StormFiber, Nayatel, and others. Users can add their own. No provider-specific billing logic exists in code.
- Seeded categories: Electricity, Gas, Water, Internet, Mobile, Groceries, Rent, Domestic staff salaries, Transport, Education, Healthcare, Household supplies, Repairs, Entertainment, Other. Plus water tanker and generator/UPS fuel as suggested additions. Custom categories supported.

## 4. Goals and non-goals

**Goals:** accurate household finance tracking; bill and due-date awareness; budget control; usable on a low-end phone and a slow connection; free to run.

**Non-goals (MVP):**
- Actually paying bills or integrating with utility companies or banks.
- Expense splitting and settlement between members.
- Multi-currency.
- Paid AI, SMS, or push services.
- Inventory or warehouse management.
- Native mobile apps (PWA only).

## 5. Product overview (Diagram 1)

```mermaid
flowchart TD
  subgraph Identity["Identity"]
    A1["Register / Login"] --> A2["Profile"]
  end
  subgraph Home["Household"]
    H1["Create / Join household"] --> H2["Members and roles"]
    H2 --> H3["Household settings"]
  end
  subgraph Money["Money"]
    E1["Expenses"] --> B1["Budgets"]
    U1["Utility accounts"] --> U2["Bills"] --> U3["Payments"]
    U3 -->|"creates linked expense"| E1
    U4["Meter readings"] --> U2
  end
  subgraph Planning["Planning, later phases"]
    G1["Groceries"]
    M1["Maintenance"]
    C1["Calendar"]
  end
  subgraph Awareness["Awareness"]
    R1["Reminders"] --> N1["Notifications"]
    D1["Dashboard"]
    P1["Reports and CSV export"]
  end
  A2 --> H1
  H3 --> E1
  H3 --> U1
  B1 --> D1
  U2 --> D1
  E1 --> P1
  B1 --> P1
  U2 --> R1
  E1 --> R1
  G1 -->|"purchase creates linked expense"| E1
  M1 -->|"completion creates linked expense"| E1
  M1 --> R1
  C1 --> R1
```

## 6. Questions the product must answer

| Question | Answered by | Metric basis |
|---|---|---|
| How much do we spend each month? | Dashboard, monthly report | Cash outflow (`expenses`) |
| Spend on electricity, gas, water, groceries, rent? | Category breakdown | Cash outflow by category |
| Which bills are due soon? | Dashboard, reminders | Outstanding bill balance and due date |
| How much should I reserve next month? | Forecast (Phase 5) | Recurring items + unpaid bills + trailing average |
| Are expenses increasing? | Month-over-month comparison | Cash outflow |
| What groceries do we need? | Shopping lists (Phase 4) | n/a |
| What maintenance is pending? | Maintenance tasks (Phase 4) | n/a |

## 7. MVP scope

### In MVP

| ID | Module | Capabilities |
|---|---|---|
| FR-AUTH | Auth and users | Register, login, logout, password reset, session list and revoke, profile, change password |
| FR-HH | Households | Create, multi-membership, invite by link (and optionally email), roles, remove member, transfer ownership, settings |
| FR-EXP | Expenses | Create, edit, void, categories (incl. custom), payment methods, paid-by member, receipts, search and filters, recurring expenses |
| FR-BUD | Budgets | Monthly total budget, category limits, utilization, overspend alerts |
| FR-UTL | Utilities | Accounts, bills (with line items), payments incl. partial, meter readings, duplicate detection, high-bill flag, bill file attachments |
| FR-REM | Reminders | System reminders for bills due and recurring expenses due (rent and staff salary come through recurring rules); in-app plus best-effort Web Push. **User-created custom reminders and the calendar view follow in Phase 4** (decision D14) |
| FR-RPT | Reports | Monthly report, category breakdown, utility comparison, CSV export |
| FR-DSH | Dashboard | Widgets for spend, budget, due bills, recent transactions, category breakdown |
| FR-SYS | System | Audit log, data export, account and household deletion |

### Deferred

| Phase | Items |
|---|---|
| 4 | Grocery lists, maintenance tasks and schedules, calendar view |
| 5 | Yearly report, PDF export, forecasting, budget rollover |
| 6 | OCR, anomaly detection beyond the simple rule, natural-language entry, recommendations |
| Later | Urdu/RTL (scheduled with Phase 6 at the earliest), expense splitting, staff advances and deductions, overpayment credit balances |

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Dashboard under 1.5 s on 4G for a household with 5 years of data; list endpoints paginated (default 20, max 100) |
| Availability | Single-instance target of 99% for the MVP; nightly backups; restore tested |
| Correctness | Money as `numeric(14,2)`; all multi-row financial writes in one transaction; idempotency keys on creates |
| Security | Server-side household authorization on every scoped query; see `15-security-reliability.md` |
| Usability | Add expense in 3 taps/fields minimum (amount, category, save); one-screen bill payment |
| Offline | PWA installable; read cached recent data; writes require connectivity in the MVP |
| Accessibility | WCAG 2.1 AA targets, 44px touch targets |
| Cost | No mandatory paid dependency |
| Observability | Structured logs, request IDs, health endpoint |

## 9. Approved decisions (approved 2026-12-15)

| # | Decision |
|---|---|
| D1 | **Prisma** as ORM; raw SQL for partial unique indexes and `SELECT ... FOR UPDATE` |
| D2 | `expenses` is the single source of truth for actual spending; utility payments, grocery trips, and maintenance completions create linked expense rows in the same transaction |
| D3 | Configurable SMTP for reset and invitation emails. Invitations also work as shareable links. No phone/OTP login |
| D4 | Budget rollover off by default, optional per category (implemented in Phase 5) |
| D5 | MEMBER can edit only their own expenses. ADMIN and OWNER edit all. Only ADMIN and OWNER can void |
| D6 | Recurring expenses generate planned occurrences needing one-tap confirmation; fixed items such as rent can opt into auto-confirm |
| D7 | Bill overpayment is rejected (no credit balances in MVP) |
| D8 | App-level tenancy isolation via a NestJS guard; Postgres RLS optional later |
| D9 | Docker Compose on a single VPS; `pg_dump` backups; local file storage behind an interface |
| D10 | Trivial diagrams are merged into state diagrams or neighbors. A mapping table will be published in the final consistency review |

## 10. Working assumptions (not yet explicitly approved; tell me if any is wrong)

| # | Assumption |
|---|---|
| A1 | Minimum age 18; no children's accounts |
| A2 | Login by email and password. Phone number is an optional profile field only |
| A3 | Cash-basis accounting: an expense counts in the month of its `expense_date`, not the bill's billing period |
| A4 | A budget month is a calendar month in `Asia/Karachi` |
| A5 | Expense dates may be backdated up to 12 months; future-dated expenses are rejected (use recurring or planned instead) |
| A6 | Attachments: JPEG, PNG, WebP, PDF; max 10 MB each; max 5 per expense or bill |
| A7 | Void is permanent but visible: voided records stay in history, excluded from totals |
| A8 | A household has one currency (PKR) and one timezone |
| A9 | The high-bill rule is: bill amount greater than 1.5 times the average of the previous three bills for that account (needs at least 3) |
| A10 | Invitation links expire after 7 days and are single-use unless the owner issues a reusable link |

## 11. Glossary

| Term | Meaning |
|---|---|
| Billed amount | What the utility says is owed for a period |
| Paid amount | Sum of non-voided payments against a bill |
| Outstanding | Billed minus paid; a liability, not spending |
| Expense | A recorded cash outflow |
| Occurrence | One scheduled instance of a recurring expense or reminder |
| Void | Marking a financial record invalid without deleting it |
| Household | The tenancy boundary; all data belongs to exactly one household |
