# `@gharmanager/web`

Next.js App Router shell. Feature folders follow `docs/20-frontend-architecture.md`.

## UI: shadcn/ui (required)

All interactive controls use **shadcn/ui** primitives under `src/components/ui` (configured by `components.json`: New York style, CSS variables). Domain wrappers in `src/components/forms` and `src/components/feedback` compose those primitives — they do not replace them.

```bash
# from apps/web — add a missing primitive into components/ui
pnpm dlx shadcn@latest add button input label select dialog sheet tabs form
```

Do not introduce MUI/Chakra/Ant/etc., and do not hand-style raw HTML controls for buttons, inputs, selects, or dialogs in feature screens. Screen → primitive map: `docs/14-frontend-design.md` §3.0.

## Commands

```bash
pnpm dev
pnpm build
pnpm test
pnpm test:e2e
```

## Phase 0 surface

- App shell, theme tokens, shadcn `Button` / `Input` (extend with Select, Dialog, Sheet, Form, … as screens need them)
- API client with CSRF header and cookie credentials
- TanStack Query provider and key roots
- `MoneyInput`, `DateField` (wrap shadcn `Input`), empty/error/offline feedback
- Public login/register placeholders
- Household dashboard placeholder at `/h/[householdId]/dashboard`
