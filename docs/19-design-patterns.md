# 19. Design Patterns and Code Organization

Which design patterns GharManager uses, **for which problem**, and which popular patterns it deliberately does not use. The aim is the right pattern for what the system has to achieve, not the most patterns.

Frontend structure is in `20-frontend-architecture.md`. Business rules are in `17-business-rules.md`.

## 1. How patterns were chosen

A pattern earns its place only if it names a concrete problem in this blueprint. The problems that matter most, in priority order:

| # | What the system must achieve | Consequence for design |
|---|---|---|
| G1 | **Money is always correct** (no double-counting, exact decimals, exactly-once effects) | Single ledger, transactions, idempotency, locks, pure calculation functions |
| G2 | **Households never see each other's data** | Guard chain, scoped queries, database-level backstops |
| G3 | **Background work is reliable and never duplicates** | Queue in the database, claim and lease, idempotent consumers |
| G4 | **Variety without rewrites**: many providers, channels, payment methods, schedules | Data-driven rules, strategies, adapters |
| G5 | **Rules are testable without a database** | Pure domain functions, small ports |
| G6 | **A small team can understand and change it** | Modular monolith, few abstractions, explicit code over magic |
| G7 | **Free to run** | No broker, no cache cluster, optional paid integrations behind adapters |

Test applied to every pattern below: *which of G1 to G7 does it serve, and would the code be worse without it?* If not, it is excluded (section 5).

## 2. Pattern selection map

### 2.1 Architecture

| Need | Pattern | Where applied | Goal |
|---|---|---|---|
| Independent parts, one deployable | **Modular monolith** with module public APIs (modules export services, never tables) | All backend modules (`02-system-architecture.md`) | G6, G7 |
| Separate HTTP, rules, and data access | **Layered architecture**: controller, service (use case), domain functions, repository | Every module | G5, G6 |
| All database access in one place, tenant scoping enforced centrally | **Repository per module**: concrete, thin, transaction-aware, household-scoped; no generic base class (section 3.12) | `repositories/` in every module | G1, G2, G5 |
| Rules testable in isolation | **Functional core, imperative shell**: pure `domain/` functions with no Nest or Prisma imports; services do I/O around them | Payment cap, bill status, utilization, recurrence dates, next maintenance date, forecast | G1, G5 |
| Swap infrastructure | **Ports and adapters** (hexagonal at the edges): `StorageService`, `MailService`, `PushService`, `OcrService` | `infrastructure/` | G4, G7 |
| Reads shaped differently from writes | **CQRS-lite**: separate read services and query objects over the same database. No separate store, no event sourcing | Dashboard, reports, analysis | G6 |
| Rich domain language without ceremony | **DDD-lite**: ubiquitous language (Billed, Paid, Outstanding, Spent), value objects, domain services as pure functions. No aggregates framework | Whole domain | G1, G6 |

### 2.2 Data consistency and integrity

| Need | Pattern | Where applied | Goal |
|---|---|---|---|
| Related writes succeed or fail together | **Unit of Work**: one transaction per use case, with the `tx` client passed explicitly | Payments, grocery completion, maintenance completion, ownership transfer | G1 |
| No double submit | **Idempotent receiver** (`idempotency_keys`, written inside the business transaction) | All create endpoints marked (IK) | G1 |
| Concurrent updates | **Optimistic locking** (`updatedAt`) for edits; **pessimistic locking** (`FOR UPDATE`) for balances | Expense edit; bill payments, occurrence confirm | G1 |
| History survives mistakes | **Tombstone / void status** plus **append-only audit log** | Expenses, bills, payments; `audit_logs` | G1 |
| One source of truth for money | **Single ledger** with owner-references (each source row holds a unique FK to its expense) | `expenses` and its owners | G1 |
| Tenant isolation | **Guard chain** + scoped queries + **composite foreign keys** (defense in depth) | All household routes | G2 |
| Numbers that cannot go stale | **Derived data, computed on read** (utilization, outstanding, overdue) | Budgets, bills | G1 |

### 2.3 Behaviour and variability

