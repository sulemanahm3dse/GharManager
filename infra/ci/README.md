# CI

GitHub Actions workflow lives at `.github/workflows/ci.yml`.

It runs lint, typecheck, unit tests, Prisma migrate against ephemeral Postgres, app builds, and a Playwright smoke test of the web shell.
