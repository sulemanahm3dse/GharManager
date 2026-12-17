# 20. Frontend Architecture and Folder Structure

The code organization for `apps/web`. It follows the structure most professional React and Next.js teams converge on for applications of this size: a **feature-based (vertical slice) architecture** on top of the **Next.js App Router**, with a thin routing layer, one-way dependencies, and a shared contract package. It is the structure popularized by the "bulletproof-react" reference architecture, adapted to the App Router and to this blueprint's rules.

Screens, UX patterns, and states are in `14-frontend-design.md`. The patterns used and why are in `19-design-patterns.md`. The API contract is `13-api-specification.md`.

## 1. Principles

1. **Organize by feature, not by file type.** Everything about expenses lives under `features/expenses`. A change to a feature touches one folder.
2. **`app/` is only routing.** Route files compose feature screens. They hold no business logic and little markup.
3. **Dependencies point one way:** `app` to `features` to shared building blocks to the shared contract package. Never the reverse, and features do not import each other except through a small allowed list (section 4).
4. **Server state and UI state are different things.** Server data is owned by TanStack Query; UI state is local, URL-based, or a tiny context. No global store for server data.
5. **The contract is shared, not copied.** Zod schemas, types, money helpers, error codes, limits, and the permission matrix live in `packages/shared` and are used by both the API and the web app.
6. **Small public surfaces.** Each feature exposes an `index.ts` with only what other code may use.
7. **Boundaries are enforced by tooling** (ESLint rules in CI), not by good intentions.

## 2. Monorepo layout

```
gharmanager/
├─ apps/
│  ├─ web/                    Next.js application (this document)
│  └─ api/                    NestJS application (see 19-design-patterns.md section 6)
├─ packages/
│  ├─ shared/                 Zod schemas, types, money and date helpers, error codes, limits, permissions
│  └─ config/                 shared eslint, tsconfig, prettier presets
├─ infra/
│  ├─ docker/                 compose files, Caddyfile, backup scripts
│  └─ ci/                     pipeline definitions
├─ docs/                      this blueprint
├─ package.json               workspaces, scripts
├─ pnpm-workspace.yaml
└─ turbo.json                 task pipeline (build, lint, typecheck, test)
```

Package manager and task runner: **pnpm workspaces** with **Turborepo** (both free and open source). The API imports `@gharmanager/shared` for validation; the web app imports the same package for forms and types.

## 3. `apps/web` folder structure