| Need | Pattern | Where applied | Goal |
|---|---|---|---|
| Interchangeable algorithms | **Strategy** (+ registry) | Delivery channels, reminder sources, recurrence calculators, maintenance schedule basis | G4 |
| Entity lifecycles | **State machine as data** (transition tables) for event-driven entities; **derived status** where status is a function of other rows | Occurrences, invitations, deliveries, tasks, lists; bills | G1, G5 |
| Build the same record from different origins | **Factory functions** (named constructors) | Linked expenses from payments, grocery trips, maintenance, recurring occurrences | G1 |
| React to changes without coupling | **Observer** via in-process domain events, emitted **after commit** | `expense.changed` to budget alerts | G6 |
| Combine many results, tolerate partial failure | **Facade / aggregator** with isolation per part | Dashboard | G6 |
| Cross-cutting concerns | **Decorators, guards, pipes, interceptors, filters** (the Nest pipeline, a chain of responsibility) | Auth, roles, validation, request ID, logging, error mapping | G2, G6 |
| Rules as data | **Policy-based authorization**: a permission matrix and `can()` | Roles; shared with the UI for gating | G2 |
| Flexible list filters | **Query object** (validated filter DTO to a typed `where`) | Expense, bill, notification lists | G6 |
| Correct money and dates | **Value objects and branded types**; "parse, don't validate" at the boundary | `Money`, `DateOnly`, `YearMonth` | G1 |
| Expected business failures | **Domain exceptions** mapped by one global filter | All modules | G6 |

### 2.4 Reliability

| Need | Pattern | Where applied | Goal |
|---|---|---|---|
| Background jobs without a broker | **Queue in the database** with **competing consumers** (`FOR UPDATE SKIP LOCKED`), claim, lease, stale reclaim | Reminder runner, delivery runner, export job | G3, G7 |
| One job instance at a time | **Advisory-lock singleton** | All scheduled jobs | G3 |
| Transient failures | **Retry with exponential backoff and jitter**; **circuit breaker** for email | Delivery, push, SMTP | G3 |
| Optional services | **Graceful degradation** with feature flags | Email, push, OCR | G4, G7 |
| External at-least-once | **Idempotent delivery** with collapse keys | Push topic and tag | G3 |
| Resumable long operations | **Resumable batch** (idempotent steps, repeat until done) | Household purge, export | G3 |

## 3. Pattern details (backend)

### 3.1 Unit of Work with explicit transaction client, and after-commit events

Each use case runs in one transaction and passes the transaction client (`tx`) to everything that writes. This is explicit on purpose: a hidden, implicit transaction context (async local storage "magic") makes it hard to see what is atomic, and atomicity is the point (G1).

Events (such as `expense.changed`) must be emitted **only if the transaction committed**, so they are queued during the transaction and fired after commit. Transient conflicts (deadlock, serialization) retry once, creating a fresh callback list for each attempt.

```ts
@Injectable()
export class UnitOfWork {
  constructor(private readonly prisma: PrismaService, private readonly logger: Logger) {}

  async run<T>(work: (tx: Tx, uow: { afterCommit(cb: () => void): void }) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const callbacks: Array<() => void> = [];
      try {
        const result = await this.prisma.$transaction(
          (tx) => work(tx, { afterCommit: (cb) => callbacks.push(cb) }),
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10_000 },
        );
        callbacks.forEach((cb) => { try { cb(); } catch (e) { this.logger.error(e); } });
        return result;
      } catch (e) {
        if (attempt < 2 && isTransientConflict(e)) continue;   // Prisma P2034 or deadlock
        throw e;
      }
    }
  }
}
```

The payment use case shows several patterns working together (idempotent receiver, pessimistic lock, pure decision, factory, audit, after-commit event):

