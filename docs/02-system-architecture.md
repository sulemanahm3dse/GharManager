# 02. System Architecture

Covers diagrams 2-7: high-level architecture, frontend, backend modules, module dependencies, deployment, and external integrations.

## 1. Architectural principles

1. **Modular monolith.** One NestJS process, strict module boundaries, no microservices.
2. **One database, one source of truth.** PostgreSQL. `expenses` holds actual spending.
3. **No infrastructure without a demonstrated need.** No Redis, Kafka, or RabbitMQ. Jobs are coordinated through PostgreSQL.
4. **Server-side authorization always.** Household access is verified on the server for every scoped operation.
5. **Free by default.** Paid or third-party services are optional adapters behind interfaces.

## 2. High-level system architecture (Diagram 2)

```mermaid
flowchart TB
  subgraph Client["Client"]
    PWA["Next.js PWA<br/>mobile-first"]
    SW["Service worker<br/>cache + Web Push"]
  end

  subgraph Server["Application server"]
    API["NestJS API<br/>/api/v1"]
    JOBS["Scheduled jobs<br/>@nestjs/schedule"]
  end

  subgraph Data["Data"]
    PG[("PostgreSQL")]
    FS[("File storage<br/>local disk via interface")]
  end

  subgraph Optional["Optional external services"]
    SMTP["SMTP server"]
    PUSH["Browser push service<br/>VAPID"]
  end

  PWA -->|"HTTPS + httpOnly cookies"| API
  SW --- PWA
  API --> PG
  API --> FS
  JOBS --> PG
  JOBS -.-> SMTP
  JOBS -.-> PUSH
  API -.-> SMTP
  PUSH -.-> SW
```

The API and the jobs share one codebase and one process in the MVP. They can be split into two processes later without changing module code, because jobs coordinate through the database, not in-memory state.

## 3. Frontend architecture (Diagram 3)

```mermaid
flowchart TD
  subgraph NextApp["Next.js app, App Router"]
    ROUTES["Routes and layouts<br/>app/"]
    FEAT["Feature modules<br/>expenses, utilities, budgets, ..."]
    UI["shadcn/ui + Tailwind<br/>shared components"]
  end

  subgraph State["State and data"]
    TQ["TanStack Query<br/>server state, cache, retries"]
    RHF["React Hook Form + Zod<br/>form state, validation"]
    HH["Active household context<br/>persisted per device"]
  end

  subgraph Net["Network layer"]
    API_CLIENT["Typed API client<br/>fetch wrapper"]
    ERR["Error mapper<br/>API error to UI message"]
  end

  ROUTES --> FEAT
  FEAT --> UI
  FEAT --> RHF
  FEAT --> TQ
  TQ --> API_CLIENT
  RHF --> API_CLIENT
  HH --> API_CLIENT
  API_CLIENT --> ERR
  API_CLIENT -->|"REST"| BACKEND["NestJS API"]
```

**Decisions**

- Rendering: server components for static shells; client components for interactive screens. Authenticated data is fetched client-side with TanStack Query (simpler caching and invalidation than mixing server fetches).
- **UI primitives:** **shadcn/ui** (New York, CSS variables, copies under `components/ui`) is the only component kit. Screens compose those primitives (or thin domain wrappers); see `14-frontend-design.md` §3.0 and `20-frontend-architecture.md` §8.
- Active household is held client-side, sent in the URL (`/h/:householdId/...`), and **re-verified by the server on every request**.
- Zod schemas are shared with the backend through a `packages/shared` workspace package, so DTO validation and form validation cannot drift.
- Idempotency keys (UUID) are generated when a form opens and reused on retry.
- Folder layout: feature-based structure on the App Router with enforced one-way dependencies. The complete tree, dependency rules, and code conventions are in `20-frontend-architecture.md`. The design patterns behind both applications are in `19-design-patterns.md`.

## 4. Backend modular architecture (Diagram 4)

```mermaid
flowchart TB
  subgraph Edge["HTTP edge"]
    MW["Middleware: request id, logging, rate limit"]
    GUARDS["Guards: JwtAuthGuard, HouseholdGuard, RolesGuard"]
    PIPES["ValidationPipe + Zod DTOs"]
    FILTER["Global exception filter"]
  end

  subgraph Modules["Feature modules"]
    AUTH["auth"]
    USERS["users"]
    HH["households"]
    EXP["expenses"]
    CAT["categories"]
    UTL["utilities"]
    BUD["budgets"]
    REM["reminders"]
    NOT["notifications"]
    RPT["reports"]
    ATT["attachments"]
    MNT["maintenance"]
    GRC["groceries"]
    XPT["exports"]
  end

  subgraph Shared["Shared infrastructure"]
    PRISMA["PrismaService"]
    STORE["StorageService interface"]
    MAIL["MailService interface"]
    AUDIT["AuditService"]
    IDEM["IdempotencyService"]
    CLOCK["ClockService, Asia/Karachi"]
  end

  Edge --> Modules
  Modules --> Shared
  PRISMA --> PG[("PostgreSQL")]
  STORE --> FS[("Disk")]
  MAIL -.-> SMTP["SMTP"]
```

