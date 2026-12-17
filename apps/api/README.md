# `@gharmanager/api`

NestJS modular monolith. Phase 0 ships cross-cutting infrastructure and health endpoints only.

## Commands

```bash
pnpm dev                 # watch mode
pnpm build
pnpm test
pnpm prisma:migrate      # interactive migrate
pnpm prisma:deploy       # apply committed migrations
pnpm prisma:generate
```

## Layout

See `docs/19-design-patterns.md` section 6 and `src/modules/_template/README.md`.

## Health

- `GET /api/v1/health/live`
- `GET /api/v1/health/ready`
- `GET /api/v1/config/public`