```ts
async recordPayment(ctx: HouseholdContext, billId: string, input: RecordPaymentInput, key: string) {
  return this.uow.run(async (tx, uow) => {
    const replay = await this.idempotency.begin(tx, ctx, key, 'POST /utility-bills/:id/payments', input);
    if (replay) return replay.response;                                   // idempotent receiver

    const bill = await this.bills.lockForUpdate(tx, ctx, billId);          // repository: SELECT ... FOR UPDATE, household-scoped
    const active = await this.payments.listActive(tx, ctx, billId);
    const decision = decidePayment(bill, active, input, ctx.today);        // pure; throws DomainError('BILL_OVERPAYMENT', ...)

    const expense = await this.expenses.createLinked(tx, ctx, linkedExpense.fromUtilityPayment(bill, input, ctx));
    const payment = await this.payments.create(tx, ctx, { ...decision.payment, expenseId: expense.id });
    const updated = await this.bills.applyPatch(tx, ctx, billId, decision.billPatch);
    await this.audit.record(tx, ctx, 'PAYMENT_RECORDED', { billId, amount: input.amount });

    const response = toPaymentResponse(payment, updated);
    await this.idempotency.complete(tx, ctx, key, 201, response);
    uow.afterCommit(() => this.events.emit('expense.changed', { householdId: ctx.householdId, month: month(expense.expenseDate) }));
    return response;
  });
}
```

```mermaid
sequenceDiagram
  autonumber
  participant C as Controller
  participant S as UtilitiesService use case
  participant U as UnitOfWork
  participant D as Domain functions pure
  participant P as PostgreSQL
  participant E as Event bus

  C->>S: recordPayment ctx, billId, input, key
  S->>U: run work
  U->>P: BEGIN
  S->>P: idempotency begin, lock bill FOR UPDATE
  S->>D: decidePayment bill, payments, input, today
  D-->>S: decision or DomainError
  S->>P: INSERT expense, INSERT payment, UPDATE bill, INSERT audit, idempotency complete
  U->>P: COMMIT
  U->>E: run afterCommit callbacks
  E-->>S: expense.changed handled by budgets listener
  S-->>C: response
```

### 3.2 Functional core, imperative shell

Everything that decides money outcomes is a pure function in a module's `domain/` folder: no database, no clock (the date is passed in), no framework. Services fetch data, call the function, and persist the result. This makes the most important rules unit-testable with plain tables of inputs and outputs, including the worked example in `17-business-rules.md` section 16.

```ts
// modules/utilities/domain/payable.ts
export function payableAsOf(bill: BillTerms, on: DateOnly): Decimal {
  return on <= bill.dueDate ? bill.amountDue : (bill.amountDueLate ?? bill.amountDue);
}

export function computeBillStatus(bill: BillTerms, active: PaymentFact[]): BillState {
  if (active.length === 0) return { paidAmount: ZERO, status: 'OPEN' };
  const paidAmount = active.reduce((sum, p) => sum.plus(p.amount), ZERO);
  const latest = active.map((p) => p.paymentDate).sort().at(-1)!;          // BR-PAY-6
  return { paidAmount, status: paidAmount.gte(payableAsOf(bill, latest)) ? 'PAID' : 'PARTIALLY_PAID' };
}
```

| Pure function | Rule | Document |
|---|---|---|
| `payableAsOf`, `computeBillStatus`, `decidePayment`, `outstanding` | BR-PAY-4 to 6 | 06, 17 |
| `utilization`, `budgetStatus`, `carryIn` | BR-BUD-3, 9 | 07 |
| `occurrenceDates(rule, from, to)` | BR-REC-2, 3 | 05 |
| `nextDueDate(task, completedOn)` | A37 | 09 |
| `isUnusuallyHigh(bill, previous)` | BR-UTL-9 | 06 |
| `forecast(inputs)` | BR-RPT-5 | 07 |
| `reminderOffsets(type, due, leads)` | A39 | 10 |

Lint boundary: files under `domain/` may not import from `@nestjs/*`, `@prisma/client` (except types), `fs`, or `Date.now`. Time is passed as a parameter (`ClockService` supplies it at the edge).

### 3.3 State machines: transitions as data, or status derived

Two situations, two techniques (avoid class-per-state ceremony):

- **Event-driven entities** (occurrence, invitation, delivery, task, shopping list) get an explicit transition table and one `assertTransition(from, to)` so illegal moves throw `409` in a single place.
- **Derived status** (bill status) is **computed** from payments by `computeBillStatus` and written in the same transaction. Storing it is a read optimization; the function is the truth. The transition table for bills exists only in tests, to prove the function never produces an illegal move.