**Module layout** (every module follows the same shape; only add a file when it earns its place):

```
apps/api/src/modules/expenses/
  expenses.module.ts
  expenses.controller.ts      HTTP only: parse, call service, shape response
  expenses.service.ts         business rules, transactions
  repositories/               ALL database access for the module: household-scoped, transaction-aware (19-design-patterns.md section 3.12)
  dto/                        create-expense.dto.ts, update-expense.dto.ts, list-expenses.query.ts
  expenses.service.spec.ts    Jest tests for business rules
```

**Request pipeline for a household-scoped call**

1. `JwtAuthGuard` authenticates the user.
2. `HouseholdGuard` reads `:householdId` from the route, loads the user's membership, rejects with 404 if none (does not reveal that the household exists), and attaches `{ householdId, role }` to the request.
3. `RolesGuard` checks the endpoint's required role.
4. The service receives `householdId` from the **request context, never from the body**, and includes it in every query.
5. Resource lookups use `findFirst({ where: { id, householdId } })` so a valid ID from another household returns 404.

**Why Prisma (D1).** Strong TypeScript inference supports the strict-typing principle; `Decimal` maps to `numeric`; migrations are straightforward. Raw SQL is used for partial unique indexes, `FOR UPDATE` locks, and `SKIP LOCKED` in the job runner.

**Transactions.** Services use `prisma.$transaction(async tx => ...)` for: payment + linked expense, bill + attachments, ownership transfer, expense void + linked-record effects, and job occurrence claim + delivery record.

## 5. Module dependency diagram (Diagram 5)

Arrows point from the dependent module to the module it depends on. Dependencies flow downward only, with no cycles.

```mermaid
flowchart TD
  RPT["reports"] --> EXP["expenses"]
  RPT --> MNT["maintenance"]
  RPT --> GRC["groceries"]
  RPT --> BUD["budgets"]
  RPT --> UTL["utilities"]
  BUD --> EXP
  BUD --> CAT["categories"]
  UTL --> EXP
  UTL --> ATT["attachments"]
  EXP --> CAT
  EXP --> ATT
  EXP --> HH["households"]
  CAT --> HH
  UTL --> HH
  BUD --> HH
  XPT["exports"] --> HH
  BUD -->|"threshold alerts"| NOT
  REM["reminders"] --> HH
  REM --> NOT
  REM --> UTL
  REM --> EXP
  REM --> MNT
  REM --> GRC
  MNT --> EXP
  MNT --> HH
  GRC --> EXP
  GRC --> HH
  NOT["notifications"] --> HH
  HH --> USERS["users"]
  AUTH["auth"] --> USERS
  ATT --> HH
```

**Cross-module communication rules**

- Modules call each other **only through exported services** (e.g. `UtilitiesService` calls `ExpensesService.createLinked(tx, ...)`), never each other's Prisma models directly.
- The linked-expense call receives the caller's transaction client so both writes commit or fail together.
- `reminders` and `notifications` are **leaf consumers**: `utilities` and `expenses` do not import them. Instead, the reminder job *reads* due items through exported query methods. This keeps financial modules free of notification concerns.
- Domain events are used sparingly, in-process only (`EventEmitter2`, no broker). The first and so far only event is `expense.changed`, emitted after an expense change commits. It lets `budgets` evaluate overspending alerts without `expenses` importing `budgets`, which would create a dependency cycle (see `07-budget-management.md`, A31). Listener failures are logged and never fail the originating request; an hourly safety-net job covers lost events.
- `notifications` is a low-level provider (`NotificationsService.notify()`, idempotent by `dedupe_key`) that modules such as `budgets` may call. `reminders` remains a leaf consumer that reads due items through exported query methods.

## 6. Application deployment architecture (Diagram 6)

```mermaid
flowchart TB
  USER["User browser / installed PWA"] -->|"HTTPS 443"| PROXY

  subgraph VPS["Single VPS, Docker Compose"]
    PROXY["Reverse proxy<br/>Caddy: TLS, gzip, rate limit"]
    WEB["web container<br/>Next.js"]
    API["api container<br/>NestJS + jobs"]
    DB[("postgres container<br/>volume: pgdata")]
    FILES[("volume: uploads<br/>private, not web-served")]
    BACKUP["backup container<br/>cron pg_dump + uploads sync"]
  end

  PROXY -->|"/"| WEB
  PROXY -->|"/api"| API
  WEB -->|"SSR fetch, internal network"| API
  API --> DB
  API --> FILES
  BACKUP --> DB
  BACKUP --> FILES
  BACKUP -->|"encrypted copy"| OFFSITE[("Off-site storage<br/>object store or another host")]
```

