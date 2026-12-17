# 03. User Management and Authentication

Covers registration, login and sessions, password reset, profile, and account settings. Diagrams 8, 9, and 10.

## 1. Design summary

| Topic | Decision |
|---|---|
| Identity | Email + password. Email is unique, case-insensitive (`citext`), trimmed and lowercased on input |
| Password hashing | argon2id (memory 19 MiB, 2 iterations, 1 lane as the OWASP minimum, tuned upward on the production VPS) |
| Password policy | 10-128 characters, no composition rules, rejected if in a bundled list of ~10k common passwords or if it contains the email local-part |
| Access token | Short-lived JWT (15 min) in an `httpOnly; Secure; SameSite=Lax` cookie `gm_at`, `Path=/api` |
| Refresh token | Opaque random 256-bit value in cookie `gm_rt`, `Path=/api/v1/auth`, 30 days sliding, 90 days absolute. Only its **SHA-256 hash** is stored |
| Rotation | Refresh token rotates on every use. Reuse of an old token revokes that session |
| Revocation | One row per session in `user_sessions`, so "log out this device" and "log out everywhere" work |
| CSRF | SameSite=Lax, `Origin` header check, and required `X-Requested-With: gharmanager` header on all non-GET requests |
| Enumeration | Login and reset never reveal whether an email exists. Registration returns 409 for a taken email (see trade-off below) |
| Email verification | **Soft**: account works immediately; verification email sent if SMTP is configured (assumption A11) |

**Registration trade-off.** Returning "email already registered" lets an attacker test whether an email has an account. The alternative (always say "check your email") needs working email, which the MVP cannot guarantee. We accept the 409 and mitigate with rate limits (5 registrations per hour per IP).

### New assumptions introduced here

| # | Assumption |
|---|---|
| A11 | Email verification is optional and non-blocking. An unverified email can use the app and reset its password, but cannot receive email invitations on behalf of others until verified |
| A12 | A user may own at most 5 households and belong to at most 10 |
| A15 | Changing email address is out of the MVP |

## 2. Data model for this module

Full column detail is in `12-database-design.md`. The relevant tables:

| Table | Purpose | Key columns |
|---|---|---|
| `users` | Account | `id`, `email` (citext, unique), `password_hash`, `full_name`, `phone` null, `locale` default `en`, `email_verified_at` null, `status` (ACTIVE, DELETED), `created_at`, `deleted_at` null |
| `user_sessions` | One row per logged-in device | `id`, `user_id` FK, `refresh_hash`, `previous_refresh_hash` null, `rotated_at`, `user_agent`, `ip_hash`, `created_at`, `last_used_at`, `expires_at`, `absolute_expires_at`, `revoked_at` null |
| `auth_tokens` | Single-use tokens for reset and verification | `id`, `user_id` FK, `type` (PASSWORD_RESET, EMAIL_VERIFY), `token_hash` (unique), `expires_at`, `used_at` null, `created_at` |

Reset tokens expire in 1 hour; verification tokens in 48 hours.

---

## 3. Workflow: User registration (Diagram 8)

| Item | Detail |
|---|---|
| **Business objective** | Create an account so the person can create or join a household |
| **Actors** | Visitor, API, optional mail service |
| **Trigger** | Visitor submits the registration form |
| **Preconditions** | Not logged in. Terms accepted |
| **Input data** | `fullName`, `email`, `password`, `acceptTerms` |
| **Validation** | `fullName` 2-100 chars, trimmed. `email` valid format, max 254. `password` per policy above. `acceptTerms` must be true |
| **Authorization** | Public endpoint, rate limited (5/hour/IP) |

**Steps**

1. Client validates with the shared Zod schema.
2. API validates again, normalizes email.
3. Check password against common-password list.
4. Hash password with argon2id.
5. Insert `users` row. The unique index on `email` is the authority for duplicates, so a race between two registrations ends with one 409.
6. Create a session (see login) and set cookies.
7. If SMTP is configured, create an `EMAIL_VERIFY` token and send a verification email (failure is logged, never blocks registration).
8. Return the user. Client routes to household onboarding.