```ts
export const OCCURRENCE_TRANSITIONS = {
  PLANNED:   ['CONFIRMED', 'SKIPPED'],
  CONFIRMED: ['PLANNED'],            // unconfirm
  SKIPPED:   ['PLANNED'],            // reopen
} as const;

export function assertTransition<S extends string>(table: Record<S, readonly S[]>, from: S, to: S) {
  if (!table[from].includes(to)) throw new DomainError('INVALID_STATE', 409, { from, to });
}
```

### 3.4 Strategy and registry

Strategies keep variation out of `if` ladders (G4). Each family has an interface, small implementations, and a registry built by Nest dependency injection.

```mermaid
classDiagram
  class DeliveryChannel {
    <<interface>>
    +channel
    +eligibility(ctx) Eligibility
    +deliver(notification, ctx) DeliveryResult
  }
  class InAppChannel
  class PushChannel
  class EmailChannel
  DeliveryChannel <|.. InAppChannel
  DeliveryChannel <|.. PushChannel
  DeliveryChannel <|.. EmailChannel

  class ReminderSource {
    <<interface>>
    +type
    +expectedOccurrences(entity, leads) Occurrence
    +isActionable(entityId) Actionable
    +recipients(entity) Recipient
  }
  class BillReminderSource
  class RecurringReminderSource
  class MaintenanceReminderSource
  class GroceryReminderSource
  ReminderSource <|.. BillReminderSource
  ReminderSource <|.. RecurringReminderSource
  ReminderSource <|.. MaintenanceReminderSource
  ReminderSource <|.. GroceryReminderSource

  class RecurrenceCalculator {
    <<interface>>
    +dates(rule, from, to) DateOnly
  }
  class WeeklyCalculator
  class MonthlyCalculator
  class YearlyCalculator
  RecurrenceCalculator <|.. WeeklyCalculator
  RecurrenceCalculator <|.. MonthlyCalculator
  RecurrenceCalculator <|.. YearlyCalculator
```

Adding a channel (say, WhatsApp later) means one new class and one provider registration; the runner is unchanged. The reminders module owns the interfaces; the owning modules (utilities, expenses, maintenance, groceries) expose the query services the sources read (dependency direction in `02-system-architecture.md`).

### 3.5 Ports and adapters at the edges

Business code depends on small interfaces (ports) defined in the module or `infrastructure/`; concrete implementations (adapters) are chosen by configuration. This is what makes "free by default, paid optional" (G7) true.

```mermaid
classDiagram
  class StorageService {
    <<interface>>
    +put(key, stream) StoredFile
    +get(key) Readable
    +delete(key) void
    +exists(key) boolean
  }
  class LocalDiskStorage
  class S3Storage
  StorageService <|.. LocalDiskStorage
  StorageService <|.. S3Storage

  class MailService {
    <<interface>>
    +send(message) void
  }
  class SmtpMailService
  class ConsoleMailService
  MailService <|.. SmtpMailService
  MailService <|.. ConsoleMailService

  class PushService {
    <<interface>>
    +send(subscription, payload) PushResult
  }
  class WebPushService
  PushService <|.. WebPushService

  class OcrService {
    <<interface>>
    +extract(image) OcrText
  }
  class ServerTesseractOcr
  OcrService <|.. ServerTesseractOcr
```

Adapters translate foreign errors into the system's classification (for example a push `410` becomes `SubscriptionGone`, so the delivery logic never sees HTTP details). Tests use in-memory fakes of each port.

### 3.6 Policy-based authorization and the guard chain

Permissions are **data**, in `packages/shared/permissions`, not scattered `if (role === ...)` checks:

```ts
export const PERMISSIONS = {
  'expense.create':       ['OWNER', 'ADMIN', 'MEMBER'],
  'expense.edit.any':     ['OWNER', 'ADMIN'],
  'expense.edit.own':     ['OWNER', 'ADMIN', 'MEMBER'],
  'expense.void':         ['OWNER', 'ADMIN'],
  'budget.manage':        ['OWNER', 'ADMIN'],
  'member.remove.member': ['OWNER', 'ADMIN'],
  'member.remove.admin':  ['OWNER'],
  'household.delete':     ['OWNER'],
} as const;

export const can = (role: Role, action: keyof typeof PERMISSIONS) => PERMISSIONS[action].includes(role);
```