```
apps/web/
├─ public/
│  ├─ icons/                          PWA icons (192, 512, maskable)
│  └─ tesseract/                      self-hosted OCR worker, core, language data (Phase 6)
├─ e2e/                               Playwright
│  ├─ fixtures/                       authenticated storage state, seeded household helper
│  ├─ pages/                          page objects (login, dashboard, add-expense, bill-details, ...)
│  └─ tests/                          *.spec.ts, one per journey in 14-frontend-design.md section 8
├─ src/
│  ├─ app/                            ROUTING LAYER ONLY
│  │  ├─ layout.tsx                   root: fonts, <AppProviders>, metadata, theme
│  │  ├─ globals.css                  Tailwind layers and design tokens (CSS variables)
│  │  ├─ manifest.ts                  web app manifest
│  │  ├─ not-found.tsx   error.tsx    global fallbacks
│  │  ├─ (public)/                    no session required
│  │  │  ├─ login/page.tsx
│  │  │  ├─ register/page.tsx
│  │  │  ├─ forgot-password/page.tsx
│  │  │  ├─ reset-password/page.tsx
│  │  │  └─ invite/[token]/page.tsx
│  │  └─ (app)/                       requires a session
│  │     ├─ layout.tsx                <AuthGate>: loads current user, redirects on 401
│  │     ├─ onboarding/page.tsx
│  │     ├─ notifications/page.tsx
│  │     ├─ profile/page.tsx
│  │     └─ h/[householdId]/
│  │        ├─ layout.tsx             <HouseholdProvider> + <AppShell> (tab bar, sidebar, switcher)
│  │        ├─ dashboard/page.tsx
│  │        ├─ expenses/              page.tsx, new/page.tsx, [expenseId]/page.tsx
│  │        ├─ recurring/page.tsx
│  │        ├─ utilities/             page.tsx, accounts/[accountId]/page.tsx,
│  │        │                         bills/new/page.tsx, bills/[billId]/page.tsx
│  │        ├─ budgets/               page.tsx, [month]/categories/page.tsx
│  │        ├─ groceries/             page.tsx, [listId]/page.tsx            (Phase 4)
│  │        ├─ maintenance/page.tsx                                         (Phase 4)
│  │        ├─ calendar/page.tsx                                            (Phase 4)
│  │        ├─ reports/page.tsx
│  │        ├─ members/page.tsx
│  │        └─ settings/page.tsx
│  │
│  ├─ features/                       VERTICAL SLICES (business code lives here)
│  │  ├─ auth/
│  │  ├─ households/                  create, list, switcher, settings, delete and restore
│  │  ├─ members/                     members, roles, invitations, accept-invite
│  │  ├─ catalog/                     categories and payment methods (reference data)
│  │  ├─ attachments/                 upload, gallery, viewer (reference feature)
│  │  ├─ expenses/
│  │  ├─ recurring/
│  │  ├─ budgets/
│  │  ├─ utility-accounts/            providers, accounts, meter readings, analysis
│  │  ├─ utility-bills/               bills, payments, comparison, duplicate dialogs
│  │  ├─ groceries/                   (Phase 4)
│  │  ├─ maintenance/                 (Phase 4)
│  │  ├─ reminders/                   custom reminders (Phase 4)
│  │  ├─ calendar/                    (Phase 4)
│  │  ├─ notifications/               inbox, push opt-in, preferences
│  │  ├─ dashboard/                   composes widgets exported by other features
│  │  ├─ reports/                     monthly, yearly, trends, forecast, exports
│  │  ├─ data-export/                 export request and status (account and household)
│  │  └─ profile/                     profile, security, sessions, account deletion
│  │
│  ├─ components/                     SHARED, FEATURE-AGNOSTIC UI
│  │  ├─ ui/                          shadcn/ui primitives (button, dialog, sheet, input, ...)
│  │  ├─ layout/                      app-shell, bottom-tab-bar, sidebar, page-header, household-switcher
│  │  ├─ forms/                       money-input, date-field, form-field, select-field, submit-button
│  │  └─ feedback/                    empty-state, error-state, skeletons, offline-banner,
│  │                                  status-badge, metric-label, confirm-dialog, reauth-dialog
│  │
│  ├─ hooks/                          GLOBAL HOOKS: use-idempotency-key, use-online-status,
│  │                                  use-media-query, use-debounce, use-url-state
│  ├─ lib/                            INFRASTRUCTURE, NO BUSINESS CODE
│  │  ├─ api/                         client.ts, errors.ts (ApiError, error-code to message key), apply-server-errors.ts
│  │  ├─ query/                       query-client.ts, keys.ts (root keys), invalidation.ts
│  │  ├─ format/                      money.ts, date.ts, number.ts (display only; arithmetic is in shared/money)
│  │  ├─ i18n/                        messages/en.json, t.ts
│  │  ├─ pwa/                         register-sw.ts, push.ts, install-prompt.ts
│  │  └─ utils.ts                     cn() and tiny pure helpers
│  ├─ providers/                      app-providers.tsx, query-provider.tsx, theme-provider.tsx,
│  │                                  household-provider.tsx, auth-provider.tsx
│  ├─ config/                         env.ts (Zod-validated), routes.ts (typed route builders), constants.ts
│  ├─ styles/                         tokens.css (colors, radii, spacing as CSS variables)
│  ├─ types/                          ambient and global types only
│  ├─ testing/                        test-utils.tsx (render with providers), mocks/handlers (MSW),
│  │                                  factories/ (typed test data builders)
│  └─ middleware.ts                   cheap redirect when no session cookie exists (UX, not security)
├─ next.config.ts                     rewrites /api to the API in development, security headers, CSP nonces
├─ tailwind.config.ts   postcss.config.mjs   components.json (shadcn)
├─ vitest.config.ts   playwright.config.ts   eslint.config.mjs   tsconfig.json
└─ package.json
```

### 3.1 Inside a feature

