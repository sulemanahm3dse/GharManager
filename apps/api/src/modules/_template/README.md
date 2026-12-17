# Module template

Copy this folder when adding a Nest feature module (Phase 1+).

```
modules/<name>/
  <name>.module.ts
  controllers/          # HTTP only
  services/             # use cases + transactions
  domain/               # pure functions (no Nest, no Prisma) + *.spec.ts
  repositories/         # ALL database access, household-scoped
  queries/              # filter DTOs → where clauses
  dto/                  # re-export Zod schemas from @gharmanager/shared
  events/               # optional
  jobs/                 # optional scheduled jobs
```

Rules:

1. Controllers parse input, call a service, shape the response.
2. Services orchestrate; they never call Prisma directly.
3. Repositories take `(db, householdId, …)` and always filter by `householdId`.
4. Put money/date rules in `domain/` with colocated `*.spec.ts` tests citing `BR-` IDs.
5. Wire guards: `JwtAuthGuard` → `HouseholdGuard` → `RolesGuard`.
6. Record audit + idempotency inside the same transaction as financial writes.