- **Coarse check:** `@Roles(...)` metadata read by `RolesGuard` at the route.
- **Resource-level check:** the service applies rules that need the record (a MEMBER edits only expenses they created) with the same `can()` plus ownership.
- **Tests:** one parameterized test walks every row of the matrix in `04-household-management.md` against the table.
- **UI:** the same matrix hides actions the user cannot perform. The server remains the only authority.

The request pipeline (`JwtAuthGuard`, `HouseholdGuard`, `RolesGuard`, validation pipe, interceptors, exception filter) is a **chain of responsibility** provided by Nest. Use decorators to **declare metadata** (`@Roles`, `@RateLimit('money-create')`); do not use decorators or interceptors for behaviour that must be inside the business transaction.

### 3.7 Idempotent receiver, explicit and inside the transaction

An interceptor would be tempting (`@Idempotent()`), but the idempotency record must commit or roll back **with** the business change (BR-IDEM-2). An interceptor sits outside the transaction, so a crash between the two could leave a recorded key with no result, or a result with no key. The use case therefore calls `idempotency.begin(tx, ...)` and `idempotency.complete(tx, ...)` itself. The same reasoning keeps **audit writes explicit** (`audit.record(tx, ...)`).

### 3.8 Factory functions for linked expenses

Every expense created on behalf of another record is built by one named function, so the mapping rules of BR-PAY-10 and its siblings live in exactly one place and are unit-tested:

```ts
export const linkedExpense = {
  fromUtilityPayment: (bill, p, ctx): NewExpense => ({ /* amount, date, account category, payer, method, source UTILITY_PAYMENT, generated description */ }),
  fromGroceryTrip:    (list, input, ctx): NewExpense => ({ /* ... source GROCERY_TRIP */ }),
  fromMaintenance:    (task, completion, ctx): NewExpense => ({ /* ... source MAINTENANCE */ }),
  fromOccurrence:     (occ, input, ctx): NewExpense => ({ /* ... source RECURRING */ }),
};
```

Plain functions, not a class hierarchy: there is no state to hold and nothing to subclass.

### 3.9 Query objects and CQRS-lite read services

- **Query object:** a validated filter DTO (`ExpenseFilters`) is converted to a typed `where` and `orderBy` by one builder. The list endpoint, the summary endpoint, and the CSV export all use the same builder, which is how BR-RPT-8 (screens and exports agree) is guaranteed.
- **Read services:** `DashboardService`, `ReportsService`, and analysis endpoints are read-only services that may use raw SQL for aggregates. They never mutate, never share write-side entities, and are free to evolve independently. Same database, so there is no eventual consistency to explain.
- **Facade with isolation:** the dashboard calls widget providers with `Promise.allSettled`, a per-widget timeout, and a concurrency limit, and returns `ok` or `error` per widget (`11-reports-analytics.md`).

### 3.10 Value objects, branded types, and boundary parsing

Raw strings and numbers are parsed into meaningful types **once, at the edge**, and stay typed inside:

```ts
export type DateOnly  = string & { readonly __brand: 'DateOnly' };   // 'YYYY-MM-DD', Karachi local date
export type YearMonth = string & { readonly __brand: 'YearMonth' };  // 'YYYY-MM'
export type MoneyStr  = string & { readonly __brand: 'MoneyStr' };   // '12500.50', exactly two decimals

export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s) => s as DateOnly);
export const money    = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).transform(normalizeMoney);
```

Arithmetic uses a decimal library (`Prisma.Decimal` or `decimal.js`) through `Money` helpers in `packages/shared`; floating-point never touches money. `DateOnly` strings compare correctly with `<` and `<=` because the format is ISO.

### 3.11 Domain errors

Expected business failures are **thrown** as `DomainError(code, httpStatus, details)` and mapped by the single global filter (`15-security-reliability.md`, workflow 57). `Result` or `Either` types are not used: they would add ceremony to every call for little benefit in a codebase where nearly every failure is reported to the user as an error response. Pure domain functions throw `DomainError`; services do not catch it except to translate or retry.

### 3.12 Repository: one per module, used everywhere

**Decision change.** The first version of this blueprint used repositories only "where justified", following the wording of the original brief. It now uses them **consistently**, because one place for all database access is the strongest control for tenant isolation (G2), keeps use cases readable (G6), and keeps raw SQL contained. This still satisfies the brief's "repository or data-access layer", applied uniformly instead of selectively.

