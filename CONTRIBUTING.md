# Contributing to GharManager

Design docs live in `docs/`. Read `README.md` and `docs/16-development-roadmap.md` before starting a phase.

## Local setup

```bash
cp .env.example .env
ln -sfn ../../.env apps/api/.env
ln -sfn ../../.env apps/web/.env
pnpm install
# Podman or Docker — Postgres is published on host port 5433
podman compose -f infra/docker/docker-compose.dev.yml up -d
# or: docker compose -f infra/docker/docker-compose.dev.yml up -d
pnpm --filter @gharmanager/shared build
pnpm --filter @gharmanager/api exec prisma migrate deploy
pnpm --filter @gharmanager/api exec prisma generate
pnpm dev
```

- Web: http://localhost:3000
- API health: http://localhost:3001/api/v1/health/live
- Postgres (dev compose): `localhost:5433`

## Adding a NestJS module

1. Copy the guidance in `apps/api/src/modules/_template/README.md`.
2. Add Zod schemas to `packages/shared` first.
3. Create `controllers/`, `services/`, `domain/`, `repositories/`.
4. Wire `JwtAuthGuard` → `HouseholdGuard` → `RolesGuard` on household routes.
5. Keep Prisma calls inside repositories only.
6. Add tenant-isolation coverage when the endpoint is household-scoped.

## Adding a frontend feature

1. Create `apps/web/src/features/<name>/` with `api/`, `components/`, `keys.ts`, `index.ts`.
2. Reuse schemas from `@gharmanager/shared`.
3. Build UI on **shadcn/ui** only: import from `@/components/ui` (or wrappers in `components/forms` / `feedback` / `layout`). Map screens to primitives in `docs/14-frontend-design.md` §3.0. If a primitive is missing, from `apps/web` run `pnpm dlx shadcn@latest add <name>` — do not add another UI library or style raw `<button>` / `<input>` / `<select>` / `<dialog>` in feature code. Full rules: `docs/20-frontend-architecture.md` §8 and §15.
4. Add thin route files under `apps/web/src/app/`.
5. Cover the primary journey with Playwright when the feature is usable.

## Phase 1 checks

```bash
pnpm --filter @gharmanager/api test
pnpm --filter @gharmanager/api test:e2e
```

API e2e covers register → create household → invite → accept + tenant isolation.

## Spikes still open

Documented in `docs/18-consistency-review.md` §8: Serwist vs hand-written SW, `next-intl`, CSP nonces, production hosting (D15).