```
features/expenses/
├─ api/                         one file per endpoint
│  ├─ get-expenses.ts           queryOptions + useExpenses()
│  ├─ get-expense.ts
│  ├─ create-expense.ts         fetcher + useCreateExpense()
│  ├─ update-expense.ts
│  ├─ void-expense.ts
│  └─ get-expense-summary.ts
├─ components/
│  ├─ expense-list-screen.tsx   the screen a route renders ("screen" = top-level feature component)
│  ├─ expense-row.tsx
│  ├─ expense-filters-sheet.tsx
│  ├─ add-expense-screen.tsx
│  ├─ add-expense-form.tsx
│  ├─ expense-details-screen.tsx
│  ├─ void-expense-dialog.tsx
│  └─ widgets/                  dashboard widgets this feature owns
│     ├─ spent-this-month-widget.tsx
│     └─ recent-transactions-widget.tsx
├─ hooks/                       use-expense-filters.ts (URL state), use-recent-categories.ts
├─ schemas/                     UI-only schemas (filters form). Contract schemas come from @gharmanager/shared
├─ utils/                       group-by-date.ts, source-badge.ts (pure)
├─ keys.ts                      expenseKeys factory
├─ index.ts                     PUBLIC API: screens, widgets, a few hooks
└─ expenses.test.tsx            or colocated *.test.tsx next to each unit
```

Rules inside a feature:

- `api/` is the only place that calls `lib/api`. Components never call `fetch` or the client directly.
- Components import hooks from `api/` and `hooks/`; they do not know URLs.
- `utils/` is pure and has no React or network code, so it is trivially unit-tested.
- Anything used by two features moves up a level (`components/` for UI, `lib/` for infrastructure, `packages/shared` for contract logic); it is not imported sideways.

### 3.2 The shared contract package

```
packages/shared/src/
├─ schemas/            expense.schema.ts, utility-bill.schema.ts, budget.schema.ts, ...   (Zod, one per module)
├─ types/              z.infer exports and API response types (Expense, Page<T>, ApiErrorBody, ...)
├─ money/              Money helpers over a decimal library: parse, add, compare, format-neutral toString
├─ dates/              DateOnly, YearMonth, karachiToday(), month ranges
├─ errors/             error-codes.ts (generated from the registry in 13-api-specification.md)
├─ constants/          limits.ts (amounts, attachment sizes, thresholds from 17-business-rules.md section 15)
├─ permissions/        permission matrix: can(role, action, resource) used by the UI to show or hide actions
└─ index.ts
```

The permission matrix in `packages/shared` drives **what the UI shows** (for example hiding "Void" from MEMBERs). The **server** still enforces every rule; the UI check is a convenience, never a control.

## 4. Dependency rules

```mermaid
flowchart TD
  APP["app/<br/>routes and layouts"] --> FEAT["features/<br/>vertical slices"]
  APP --> PROV["providers/"]
  PROV --> LIB
  FEAT --> COMP["components/<br/>ui, layout, forms, feedback"]
  FEAT --> HOOKS["hooks/"]
  FEAT --> LIB["lib/<br/>api, query, format, i18n, pwa"]
  COMP --> LIB
  HOOKS --> LIB
  LIB --> SHARED["packages/shared<br/>schemas, types, money, errors, permissions"]
  FEAT --> SHARED
  FEAT -. "public API only" .-> REF["catalog, members, attachments"]
  DASH["dashboard"] -. "widgets from public APIs" .-> FEAT
```

| Rule | Enforcement |
|---|---|
| `components/`, `hooks/`, `lib/` never import from `features/` or `app/` | ESLint zone rule |
| `features/*` never import from `app/` | ESLint zone rule |
| A feature imports another feature **only** through its `index.ts`, and only the reference features `catalog`, `members`, `attachments` (plus `dashboard` composing widgets, and `reports` reading `budgets` types) | ESLint zone rule generated from a feature dependency map |
| No deep imports into a feature (`features/expenses/components/x`) from outside it | ESLint restricted-paths |
| No barrel files except each feature's `index.ts` | Review rule (barrels hurt tree shaking and cause import cycles) |
| `packages/shared` imports nothing from the apps | Package boundary |
| Business arithmetic on money goes through `@gharmanager/shared/money`, never `number` operators | ESLint rule banning arithmetic on identifiers named `amount`-like in feature code is impractical; instead a code-review rule plus unit tests |

Example restricted-paths configuration (generated per feature in practice):

```js
// eslint.config.mjs (excerpt)
'import/no-restricted-paths': ['error', { zones: [
  { target: './src/components', from: ['./src/features', './src/app'] },
  { target: './src/lib',        from: ['./src/features', './src/app', './src/components'] },
  { target: './src/hooks',      from: ['./src/features', './src/app'] },
  { target: './src/features',   from: './src/app' },
  // each feature may import only itself and the allowed reference features:
  { target: './src/features/expenses', from: './src/features',
    except: ['./expenses', './catalog', './members', './attachments'] },
  // ... one zone per feature, generated from config/feature-deps.json
]}]
```