Rules:

- Every module has a `repositories/` folder with one or more **concrete** repository classes (for example `UtilityBillsRepository`, `UtilityPaymentsRepository`). **All** database access, Prisma queries and raw SQL alike, lives there. Controllers and services never call Prisma and never build `where` clauses.
- Every method takes `db` first (`Db` is the Prisma client or a transaction client), so the same method works inside a transaction or outside it. A repository never opens a transaction; that is the `UnitOfWork`'s job (section 3.1).
- Methods on household-scoped tables take a `HouseholdScope` second (normally the request context) and apply it in **every** query. There is no unscoped variant, so the safe way is the only way. The explicit exceptions are account-level repositories (users, sessions, auth tokens, global provider lookups, invitation lookup by token hash), named and located accordingly.
- Methods are named by intent (`lockForUpdate`, `listOpenDueBefore`, `sumByCategory`), not by CRUD. They return Prisma model types or small row types, never HTTP DTOs; services map to DTOs.
- Query objects (filter DTO to typed `where`, section 3.9) live beside the repository and are used only by it.
- Read-side aggregates for the dashboard and reports live in the reports module's repositories under the same rules.
- **Not used:** a generic `BaseRepository<T>`, and one interface per repository. Concrete classes injected by Nest are enough, because swapping the database implementation is not a requirement (unlike storage or mail, which are ports, section 3.5).