**Notes**

- Only the proxy exposes a public port. Postgres and the API are reachable only on the internal Docker network.
- Uploads are served **through the API** after an authorization check, never as static files.
- Environments: `development` (local Docker Compose, local disk), `staging` (optional), `production`.
- Secrets come from environment variables or Docker secrets, never from the repository.
- Backups: nightly `pg_dump`, 14 daily + 8 weekly retained, uploads synced, **restore tested monthly**. A backup nobody has restored is not a backup.
- CI (GitHub Actions): lint, type-check, Jest, Prisma migration check, Playwright smoke tests, then image build.
- Scaling path if ever needed: move Postgres to a managed instance, run two API replicas (jobs remain safe because of `SKIP LOCKED`), move uploads to S3-compatible storage by swapping the `StorageService` implementation.

## 7. External service integration (Diagram 7)

```mermaid
flowchart LR
  subgraph Core["GharManager, required"]
    API["NestJS API"]
    JOBS["Jobs"]
  end

  subgraph Adapters["Adapter interfaces"]
    MAIL["MailService"]
    PUSH["PushService"]
    STORE["StorageService"]
    OCR["OcrService, Phase 6"]
  end

  subgraph Impl["Implementations"]
    SMTP["SmtpMailService<br/>free SMTP tier or own server"]
    LOGMAIL["ConsoleMailService<br/>dev: prints to log"]
    WEBPUSH["WebPushService<br/>web-push library, VAPID"]
    LOCAL["LocalDiskStorage"]
    S3["S3Storage, optional later"]
    TESS["TesseractOcr, optional server adapter<br/>default OCR runs in the browser, A28"]
  end

  API --> MAIL
  JOBS --> MAIL
  JOBS --> PUSH
  API --> STORE
  API --> OCR
  MAIL --> SMTP
  MAIL --> LOGMAIL
  PUSH --> WEBPUSH
  STORE --> LOCAL
  STORE -.-> S3
  OCR --> TESS
```

| Integration | Required? | Failure behavior |
|---|---|---|
| SMTP | Optional. Needed for password reset emails and email invites | If unconfigured or failing: invite links can be copied and shared manually; reset is unavailable, and this is shown clearly in the UI and ops docs |
| Web Push | Optional, best effort (limited on iOS) | In-app notification is always created first; push failure is logged, retried up to 3 times, never blocks anything |
| Storage | Required (local default) | Upload errors surface to the user; DB row is only created after the file is stored successfully |
| OCR | Phase 6, optional. Runs **in the browser** by default (Tesseract.js in a Web Worker, scripts and language data self-hosted, A28); a server-side adapter is optional | Falls back to manual entry. Output is always shown for user verification and never saved automatically |
| Utility companies, banks | **Not integrated** | Payments are manual records only |

## 8. Cross-cutting conventions

| Concern | Convention |
|---|---|
| IDs | UUIDv7 (time-ordered) as `uuid` primary keys |
| Timestamps | `timestamptz` in UTC; business dates as `date`; month boundaries computed in `Asia/Karachi` |
| Money | `numeric(14,2)`; serialized in JSON as **strings** (`"1234.50"`) to avoid float errors; parsed with a decimal library on the client |
| API errors | `{ "error": { "code": "BILL_OVERPAYMENT", "message": "...", "details": {...}, "requestId": "..." } }` |
| Pagination | Cursor-based for lists that grow (expenses, notifications); page/limit acceptable for small lists |
| Idempotency | `Idempotency-Key` header required on payment and expense creation; stored with response for 24 h |
| Soft delete | Financial records are voided, not deleted. Other records use `deleted_at` where history matters. See `12-database-design.md` |
| Audit | Append-only `audit_logs` for financial and membership changes |
| Config | Validated at startup with Zod; app refuses to boot on missing required config |
| Logging | JSON logs with request ID, user ID, household ID; no passwords, tokens, or full bill contents |

## 9. Architectural risks and mitigations

| Risk | Mitigation |
|---|---|
| Cross-household data leak | Central guard, every query includes `householdId`, automated tests that attempt cross-household access for every endpoint, optional RLS later |
| Double-counted money | Single source of truth (`expenses`), unique constraint on (`source_type`, `source_id`), reports read only `expenses` |
| Duplicate notifications or recurring postings | Unique (`reminder_id`, `scheduled_for`) occurrence rows; `SKIP LOCKED` claim |
| Concurrent payments exceeding a bill | `SELECT ... FOR UPDATE` on the bill row inside the payment transaction |
| Single point of failure (one VPS) | Tested backups and documented restore; acceptable for MVP |
| Provider bill formats vary | Flexible `line_items` JSONB, no provider logic in code, OCR optional |
| Free-tier SMTP limits | Invite links work without email; reset email volume is low |

## 10. Next documents

Documents 03 onward build on this foundation, in the order listed in the README.