## 5. Routing layer rules

- `page.tsx` files are a few lines: import a feature screen and render it. Example:

  ```tsx
  // src/app/(app)/h/[householdId]/expenses/page.tsx
  import { ExpenseListScreen } from '@/features/expenses';

  export const metadata = { title: 'Expenses' };

  export default function ExpensesPage() {
    return <ExpenseListScreen />;
  }
  ```

- Screens are client components that read the household from `useHouseholdId()` (provided by the household layout from the URL), so route files never pass params around.
- Server components are used where they help: layouts, metadata, static shells. Authenticated data is fetched on the client with TanStack Query (the decision in `02-system-architecture.md` section 3), which keeps caching, invalidation, and offline behaviour in one model.
- Each route segment that fetches gets `loading.tsx` (skeleton) and `error.tsx` (error state with retry) so failure and loading UI is consistent and automatic.
- The "Add expense" sheet on phones can use an **intercepting route** (`@modal/(.)expenses/new`) so it opens over the list and still has a shareable URL. The full page version is the fallback.
- **No Next.js route handlers for business logic.** The NestJS API is the only backend. In development `next.config.ts` rewrites `/api/*` to the API so cookies stay same-origin; in production Caddy does the routing.
- `middleware.ts` only checks that a session cookie exists to avoid flashing protected screens. It is not a security control; the API enforces access.

## 6. Data flow

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant S as Screen component
  participant H as Feature api hook
  participant C as lib/api client
  participant A as NestJS API
  participant Q as TanStack Query cache

  U->>S: Taps Save on add expense form
  S->>S: Validate with shared Zod schema
  S->>H: mutateAsync input and idempotency key
  H->>C: POST /households/:id/expenses
  C->>A: fetch with cookies, X-Requested-With, Idempotency-Key
  alt success
    A-->>C: 201 expense
    C-->>H: parsed JSON
    H->>Q: invalidate expenses, budgets, dashboard, reports roots
    H-->>S: resolved
    S-->>U: Toast, navigate or reset form, rotate key
  else TOKEN_EXPIRED
    A-->>C: 401 TOKEN_EXPIRED
    C->>A: POST /auth/refresh, shared in-flight promise
    C->>A: replay original request once
  else 422 with field errors
    A-->>C: error body
    C-->>H: throws ApiError
    H-->>S: rejected
    S->>S: applyServerErrors maps fields to the form
  else other error
    C-->>S: ApiError mapped to message by code
  end