```mermaid
flowchart TD
  A["Visitor submits registration form"] --> B{"Rate limit OK?"}
  B -- No --> B1["429 RATE_LIMITED"]
  B -- Yes --> C{"Payload valid?<br/>name, email, password, terms"}
  C -- No --> C1["422 VALIDATION_ERROR with field details"]
  C -- Yes --> D{"Password common<br/>or contains email?"}
  D -- Yes --> D1["422 WEAK_PASSWORD"]
  D -- No --> E["Hash password: argon2id"]
  E --> F["INSERT users"]
  F --> G{"Unique email<br/>violation?"}
  G -- Yes --> G1["409 EMAIL_TAKEN"]
  G -- No --> H["INSERT user_sessions<br/>store refresh hash"]
  H --> I["Set gm_at and gm_rt cookies"]
  I --> J{"SMTP configured?"}
  J -- Yes --> K["INSERT auth_tokens EMAIL_VERIFY<br/>send verification mail"]
  J -- No --> L["Skip"]
  K --> M["201 Created: user profile"]
  L --> M
  M --> N["Client: household onboarding"]
```

| Item | Detail |
|---|---|
| **API** | `POST /api/v1/auth/register` |
| **DB operations** | One transaction: INSERT `users`, INSERT `user_sessions`. Then (outside it) INSERT `auth_tokens` and enqueue mail. INSERT `audit_logs` (`USER_REGISTERED`) |
| **Success** | `201` `{ user: { id, fullName, email, emailVerified, locale }, households: [] }` + cookies |
| **Failures** | 422 validation / weak password; 409 email taken; 429 rate limit; 500 DB error (transaction rolled back, nothing created) |
| **Side effects** | Session row, optional verification email, audit entry |
| **Edge cases** | Double-click submit: second request hits the unique index and returns 409 (client treats a 409 right after its own success as "already created" by checking `GET /users/me`). Email with plus-addressing is kept as-is. Mixed-case email normalizes to lowercase. Mail failure does not fail registration |
| **Business rules** | No email enumeration beyond the documented trade-off; password never logged; terms acceptance timestamp stored |

---

## 4. Workflow: Login, session refresh, and logout (Diagram 9)

| Item | Detail |
|---|---|
| **Business objective** | Authenticate a user and maintain a revocable session |
| **Actors** | User, API |
| **Trigger** | Login form submit; access token expiry (refresh); logout click |
| **Preconditions** | Account exists and is ACTIVE |
| **Input data** | `email`, `password` (login); cookie `gm_rt` (refresh) |
| **Validation** | Email format; password non-empty, max 128 |
| **Authorization** | Public for login/refresh; authenticated for logout |

**Steps (login)**

1. Rate-limit by IP (10 per 15 min) **and** by normalized email (5 per 15 min).
2. Look up user by email. If none, verify the password against a **dummy hash** so timing is the same.
3. Verify argon2id hash. On mismatch return the same generic error.
4. If the stored hash uses outdated parameters, rehash and update (transparent upgrade).
5. Create `user_sessions` row; set cookies; return user and household list.

**Steps (refresh)**: hash the presented refresh token. If it equals `refresh_hash`, rotate: store the old hash as `previous_refresh_hash`, set the new hash, extend `expires_at` (never beyond `absolute_expires_at`), issue a new access token. If it equals `previous_refresh_hash`: within 10 seconds it is treated as a concurrent tab (issue an access token only, no rotation); after that it is **token reuse**, so revoke the session and return 401.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API
  participant D as PostgreSQL

  C->>A: POST /auth/login email, password
  A->>A: Rate limit by IP and email
  A->>D: SELECT user by email
  alt user not found
    A->>A: Verify against dummy hash
    A-->>C: 401 INVALID_CREDENTIALS
  else user found
    A->>A: argon2id verify
    alt password wrong
      A-->>C: 401 INVALID_CREDENTIALS
    else password correct
      A->>D: INSERT user_sessions refresh_hash
      A-->>C: 200 user + Set-Cookie gm_at, gm_rt
    end
  end

  Note over C,A: Later, access token expires
  C->>A: Any request with expired gm_at
  A-->>C: 401 TOKEN_EXPIRED
  C->>A: POST /auth/refresh with gm_rt
  A->>D: SELECT session by refresh hash
  alt matches current hash
    A->>D: UPDATE session rotate hash, extend expiry
    A-->>C: 200 + new gm_at, gm_rt
  else matches previous hash after grace period
    A->>D: UPDATE session SET revoked_at
    A-->>C: 401 SESSION_REVOKED
  else unknown or expired
    A-->>C: 401 SESSION_INVALID
  end
  C->>A: Retry original request

  Note over C,A: Logout
  C->>A: POST /auth/logout
  A->>D: UPDATE session SET revoked_at
  A-->>C: 204 + cleared cookies