```ts
export type Db = PrismaClient | Prisma.TransactionClient;
export type HouseholdScope = { readonly householdId: string };

@Injectable()
export class UtilityBillsRepository {
  findById(db: Db, scope: HouseholdScope, id: string) {
    return db.utilityBill.findFirst({ where: { id, householdId: scope.householdId } });
  }

  async lockForUpdate(tx: Prisma.TransactionClient, scope: HouseholdScope, id: string) {
    const rows = await tx.$queryRaw<BillRow[]>`
      SELECT * FROM utility_bills
      WHERE id = ${id}::uuid AND household_id = ${scope.householdId}::uuid
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  async applyPatch(db: Db, scope: HouseholdScope, id: string, patch: BillPatch) {
    const { count } = await db.utilityBill.updateMany({
      where: { id, householdId: scope.householdId },
      data: patch,
    });
    if (count !== 1) throw new DomainError('NOT_FOUND', 404);
  }
}
```

Enforcement:

- ESLint `no-restricted-imports`: `PrismaService` and runtime imports from `@prisma/client` are forbidden in `controllers/`, `services/`, and `domain/` (type-only imports are allowed). Only `repositories/`, `common/db/`, and the module's `queries/` may use them.
- An architecture test (a small `ts-morph` or `dependency-cruiser` check in CI) fails if a repository method for a household-scoped table lacks the `HouseholdScope` parameter.
- Repository tests run against a **real PostgreSQL** (locks, partial indexes, and composite foreign keys cannot be faked). Each scoped method has a negative test: scope of household A with an id from household B returns nothing or `NOT_FOUND`. Services are tested against the same database; pure orchestration tests may mock repositories.

Cost, honestly: more files and some thin pass-through methods. Mitigation: add a repository method only when a use case needs it, and keep repositories free of business rules (those stay in `domain/` functions).

### 3.13 Queue in the database with competing consumers

Reminder occurrences, deliveries, and export jobs are rows in tables. Workers claim rows with `FOR UPDATE SKIP LOCKED`, mark them `PROCESSING` with a lease timestamp, process them, and reclaim stale leases. Consumers are idempotent (unique constraints on their outputs), so retries and crashes cannot duplicate effects. Full design: `10-reminders-notifications.md`. A broker (Redis, RabbitMQ) is introduced only if measured throughput or latency requires it.

## 4. Frontend patterns

| Need | Pattern | Where | Goal |
|---|---|---|---|
| Change one feature in one place | **Feature slices (vertical slices)** with a public API (`index.ts`) | `features/*` | G6 |
| Keep components free of URLs and fetch details | **Custom hooks as the service layer**, one API file per endpoint | `features/*/api` | G6 |
| Consistent, invalidation-friendly cache keys | **Query key factory** and **query options factory** | `lib/query/keys.ts`, `features/*/keys.ts` | G1 |
| After a change, refresh everything affected | **Centralized invalidation map** (observer-like) | `lib/query/invalidation.ts` | G1 |
| Decouple UI from transport and errors | **Adapter**: one API client plus error mapper | `lib/api` | G6 |
| Forms that match server rules | **Schema-first forms**: shared Zod schema, React Hook Form, server-error mapping | All forms | G1, G5 |
| Prevent duplicate money submissions | **Idempotency key hook**, rotated after success | Money forms | G1 |
| Separate logic from markup | **Hooks for logic, presentational components for markup** (the modern form of container and presenter) | Screens | G5 |
| Flexible, accessible UI primitives | **shadcn/ui** (Radix + Tailwind), owned copies in `components/ui`, **variants** via `cva` | Every interactive control | G6 |
| Domain fields without a second kit | **Compose** shadcn primitives into wrappers (`MoneyInput`, `ConfirmDialog`, `StatusBadge`) | `components/forms`, `components/feedback` | G6 |
| Shareable, back-button-friendly views | **State in the URL** for filters, month, tab | Lists and reports | G6 |
| Show only permitted actions | **Permission gate** (`<Can action="expense.void">`) using the shared matrix | Screens | G2 |
| Session and household context | **Provider composition**, small contexts | `providers/` | G6 |
| Visual variants without `switch` sprawl | **Lookup tables** mapping status to icon, text, and style | `StatusBadge` (on shadcn `Badge`) | G6 |
| Resilient screens | **Error boundaries** and route-level `loading.tsx` and `error.tsx` | App Router | G3 |
| Responsiveness for non-financial toggles | **Optimistic updates** with rollback, for toggles only | Shopping ticks, mark read | G1 (limits scope) |
| Aggregated first paint | **Facade endpoint** (`/dashboard`) with per-widget status | Dashboard | G6 |

Avoided on the frontend: a second UI library (MUI, Chakra, Ant, …), hand-rolled accessible dialogs/selects in feature code, higher-order components and render props (hooks replace them), a global store for server data, context for frequently changing state, and barrel files other than a feature's public API. Screen-to-primitive mapping: `14-frontend-design.md` §3.0; install and composition rules: `20-frontend-architecture.md` §8.

## 5. Patterns deliberately not used

| Pattern | Why not (now) | Revisit when |
|---|---|---|
| Microservices | One small team and one deployable; distributed transactions would endanger G1 | Independent scaling or team boundaries become real |
| Full CQRS with event sourcing | The audit log and void model already give history; replaying events adds large complexity | A regulatory or analytics requirement demands full event history |
| Generic `BaseRepository<T>`, or an interface per repository | Hides `tx`, duplicates Prisma, adds no safety. Concrete per-module repositories are used instead (section 3.12) | Not planned |
| Message broker (Redis, Kafka, RabbitMQ) | The database queue suffices and costs nothing | Sustained throughput or latency that Postgres cannot serve |
| Saga or orchestration | No cross-service transactions exist | If services are split |
| Active Record, service locator, global singletons | Hide dependencies and make tests harder | Not planned |
| Abstract factory and builder hierarchies | Simple functions cover every construction need here | Not planned |
| Result and Either types everywhere | Exceptions plus one filter are simpler for this codebase | If a module becomes a library with many internal failure paths |
| GraphQL | REST with fixed screens is simpler and cacheable; one client | Many independent clients with divergent data needs |
| Full tactical DDD (aggregates, repositories per aggregate, domain events everywhere) | Overhead exceeds benefit at this size; value objects and pure functions give most of the gain | Domain complexity grows well beyond the current rules |
| Global client-side store (Redux, Zustand) for server data | TanStack Query already owns that responsibility | Complex client-only workflows appear |
| Real-time sockets | Polling every 60 seconds meets the need | Live collaboration features |

## 6. Backend code organization (`apps/api`)

```
apps/api/
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/                       M001 ... M012, hand-edited SQL where needed
│  └─ seed/                             providers, demo data (development only)
├─ src/
│  ├─ main.ts   app.module.ts
│  ├─ config/                           Zod-validated configuration
│  ├─ common/                           CROSS-CUTTING, NO BUSINESS RULES
│  │  ├─ guards/                        jwt-auth, household, roles
│  │  ├─ decorators/                    @Roles, @CurrentContext, @RateLimit
│  │  ├─ pipes/                         zod-validation.pipe
│  │  ├─ filters/                       all-exceptions.filter (diagram 57)
│  │  ├─ interceptors/                  request-id, logging
│  │  ├─ errors/                        domain-error.ts, error-codes.ts
│  │  ├─ context/                       HouseholdContext (userId, memberId, householdId, role, today)
│  │  ├─ db/                            prisma.service, unit-of-work, locks.ts, scoped-query helpers
│  │  ├─ audit/                         audit.service
│  │  ├─ idempotency/                   idempotency.service
│  │  └─ clock/                         clock.service (Karachi)
│  ├─ infrastructure/                   ADAPTERS (ports live next to their users)
│  │  ├─ storage/                       storage.port.ts, local-disk.storage.ts, s3.storage.ts
│  │  ├─ mail/                          mail.port.ts, smtp.mail.ts, console.mail.ts
│  │  ├─ push/                          push.port.ts, web-push.push.ts
│  │  └─ ocr/                           ocr.port.ts, tesseract.ocr.ts  (optional)
│  ├─ modules/
│  │  ├─ auth/  users/  households/        (members and invitations are services inside households)
│  │  ├─ categories/  expenses/  budgets/   (recurring expenses are services inside expenses)
│  │  ├─ utilities/  groceries/  maintenance/
│  │  ├─ reminders/  notifications/         (the calendar feed is a service inside reminders)
│  │  ├─ reports/                           (the dashboard is a service inside reports)
│  │  ├─ attachments/  exports/  health/
│  │  └─ <module>/
│  │     ├─ <module>.module.ts
│  │     ├─ controllers/                HTTP only: parse, call use case, shape response
│  │     ├─ services/                   USE CASES: orchestration, I/O, transactions
│  │     ├─ domain/                     PURE functions, state tables, policies (no Nest, no Prisma)
│  │     ├─ repositories/               ALL database access: household-scoped, transaction-aware (section 3.12)
│  │     ├─ queries/                    query objects (filter to where) used by the repositories; read-service helpers
│  │     ├─ dto/                        Zod schemas re-exported from @gharmanager/shared
│  │     ├─ events/                     event types and listeners
│  │     ├─ jobs/                       scheduled job classes (advisory-locked)
│  │     └─ *.spec.ts                   colocated Jest unit tests (domain and services)
│  └─ testing/                          test database setup, factories, fakes of the ports
└─ test/                                supertest suites, tenant-isolation suite generated from the route table
```

Rules: `domain/` imports no framework code; modules talk through exported services; `common/` has no module-specific rules; ports have in-memory fakes under `testing/`; a module never reads another module's tables directly; services and controllers never run database queries, because all access goes through the module's repositories (section 3.12). Colocated `*.spec.ts` files next to the code under test are allowed and preferred for pure domain rules.

## 7. Pull request checklist for patterns

- Does a new calculation that affects money live in a pure `domain/` function with table-driven tests citing a `BR-` rule?
- Does every money-creating or balance-changing use case run in one `UnitOfWork`, take the needed lock, record audit and idempotency **inside** the transaction, and emit events **after** commit?
- Is every database query a repository method taking `db` and the household scope and filtering by `householdId`, with no Prisma calls in services or controllers, and is the route covered by the tenant isolation suite?
- Is variation (new channel, new schedule type, new storage) added as a new strategy or adapter rather than a branch in existing code?
- Does a new status follow the rule in section 3.3 (derived, or transition table)?
- Is a new abstraction justified by a named problem from section 1? If not, remove it.
- Frontend: does the screen use feature hooks, shared schemas, URL state for filters, the invalidation map, and the permission gate, with no direct `fetch` in components?
- Frontend UI: are buttons, inputs, selects, dialogs, sheets, tabs, menus, checkboxes, switches, badges, skeletons, and toasts **shadcn/ui** primitives (or thin wrappers that compose them)? If a primitive was missing, was it added via `shadcn add` into `components/ui` rather than reinvented in the feature?