```

### 6.1 State, by kind

| Kind of state | Tool | Example |
|---|---|---|
| Server data | TanStack Query | Expenses, bills, budgets, dashboard |
| Filters, tab, month, sort | **URL search params** (shareable, back button works) via `use-url-state` | Expense filters, selected report month |
| Form state | React Hook Form | Add expense, bill form, budget form |
| Ephemeral UI | `useState` | Open dialogs, expanded sections |
| Cross-cutting context | React Context, kept tiny | Current user, active household id, theme |
| Persistent device preferences | `localStorage` through a small hook | Last used payment method, recent categories |

There is no Redux or similar global store: nothing in this product needs one once server state lives in the query cache.

## 7. Key building blocks (illustrative code)

These sketches show the intended shape. They are guidance, not finished code.

**API client** (`lib/api/client.ts`): one function, shared refresh, error mapping.

```ts
let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'X-Requested-With': 'gharmanager' },
  })
    .then((r) => r.ok)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { body, query, idempotencyKey, method = 'GET', signal } = opts;
  const res = await fetch(buildUrl(`/api/v1${path}`, query), {
    method,
    signal,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(method !== 'GET' && { 'X-Requested-With': 'gharmanager' }),
      ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;

  const error = await toApiError(res);          // { status, code, details, requestId }
  if (error.code === 'TOKEN_EXPIRED' && !retried && (await refreshSession())) {
    return api<T>(path, opts, true);
  }
  throw error;
}
```

**Query keys and invalidation** (`lib/query`): root keys are plain strings so features stay independent; the cross-feature invalidation map lives in one place and mirrors the table in `14-frontend-design.md` section 3.2.

```ts
// lib/query/keys.ts
export const qk = {
  household: (h: string) => ['h', h] as const,
  expenses:  (h: string) => ['h', h, 'expenses'] as const,
  budgets:   (h: string) => ['h', h, 'budgets'] as const,
  bills:     (h: string) => ['h', h, 'utility-bills'] as const,
  dashboard: (h: string) => ['h', h, 'dashboard'] as const,
  reports:   (h: string) => ['h', h, 'reports'] as const,
  // ...
};

// lib/query/invalidation.ts
export const invalidate = {
  afterExpenseChange: (qc: QueryClient, h: string) =>
    [qk.expenses(h), qk.budgets(h), qk.dashboard(h), qk.reports(h)]
      .forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  afterPaymentChange: (qc: QueryClient, h: string) =>
    [qk.bills(h), qk.expenses(h), qk.budgets(h), qk.dashboard(h), qk.reports(h)]
      .forEach((queryKey) => qc.invalidateQueries({ queryKey })),
};

// features/expenses/keys.ts
export const expenseKeys = {
  list:   (h: string, f: ExpenseFilters) => [...qk.expenses(h), 'list', f] as const,
  detail: (h: string, id: string)        => [...qk.expenses(h), 'detail', id] as const,
};
```

**Feature API module** (`features/expenses/api/create-expense.ts`): the only place that knows the URL.

```ts
export function useCreateExpense(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { input: CreateExpenseInput; idempotencyKey: string }) =>
      api<Expense>(`/households/${householdId}/expenses`, {
        method: 'POST',
        body: v.input,
        idempotencyKey: v.idempotencyKey,
      }),
    onSuccess: () => invalidate.afterExpenseChange(qc, householdId),
  });
}
```

**Form with idempotency and server errors** (`features/expenses/components/add-expense-form.tsx`, excerpt):

```tsx
const form = useForm<CreateExpenseInput>({
  resolver: zodResolver(createExpenseSchema),   // the same schema the API validates with
  defaultValues: { expenseDate: karachiToday(), paidByMemberId: me.memberId },
});
const { key, rotate } = useIdempotencyKey();   // new UUID on mount; rotated after success
const create = useCreateExpense(householdId);