```

| Item | Detail |
|---|---|
| **API** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`, `GET /users/me/sessions`, `DELETE /users/me/sessions/:sessionId` |
| **DB operations** | INSERT/UPDATE `user_sessions`; UPDATE `users` (rehash); audit `LOGIN_SUCCEEDED` / `LOGIN_FAILED` (failures logged with hashed IP, not the password) |
| **Success** | `200` `{ user, households: [{ id, name, role }] }`; logout `204` |
| **Failures** | 401 `INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `SESSION_INVALID`, `SESSION_REVOKED`; 403 `ACCOUNT_DISABLED`; 429 `RATE_LIMITED` (with `Retry-After`) |
| **Side effects** | Session created or rotated; failed attempts counted |
| **Edge cases** | Two tabs refreshing together (grace window above). Clock skew (JWT leeway 30 s). Deleted user with a live token: the `JwtAuthGuard` loads the session row's status on refresh, and the access token carries only `sub` and `sid`; a revoked session stops working within 15 minutes, and sensitive operations (password change, ownership transfer) re-check the session row immediately. User removed from a household mid-session: household access is checked from the database on every request, not from the token |
| **Business rules** | Generic errors only; no lockout that lets an attacker lock a victim out (throttle instead); max 20 active sessions per user, oldest revoked beyond that |

---

## 5. Workflow: Password reset (Diagram 10)

| Item | Detail |
|---|---|
| **Business objective** | Let a user regain access without exposing whether an email exists |
| **Actors** | User, API, mail service |
| **Trigger** | "Forgot password" request, then clicking the emailed link |
| **Preconditions** | SMTP configured (otherwise the feature is hidden and ops docs describe a manual CLI reset) |
| **Input data** | Request: `email`. Confirm: `token`, `newPassword` |
| **Validation** | Email format; token 43-char base64url; password policy |
| **Authorization** | Public, rate limited (3/hour/email, 10/hour/IP) |

**Steps**

1. Request: always return `202`. Internally, if the user exists: invalidate unused reset tokens, create a new one (32 random bytes, store SHA-256 hash, expiry 1 hour), send email with `https://<host>/reset-password?token=...`.
2. Confirm: hash the token, find an unused unexpired row, validate the password, then in one transaction update `password_hash`, set `used_at`, **revoke all sessions**, audit.
3. Send a "your password was changed" email. The user must log in again.

```mermaid
flowchart TD
  A["User submits email"] --> B{"Rate limit OK?"}
  B -- No --> B1["429 RATE_LIMITED"]
  B -- Yes --> C["Always respond 202<br/>generic message"]
  C --> D{"User exists and<br/>ACTIVE?"}
  D -- No --> D1["Do nothing"]
  D -- Yes --> E["Invalidate older reset tokens"]
  E --> F["INSERT auth_tokens<br/>PASSWORD_RESET, hash, 1h expiry"]
  F --> G["Send email with link"]
  G --> H{"Mail sent?"}
  H -- No --> H1["Log error, user can retry"]
  H -- Yes --> I["User opens link"]
  I --> J["POST /auth/password-reset/confirm<br/>token + new password"]
  J --> K{"Token valid, unused,<br/>not expired?"}
  K -- No --> K1["400 TOKEN_INVALID_OR_EXPIRED"]
  K -- Yes --> L{"Password meets policy?"}
  L -- No --> L1["422 WEAK_PASSWORD<br/>token stays valid"]
  L -- Yes --> M["Transaction: update password_hash,<br/>mark token used, revoke ALL sessions"]
  M --> N["Send password-changed email"]
  N --> O["200: redirect to login"]
```