async function onSubmit(input: CreateExpenseInput) {
  try {
    await create.mutateAsync({ input, idempotencyKey: key });
    rotate();
    onSaved();
  } catch (e) {
    if (!applyServerErrors(form, e)) showErrorToast(e);   // maps 422 details onto fields
  }
}
```

**Money input**: stores and emits a **string** (`"1500.50"`), validates digits and at most two decimals, formats grouping for display only, and never converts to a JavaScript number for arithmetic. Totals and comparisons use `@gharmanager/shared/money`.

## 8. Styling and design system (shadcn/ui mandatory)

- **Tailwind CSS** with design tokens as CSS variables in `styles/tokens.css` / `app/globals.css` (colors, radii, spacing, status colors for OK, Warning, Exceeded, Overdue, Paid). Light and dark modes switch variables, not classes sprinkled through components.
- **shadcn/ui** is the only UI primitive layer. Components are copied into `components/ui` and owned by the project (`components.json`: New York style, RSC, CSS variables, aliases `@/components/ui`). Variants use `class-variance-authority` and `cn()`.
- **Add, do not invent.** Missing primitives are added with `pnpm dlx shadcn@latest add <name>` from `apps/web` (for example `button`, `input`, `label`, `select`, `dialog`, `alert-dialog`, `sheet`, `tabs`, `dropdown-menu`, `checkbox`, `switch`, `radio-group`, `textarea`, `badge`, `skeleton`, `progress`, `separator`, `form`, `sonner`). Do not paste third-party UI kits or hand-roll accessible dialogs/selects in feature folders.
- **Composition rule.** Feature screens and `components/forms` / `components/feedback` / `components/layout` **compose** `@/components/ui/*`. They may wrap them for domain behaviour (`MoneyInput`, `ConfirmDialog`) but must not duplicate their markup or bypass them with raw `<button>`, `<input>`, `<select>`, or `<dialog>` for interactive chrome.
- Feature components never restyle primitives with one-off overrides that fight the design tokens; new visual variants are added on the primitive via `cva`.
- Layout primitives use **logical properties** (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) so right-to-left Urdu can follow without rework.
- Status colours are never the only signal: `StatusBadge` always pairs colour with an icon and text (and builds on shadcn `Badge`).
- Screen specs in `14-frontend-design.md` section 3.0 map UX needs (sheets, dialogs, filters, tabs) to the matching shadcn primitive; implement against that map.

## 9. Auth, household context, and bootstrapping

- `AuthGate` in `(app)/layout.tsx` calls `useCurrentUser()` (`GET /users/me`). A `401` after the single refresh attempt clears the cache and redirects to login with a relative `returnTo`. A pending-deletion account is shown only the cancel-deletion screen.
- `HouseholdProvider` in `h/[householdId]/layout.tsx` reads the id from the URL, loads the household (`GET /households/:id`), and exposes `{ householdId, role, can(action) }`. A `404` renders the not-found page (the user is not a member or the household does not exist).
- The household id **always comes from the URL**, so a stale tab or a copied link can never write into another household. The server re-verifies it on every request.
- Query keys start with the household id, so switching households never shows another household's cached data.

## 10. Internationalisation and PWA structure

- `lib/i18n/messages/en.json` holds all strings keyed by purpose (`expense.add.title`, `error.BILL_OVERPAYMENT`). A thin `t()` wrapper hides the library choice (decide in the Phase 0 spike; `next-intl` without locale routing is the likely fit). Error messages are selected by **error code**, never by displaying server text.
- Date and number formatting go through `lib/format`, which is the single place to add lakh and crore grouping or Urdu numerals later.
- PWA: `app/manifest.ts` for the manifest; a service worker registered from `lib/pwa/register-sw.ts` (evaluate **Serwist**, the maintained successor to `next-pwa`, in the Phase 0 spike, with a hand-written worker as fallback); push subscription logic in `lib/pwa/push.ts`; caching rules as in `14-frontend-design.md` section 3.4.
- Heavy optional code is **lazy**: Recharts only in `features/reports` and `features/utility-accounts` analysis; Tesseract only when the user taps Scan bill (Phase 6), served from `public/tesseract` to satisfy the strict CSP.

## 11. Testing structure

| Level | Tool | Location | What it covers |
|---|---|---|---|
| Unit | Vitest | next to the code (`*.test.ts`) | `utils/`, `lib/format`, money and date helpers, error mapping |
| Component | Vitest + Testing Library | next to the component (`*.test.tsx`) | `MoneyInput`, `StatusBadge`, forms with server errors, permission-based UI |
| Integration | Vitest + Testing Library + **MSW** | `features/*/` | Screens against mocked API handlers typed from `@gharmanager/shared` |
| End to end | Playwright | `e2e/tests` | The six journeys in `14-frontend-design.md` section 8, phone and desktop viewports |
| Accessibility | `axe` in component and e2e tests | both | Every screen |
| Performance | Lighthouse CI | CI | Budgets on dashboard and add-expense routes |

`src/testing` provides `renderWithProviders`, typed factories (`makeExpense()`, `makeBill()`), and MSW handlers so tests stay short and consistent.

## 12. Conventions

| Topic | Convention |
|---|---|
| Files | `kebab-case` for all files and folders; screens end in `-screen.tsx`; hooks start with `use-`; API files are `verb-noun.ts` |
| Exports | Named exports everywhere except Next special files (`page`, `layout`, `error`, ...) that require default exports |
| Components | Function components, props typed with `type Props`, no `any`, no inline business logic (move to hooks or utils) |
| UI primitives | Interactive controls come from `@/components/ui` (shadcn) or wrappers in `components/forms` / `feedback` / `layout`; do not style raw HTML controls in features |
| Size | Components over about 200 lines are split; route files over about 30 lines are a smell |
| TypeScript | `strict`, `noUncheckedIndexedAccess`, path aliases `@/*` (to `src/*`) and `@gharmanager/shared` |
| Imports | Absolute through aliases; no `../../..` chains; no deep imports into other features |
| Comments | Explain why, cite rule IDs (`BR-PAY-4`) where logic reflects a business rule |
| Git | Feature folders change together: one pull request, one feature, tests and docs included |

## 13. Screen to route to feature map

| Screen (`14-frontend-design.md`) | Route under `/h/[householdId]` unless noted | Feature |
|---|---|---|
| Login, Registration, Forgot and reset password | `/login`, `/register`, `/forgot-password`, `/reset-password` (public) | `auth` |
| Invitation landing | `/invite/[token]` (public) | `members` |
| Household onboarding | `/onboarding` | `households` |
| Dashboard | `/dashboard` | `dashboard` (widgets from `expenses`, `budgets`, `utility-bills`, `recurring`, later `groceries`, `maintenance`, `calendar`) |
| Expense list, Add expense, Expense details | `/expenses`, `/expenses/new`, `/expenses/[expenseId]` | `expenses` (+ `catalog`, `attachments`) |
| Recurring expenses | `/recurring` | `recurring` |
| Utility accounts, account detail | `/utilities`, `/utilities/accounts/[accountId]` | `utility-accounts` |
| Utility bill history, Add bill, Bill details | `/utilities` (Bills tab), `/utilities/bills/new`, `/utilities/bills/[billId]` | `utility-bills` |
| Budget overview, Category budgets | `/budgets`, `/budgets/[month]/categories` | `budgets` |
| Grocery lists, list details | `/groceries`, `/groceries/[listId]` | `groceries` |
| Maintenance tasks | `/maintenance` | `maintenance` |
| Calendar | `/calendar` | `calendar` (+ `reminders`) |
| Notifications | `/notifications` (not household-scoped) | `notifications` |
| Reports | `/reports` | `reports` |
| Household members | `/members` | `members` |
| Household settings | `/settings` | `households` (+ `catalog`, `data-export`) |
| User profile | `/profile` (not household-scoped) | `profile` (+ `data-export`, `notifications` preferences) |

## 14. Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Type-based folders (`components/`, `hooks/`, `pages/` for everything) | Works for tiny apps; at 20+ screens every change touches five folders and ownership blurs |
| Full **Feature-Sliced Design** (app, pages, widgets, features, entities, shared) | Rigorous but heavy for a small team; the App Router already provides the "pages" layer. The structure here keeps FSD's best ideas (slices, public APIs, one-way imports) with fewer layers |
| Route-colocated `_components` folders only | Good for single-use pieces, poor for logic shared between a list screen, a dashboard widget, and a detail screen |
| Server-component data fetching everywhere | Would split caching and invalidation between server and client; the offline and invalidation needs favour one client-side cache |
| Global store (Redux, Zustand) for server data | Duplicates what TanStack Query already does |

## 15. Recipe: adding a feature

1. Create `features/<name>/` with `api/`, `components/`, `index.ts`, and `keys.ts`.
2. Add the Zod schemas and types for the endpoints to `packages/shared` (or confirm they exist).
3. Write one `api/` file per endpoint: fetcher, query options, and mutation hook with invalidation from `lib/query/invalidation.ts`.
4. Confirm the shadcn primitives needed by the screens exist under `components/ui` (see `14-frontend-design.md` §3.0). Add any missing ones with `pnpm dlx shadcn@latest add …` before writing feature markup.
5. Build the screen component with loading, empty, and error states from `components/feedback`, composing `@/components/ui` (and shared form wrappers) for every control.
6. Export only the screen (and widgets) from `index.ts`.
7. Add the route files under `app/(app)/h/[householdId]/<name>/` rendering the screen.
8. Register allowed cross-feature imports (if any) in `config/feature-deps.json`; lint must pass.
9. Add messages to the catalogue, MSW handlers and factories, component tests, and a Playwright journey.
10. Update the screen map above and the relevant document in `docs/`.

## 16. Phase 0 scaffolding tasks for the frontend

- Create the workspace, `apps/web`, and `packages/shared` with the folders above, empty but present.
- Configure strict TypeScript, ESLint with the boundary zones, Prettier, Tailwind tokens, **shadcn init** (`components.json`, New York, CSS variables), Vitest, Playwright, and MSW.
- Install the baseline shadcn set used across phases: at least `button`, `input`, `label`, `select`, `dialog`, `alert-dialog`, `sheet`, `tabs`, `dropdown-menu`, `checkbox`, `switch`, `badge`, `skeleton`, `progress`, `separator`, `form`, and the chosen toast (`sonner` or `toast`).
- Implement `lib/api/client.ts`, `lib/query`, `ApiError` mapping, `useIdempotencyKey`, `MoneyInput` / `DateField` (wrapping shadcn `Input`), and `AppShell` first, with tests.
- Spikes: Serwist versus hand-written service worker; `next-intl` fit; strict CSP with nonces in Next.js; intercepting route for the Add sheet.
- Prove the full vertical slice from `16-development-roadmap.md` section 11 (register, create household, add expense, see it on a minimal dashboard) before building further features.