| Item | Detail |
|---|---|
| **API** | `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm` |
| **DB operations** | INSERT/UPDATE `auth_tokens`; UPDATE `users.password_hash`; UPDATE `user_sessions` SET `revoked_at`; INSERT `audit_logs` |
| **Success** | Request `202`; confirm `200` |
| **Failures** | 400 invalid/expired/used token; 422 weak password; 429; mail failure (invisible to the requester by design) |
| **Side effects** | All devices logged out; notification email |
| **Edge cases** | Token used twice (second attempt fails: `used_at` set inside the same transaction, guarded by `WHERE used_at IS NULL`). Two requests in a row (older token invalidated). Link opened after the user remembered the password (token simply expires). Email client prefetching the link (the link only opens a form; the token is consumed by the POST, not the GET). Unverified emails can still reset |
| **Business rules** | Token single-use, 1 hour, stored only as a hash; never log the token or full URL |

---

## 6. Profile and account settings

| Capability | Endpoint | Rules |
|---|---|---|
| View profile | `GET /users/me` | Returns user, email verification state, households with roles |
| Update profile | `PATCH /users/me` | `fullName`, `phone` (Pakistani format `+92XXXXXXXXXX` or `03XXXXXXXXX`, normalized to E.164), `locale` (`en` only in MVP) |
| Change password | `POST /users/me/password` | Requires `currentPassword`; revokes all **other** sessions; sends notification email |
| List / revoke sessions | `GET/DELETE /users/me/sessions...` | A user can only see and revoke their own sessions |
| Resend verification | `POST /auth/verify-email/request` | Rate limited 3/hour |
| Verify email | `POST /auth/verify-email/confirm` | Sets `email_verified_at` |
| Notification preferences | `GET / PATCH /users/me/notification-preferences/:householdId` | Defined in `10-reminders-notifications.md` |
| Delete account | `DELETE /users/me` | Defined in `15-security-reliability.md` (workflow 55). Blocked while the user owns a household that still has other members; they must transfer ownership or delete the household first |

## 7. Authentication and authorization failure matrix

| Situation | HTTP | Code | Client behavior |
|---|---|---|---|
| No or malformed cookie | 401 | `UNAUTHENTICATED` | Redirect to login |
| Access token expired | 401 | `TOKEN_EXPIRED` | Silent refresh, retry once |
| Refresh invalid or reused | 401 | `SESSION_INVALID` / `SESSION_REVOKED` | Clear state, redirect to login with message |
| Authenticated but not a household member | 404 | `NOT_FOUND` | Show not-found (does not reveal existence) |
| Member lacks role | 403 | `FORBIDDEN` | Show permission message |
| Re-authentication required (sensitive action) | 403 | `REAUTH_REQUIRED` | Prompt for password |
| Rate limited | 429 | `RATE_LIMITED` | Show wait time from `Retry-After` |

## 8. Security requirements specific to this module

- Never store or log plaintext passwords, reset tokens, or refresh tokens.
- Constant-time comparison for token hashes (`crypto.timingSafeEqual`).
- Cookies: `Secure`, `HttpOnly`, `SameSite=Lax`; `__Host-` prefix is not used because the refresh cookie needs a narrower `Path`.
- Security headers via the proxy: HSTS, `X-Content-Type-Options`, `Referrer-Policy: same-origin`, a strict CSP.
- Dependency: use the `argon2` package (native binding); pin the version and keep it in the CI audit.
- Account-level audit events: registration, login success/failure, password change, reset, session revocation.

## 9. Tests required

- Registration: duplicate email race, weak password, normalization.
- Login: wrong password and unknown email return identical response bodies; timing within tolerance.
- Refresh: rotation, reuse detection, grace window, absolute expiry.
- Reset: single use, expiry, all sessions revoked, no enumeration.
- Rate limits for each public endpoint.
