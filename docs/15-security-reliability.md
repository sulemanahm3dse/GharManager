# 15. Security and Reliability

Covers the threat model, security controls, file handling, backup and recovery, data lifecycle, and the five system workflows: file upload and storage (53), data export (54), account deletion (55), household deletion (56), and API error handling (57).

Authentication details are in `03-user-management.md`, tenant isolation in `04-household-management.md`, financial correctness in `17-business-rules.md`, and the schema in `12-database-design.md`.

## 1. Threat model summary

**Assets:** household financial records, receipts and bills (which contain names, addresses, and account numbers), credentials and sessions, membership and role data.

**Actors:** a curious or malicious household member, a member of another household, an anonymous internet attacker, a phished or compromised account, an operator mistake, hardware or provider failure.

| Threat | Main controls |
|---|---|
| Reading or changing another household's data | `HouseholdGuard` on every scoped route, `householdId` in every query, composite foreign keys, a generated cross-household test suite, optional Postgres RLS later (D8) |
| MEMBER exceeding their role | `RolesGuard` plus resource-level rules (D5) and a parameterized role-matrix test |
| Credential stuffing and brute force | argon2id, per-IP and per-email throttling, generic errors, no lockout of victims |
| Session theft | `httpOnly`, `Secure`, `SameSite=Lax` cookies, short access token, rotating refresh token with reuse detection, revocable sessions |
| CSRF | SameSite cookies, `Origin` check, custom header requirement |
| XSS | React escaping, no raw HTML rendering, strict nonce-based CSP, user text stored as text only |
| SQL injection | Prisma parameterization; raw SQL only through tagged templates; lint rule forbids string-built queries |
| Malicious uploads | Size and type allowlists by magic bytes, image re-encoding, no SVG, private storage, sandboxed serving |
| Double charging or double counting | Idempotency keys, row locks, unique constraints (`17-business-rules.md`) |
| Data loss | Encrypted nightly backups off-site, monthly restore drill, integrity checks |
| Leaked secrets | Environment-only secrets, validated at startup, never logged, none in the repository or images |
| Abuse of exports and heavy endpoints | Rate limits, row caps, one active export per user |

## 2. Authentication and session security

Summarized from `03-user-management.md`: argon2id hashing with transparent rehash; password policy of 10 to 128 characters checked against a common-password list; 15-minute access token and rotating 30-day refresh token (90-day absolute) stored only as SHA-256 hashes; reuse of an old refresh token revokes that session; password change and reset revoke other sessions; sensitive actions (ownership transfer, exports, account and household deletion) require **password re-entry** (`REAUTH_REQUIRED`).

## 3. Authorization and tenant isolation

1. **Guard chain**: `JwtAuthGuard`, then `HouseholdGuard` (active membership, household not deleted, otherwise 404), then `RolesGuard`.
2. **Context, not input**: services receive `householdId` and the member id from the request context. A `householdId` in a request body is ignored and rejected by validation (`whitelist` and `forbidNonWhitelisted`).
3. **Every query is scoped**: `WHERE id = $1 AND household_id = $2`. All database access goes through per-module repositories whose methods take the household scope as a required parameter, so an unscoped query cannot be written by accident. Lint rules forbid Prisma queries in services and controllers, and flag Prisma calls on household-scoped models without `householdId` in `where` inside repositories.
4. **Database backstop**: composite foreign keys make cross-household references impossible even if application code slips (`12-database-design.md` section 5).
5. **Tenant isolation test suite**: generated from the route table. For every household-scoped route, create households A and B, authenticate as a member of A, and call the route with B's resource IDs and with B's household ID. Expected: 404 (or 422 `INVALID_REFERENCE` for foreign IDs in bodies). This suite is a required CI gate.
6. **Optional RLS (D8)**: if needed later, enable Row Level Security with a per-request `SET LOCAL app.household_id`, and policies `USING (household_id = current_setting('app.household_id')::uuid)`. It adds a second isolation layer with a small performance cost and a requirement that every request runs inside a transaction. Not required for the MVP.
7. **Database roles**: the application connects as a least-privilege role (no superuser, no DDL, no `UPDATE` or `DELETE` on `audit_logs`). Migrations use a separate role. The purge job uses a dedicated role with `DELETE` rights on household data and on `audit_logs` for purged households.

## 4. Input validation, injection, and web hardening

| Area | Control |
|---|---|
| Validation | Zod schemas shared between frontend and backend. Global `ValidationPipe` with whitelisting. Strings are trimmed and length-bounded, money is a decimal string with at most two decimals, dates are `YYYY-MM-DD`, IDs are UUIDs |
| Body limits | JSON 100 KB, multipart per file 10 MB, request timeout 30 s (uploads 120 s) |
| SQL injection | Prisma query API. `$queryRaw` only with tagged templates (parameterized). Code review checklist item and ESLint rule against `$queryRawUnsafe` |
| XSS | No `dangerouslySetInnerHTML`. User-provided text (descriptions, notes, names) is rendered as text. Notification and email templates escape values |
| CSP | Nonce-based `Content-Security-Policy`: `default-src 'self'`; `script-src 'self' 'nonce-...' 'wasm-unsafe-eval'` (for self-hosted Tesseract WebAssembly); `worker-src 'self' blob:`; `img-src 'self' blob: data:`; `connect-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `frame-ancestors 'none'`. OCR scripts, worker, WebAssembly core, and language data are served from our own origin so no third-party hosts are needed |
| Other headers | `Strict-Transport-Security` (1 year), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` (camera allowed for bill scanning only), `Cross-Origin-Opener-Policy: same-origin` |
| CORS | None. The web app and API share an origin behind the proxy. Cross-origin requests are rejected |
| Open redirects | Post-login `returnTo` accepts only relative paths beginning with a single `/` |
| Enumeration | Generic login and reset responses; 404 (not 403) for resources in other households |
| Mass assignment | DTOs list allowed fields explicitly. No model is spread directly from request bodies |
| Dependencies | Lockfile committed, `npm audit` and Dependabot in CI, pinned base images, a monthly update routine, and review of install scripts for new dependencies |

## 5. Rate limiting

Implemented with `@nestjs/throttler`. The MVP runs one API instance, so in-memory counters are sufficient. Counters reset on restart, which is acceptable at this scale. If a second instance is added, switch to a Postgres-backed store or apply limits at the proxy. The client IP comes from the proxy's forwarded header and the app trusts exactly one proxy hop.

| Endpoint class | Limit | Key |
|---|---|---|
| Authenticated API, general | 300 per minute | user |
| `POST /auth/login` | 10 per 15 min and 5 per 15 min | IP, and normalized email |
| `POST /auth/register` | 5 per hour | IP |
| Password reset request, confirm | 3 per hour per email, 10 per hour | email, IP |
| Email verification request | 3 per hour | user |
| Invitation preview, accept | 30 per minute, 10 per minute | IP, user |
| Create expense, bill, payment, occurrence confirm | 60 per minute | user |
| Attachment upload | 20 per 10 minutes | user |
| CSV and PDF export, data export request | 6 per hour, 3 per day | user |
| `GET /notifications/unread-count` | 30 per minute | user |

Exceeded limits return `429 RATE_LIMITED` with `Retry-After`. Failed-login counts are throttled, never turned into permanent lockouts, so an attacker cannot lock a victim out.

## 6. Duplicate requests and transactions

Idempotency keys, row locks, unique constraints, and transaction boundaries are defined in `17-business-rules.md` (BR-IDEM, BR-CON), `12-database-design.md` section 9, and the workflows in documents 05-09. Security-relevant summary:

- Every money-creating endpoint requires an `Idempotency-Key`.
- Every read-then-write on a balance takes a row lock.
- Every multi-row financial change is one transaction and writes its audit entry in the same transaction.
- Deadlocks and serialization failures are retried once, then reported as `409 CONFLICT_RETRY`.

## 7. Secrets, configuration, and infrastructure

- **Configuration** is read from environment variables and validated with Zod at startup. The app refuses to boot with missing or malformed required values (database URL, JWT secret of at least 32 random bytes, cookie settings, storage path, optional SMTP and VAPID keys).
- **Secrets** live in the server's environment or Docker secrets, never in git, images, logs, or client bundles. Rotating the JWT secret invalidates access tokens only; refresh tokens are unaffected because they are opaque.
- **Containers**: non-root user, read-only root filesystem where possible, no published ports except the proxy, resource limits, health checks.
- **TLS**: automatic certificates through the Caddy proxy, HTTP redirected to HTTPS, HSTS enabled after the first successful deployment.
- **Host**: SSH keys only, firewall allowing 80 and 443 (plus SSH from a restricted source), automatic security updates, disk encryption if the provider offers it.
- **Uploads volume** is mounted only into the API container, with no web server serving it.

## 8. Logging, monitoring, and audit

| Topic | Practice |
|---|---|
| Logs | Structured JSON: timestamp, level, request ID, user ID, household ID, route, status, duration. 4xx at `info` or `warn` without stack traces; 5xx at `error` with stack |
| Never log | Passwords, tokens, cookies, authorization headers, full request bodies, OCR text, file contents, push subscription keys, raw IP addresses (hash with a salt) |
| Request IDs | Generated at the proxy or API, returned in `X-Request-Id` and in every error body |
| Audit | Append-only `audit_logs` written in the business transaction (`12-database-design.md` section 8). Visible per entity to ADMIN and OWNER |
| Health | `GET /health/live` (process up) and `GET /health/ready` (database reachable, migrations current, storage writable). No sensitive details |
| Monitoring | A free external uptime check on `/health/ready`; job duration and failure counters in logs (and optionally a `prom-client` endpoint on the internal network); alert on repeated job failures, integrity-check findings, backup failures, and sustained 5xx |
| Retention | Application logs 30 days on the host |

## 9. Backup and recovery

| Item | Policy |
|---|---|
| Database | Nightly `pg_dump -Fc` at 01:30 Karachi. Retain 14 daily and 8 weekly |
| Files | Nightly encrypted sync of the uploads volume (for example with `restic`, which deduplicates and encrypts) |
| Encryption | Backups encrypted client-side (`age` or restic's own encryption). The decryption key is stored **offline and separately** from the server |
| Off-site | A copy leaves the server every night (any S3-compatible bucket, another host, or both) |
| Recovery point objective | Up to 24 hours of data loss in the worst case with nightly dumps (decision D12 below). Continuous WAL archiving for point-in-time recovery is an optional upgrade |
| Recovery time objective | Target 4 hours to a working system on a fresh server |
| Verification | Monthly **restore drill** into a scratch environment, then the integrity checks (`12-database-design.md` section 11) and a smoke test. A failed drill is treated as an incident |
| Alerts | Backup job exit status, size anomalies (a backup 50% smaller than the previous one), and age of the newest off-site copy |

**Restore runbook**

1. Provision a host with Docker and the compose files from the repository.
2. Fetch the newest verified backup and decrypt it.
3. `pg_restore` into a new database and restore the uploads volume.
4. Run `prisma migrate deploy` (applies any migrations newer than the backup).
5. Run the integrity checks; investigate any finding before opening access.
6. Smoke test: login, dashboard, open a bill and its attachment, record a test payment on a scratch household.
7. Point DNS at the host and monitor.

| Failure scenario | Response |
|---|---|
| Application crash or restart | Container restarts; in-flight requests fail and clients retry with idempotency keys; scheduled jobs resume safely (advisory locks, idempotent design) |
| Database corruption or loss | Restore the latest backup, accept up to 24 hours of data loss, tell affected users |
| Bad deployment | Roll back the image; migrations follow expand-and-contract so the previous version still runs |
| Accidental data deletion by a user | Void instead of delete (reversible by re-entry); household deletion has a 30-day restore window |
| Lost uploads volume | Restore from the file backup; database rows with missing files are detected by the integrity job and reported |
| Compromised credentials | Revoke sessions (`logout-all`), force password reset, review audit log |

## 10. Privacy and data lifecycle

| Data | Why | Retention |
|---|---|---|
| Email, name, optional phone | Account and invitations | Until account deletion (anonymized) |
| Password hash | Authentication | Until account deletion |
| Session metadata (hashed IP, user agent) | Session list, security | Until the session expires or is revoked, plus cleanup |
| Household financial records | The product | Until the household is purged |
| Attachments (bills, receipts) | Reference | Until deleted or the household is purged |
| Audit logs | Accountability | Until the household is purged |
| Notifications | Inbox | 90 days |
| Export files | Portability | 7 days |

Principles: collect only what the product needs; no analytics or advertising trackers; no data sold or shared; data export and deletion available to users (workflows 54 to 56); pseudonymous identifiers (UUIDs) in audit logs after anonymization. Pakistan's data-protection legislation has been proposed and debated for some time; **confirm the current legal position, and whether registration or specific consent wording is required, with legal counsel before launch**. The design follows common privacy principles (minimization, access, deletion, security) so adapting should be limited to wording and retention periods.

## 11. Decisions and assumptions introduced here

| # | Item |
|---|---|
| A46 | Household data export is available to OWNER and ADMIN; members use CSV exports. Both export types require password re-entry |
| A47 | Account deletion has a 7-day cooling-off period during which the account is locked and the user can cancel by logging in |
| A48 | Rate limits as in section 5, in-memory for the single-instance MVP |
| A49 | HEIC and SVG uploads are not accepted (iOS usually converts photos to JPEG when picked through the photo picker) |
| D11 | Optional Postgres RLS is deferred (restating D8). Decide again if a second developer or a multi-instance deployment arrives |
| D12 | **Needs your decision:** accept a 24-hour recovery point (nightly dumps), or add WAL archiving for minute-level recovery at the cost of more operational complexity |

---

## 12. Workflow: File upload and storage (Diagram 53)

This is the generic mechanism used by expense receipts, bill images, and later maintenance attachments. Entity-specific rules are in documents 05 and 06.

| Item | Detail |
|---|---|
| **Business objective** | Store bills and receipts safely, privately, and cheaply |
| **Actors** | Member, API, storage service |
| **Trigger** | Upload from an entity screen |
| **Preconditions** | Target entity exists in the household; uploader has the right to attach (creator, ADMIN, OWNER) |
| **Input data** | Multipart file |
| **Validation** | See table below |
| **Authorization** | Guard chain, then entity-level rule |

| Check | Rule | Error |
|---|---|---|
| Size | At most 10 MB, enforced **while streaming** (aborts early) and by `Content-Length` pre-check | 413 `FILE_TOO_LARGE` |
| Count | At most 5 active attachments per entity | 409 `ATTACHMENT_LIMIT` |
| Quota | Household total at most 200 MB (A26) | 413 `QUOTA_EXCEEDED` |
| Type | Allowlist by **magic bytes** (JPEG, PNG, WebP, PDF). Client-declared type and extension are ignored. SVG, HEIC, HTML, archives, and executables are rejected (A49) | 415 `UNSUPPORTED_MEDIA_TYPE` |
| Images | Decoder pixel limit of 40 megapixels (decompression bombs), auto-rotate, strip all metadata, downscale to 2,560 px long edge, re-encode | 422 `IMAGE_INVALID` |
| PDF | Header `%PDF-` check and size limit only; the server never renders or executes PDFs | 422 `PDF_INVALID` |
| Name | Original filename sanitized (path characters and control characters removed, 100 characters) and used for display only. The storage key is random | n/a |
| Duplicates | Same SHA-256 already on the entity | 409 `DUPLICATE_ATTACHMENT` |

**Storage layout.** `uploads/households/{householdId}/{yyyy}/{mm}/{uuidv7}`, with no extension and no user-controlled parts. Files are written to a temporary file on the same volume and moved with an atomic rename only after validation. The `StorageService` interface (`put`, `get`, `delete`, `exists`) lets production switch to S3-compatible storage without touching callers.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API guards
  participant U as AttachmentsService
  participant S as StorageService
  participant D as PostgreSQL

  C->>A: POST /.../attachments multipart
  A->>A: Authenticate, verify membership, rate limit
  A->>U: upload household, entity, user, stream
  U->>D: Load entity in household, count attachments, sum quota
  alt entity missing or not permitted or limits exceeded
    U-->>C: 404 or 403 or 409 or 413
  else allowed
    U->>S: stream to temp file, abort above 10 MB
    U->>U: Sniff magic bytes, allowlist
    alt unsupported type
      U->>S: delete temp
      U-->>C: 415
    else supported
      U->>U: Images: rotate, strip metadata, downscale, re-encode
      U->>U: SHA-256, duplicate check
      U->>S: atomic rename to final random key
      U->>D: BEGIN INSERT attachments, INSERT audit_logs, COMMIT
      alt DB failure
        U->>S: delete final file
        U-->>C: 500
      else committed
        U-->>C: 201 metadata
      end
    end
  end

  Note over C,D: Download
  C->>A: GET /.../attachments/:id
  A->>U: stream attachment
  U->>D: SELECT with household check, not deleted
  U->>S: open stream
  U-->>C: 200 bytes, stored Content-Type, nosniff, private cache, CSP sandbox
```

| Item | Detail |
|---|---|
| **API** | Entity-nested `POST`, `GET`, `DELETE .../attachments[/:attachmentId]` |
| **DB operations** | SELECT entity and counts; INSERT `attachments`, `audit_logs`; delete sets `deleted_at` |
| **Success** | `201` `{ id, mimeType, sizeBytes, originalFilename, createdAt }` |
| **Failures** | 403/404; 409; 413; 415; 422; 429; 500 with cleanup |
| **Side effects** | Storage use grows; purge job later removes files |
| **Edge cases** | Interrupted upload (temp file removed by a cleaner after 1 hour). File stored but DB insert fails (compensating delete, plus the nightly orphan cleaner removing files with no row older than 24 hours). Two simultaneous uploads exceeding the count (checked inside the insert transaction with a lock on the entity row). Downloading a deleted attachment (404). Serving: images inline, PDFs with `Content-Disposition: attachment` unless viewed in the app's sandboxed viewer; every file response carries `Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store` |
| **Business rules** | No public URLs. Access is re-checked on every download. Optional virus scanning (ClamAV) can be added as a step before storage without changing the API |

---

## 13. Workflow: Data export (Diagram 54)

Two export kinds: **household export** (portable copy of a household's data) and **account export** (a user's own personal data). Report CSVs (`11-reports-analytics.md`) are a separate, synchronous feature.

| Item | Detail |
|---|---|
| **Business objective** | Let people take their data with them, and meet export expectations without heavy server load |
| **Actors** | OWNER or ADMIN (household export), any user (account export), export job |
| **Trigger** | "Export household data" or "Export my data" |
| **Preconditions** | No export of the same scope pending or processing; fewer than 3 requests today |
| **Input data** | `password` (re-authentication) |
| **Validation** | Password correct; scope allowed; rate limit |
| **Authorization** | Household: OWNER, ADMIN (A46). Account: the user themselves |

**Contents.** *Household export*: ZIP containing one CSV and one JSON file per entity (expenses, categories, payment methods, recurring rules and occurrences, utility accounts, bills, payments, meter readings, budgets, plus Phase 4 lists and tasks), an `attachments/` folder with original files and a manifest, member **display names and roles only (no other members' emails)**, and a `README` describing the files and columns. *Account export*: profile, memberships, notification preferences, session list (no hashes), and audit entries about the account.

**Steps**

1. Verify password and limits; INSERT `data_exports` (`PENDING`); return `202` with the export id.
2. A background job claims it (`FOR UPDATE SKIP LOCKED`, `PROCESSING`, `locked_at`).
3. Stream query results into a ZIP written to private storage (`archiver`), reading in batches so memory stays flat; add attachments from storage.
4. Mark `READY` with size and `expires_at` (7 days); create an in-app notification (and an email if configured) containing a link to the authenticated download.
5. Download is an authenticated, re-authorized `GET`. Expired files are deleted by the cleanup job and marked `EXPIRED`.

```mermaid
flowchart TD
  A["POST /households/:id/exports or /users/me/exports<br/>with password"] --> B{"Allowed? OWNER or ADMIN, or own account"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"Password correct?"}
  C -- No --> C1["403 REAUTH_REQUIRED"]
  C -- Yes --> D{"Active export exists<br/>or daily limit reached?"}
  D -- Yes --> D1["409 EXPORT_IN_PROGRESS or 429 RATE_LIMITED"]
  D -- No --> E["INSERT data_exports PENDING, audit DATA_EXPORT_REQUESTED"]
  E --> F["202 Accepted with export id"]
  F -.-> G["Export job claims row, PROCESSING"]
  G --> H["Stream entity rows in batches into ZIP<br/>add attachments and manifest"]
  H --> I{"Completed?"}
  I -- No --> I1["FAILED with sanitized error,<br/>delete partial file, notify requester"]
  I -- Yes --> J["Store file privately, READY, expires in 7 days"]
  J --> K["Notify requester: in-app, and email if configured"]
  K --> L["Authenticated download, access re-checked"]
  L --> M["Cleanup job at expiry: delete file, EXPIRED"]
```

| Item | Detail |
|---|---|
| **API** | `POST /households/:householdId/exports`, `GET /households/:householdId/exports[/:exportId]`, `GET .../:exportId/download`; `POST /users/me/exports`, `GET /users/me/exports/:exportId[/download]` |
| **DB operations** | INSERT and UPDATE `data_exports`; read-only queries; INSERT `audit_logs`, `notifications` |
| **Success** | `202` `{ id, status: "PENDING" }`; later `READY` with `expiresAt` and `sizeBytes` |
| **Failures** | 403; 409; 429; export `FAILED` (retryable by requesting again) |
| **Side effects** | Temporary storage use; audit entries for request and each download |
| **Edge cases** | Server restart mid-export (stale `PROCESSING` reclaimed after 15 minutes and restarted from scratch). Requester removed from the household before download (download re-checks role, so 404). Very large attachments (the ZIP streams, and exports over 2 GB are refused with advice to export without attachments, a query option `includeAttachments=false`). Household deleted while exporting (job aborts). Export contains only data the requester could already read |
| **Business rules** | A46; no password hashes, tokens, or other users' emails in any export |

---

## 14. Workflow: Account deletion (Diagram 55)

| Item | Detail |
|---|---|
| **Business objective** | Let a person remove their account and personal data without corrupting households that others depend on |
| **Actors** | User, cleanup job |
| **Trigger** | "Delete my account" |
| **Preconditions** | User does not own a household that still has other active members |
| **Input data** | `password`, typed confirmation phrase, `deleteSoleHouseholds` (boolean) |
| **Validation** | Password correct. Phrase equals `DELETE`. If the user solely owns households (no other active members), `deleteSoleHouseholds` must be true |
| **Authorization** | The user, with re-authentication |

**Request phase**

1. Reject with `409 OWNS_SHARED_HOUSEHOLD` (listing the households) if the user owns a household with other active members. They must transfer ownership first (`04-household-management.md`, workflow 15).
2. In one transaction: set `status = PENDING_DELETION`, `deletion_scheduled_at = now + 7 days` (A47); revoke all sessions; revoke the user's pending invitations; audit.
3. Email or in-app confirmation (when email works): "Your account will be deleted on <date>. Log in to cancel."

**Cooling-off.** Logging in is still possible but yields a restricted session: only `GET /users/me`, `POST /users/me/cancel-deletion`, and logout work; everything else returns `403 ACCOUNT_PENDING_DELETION`. Cancelling sets the account back to `ACTIVE`.

**Execution phase** (cleanup job, daily): for each account past `deletion_scheduled_at`, re-check the shared-household condition (if invitations accepted during cooling-off made an owned household shared, abort back to `ACTIVE` and notify at next login). Then in one transaction per user:

- For solely owned households, apply household deletion (soft delete with 30-day restore window, but with no owner left to restore it, so it is purged at `purge_after`).
- Set memberships in other households to `LEFT` and `display_name` to "Former member".
- Anonymize the user row: email becomes `deleted+<userId>@deleted.invalid`, name "Deleted user", phone null, password hash replaced by an unusable random value, `status = DELETED`, `deleted_at` set.
- Hard-delete sessions, auth tokens, push subscriptions, notification preferences, notifications, and the user's account exports (files too).
- Keep: records the user created in households that continue (attributed to "Former member"), and audit entries (which now reference an anonymized UUID only).
- Audit `ACCOUNT_DELETED` (no personal data in the entry).

```mermaid
flowchart TD
  A["DELETE /users/me with password and confirmation"] --> B{"Password correct?"}
  B -- No --> B1["403 REAUTH_REQUIRED"]
  B -- Yes --> C{"Owns a household with<br/>other active members?"}
  C -- Yes --> C1["409 OWNS_SHARED_HOUSEHOLD<br/>list households: transfer ownership first"]
  C -- No --> D{"Owns households with no other members<br/>and deleteSoleHouseholds is false?"}
  D -- Yes --> D1["422 CONFIRM_HOUSEHOLD_DELETION"]
  D -- No --> E["BEGIN: status PENDING_DELETION,<br/>deletion_scheduled_at plus 7 days,<br/>revoke sessions and pending invitations, audit"]
  E --> F["COMMIT, 202 with scheduled date"]
  F --> G{"User logs in during cooling-off?"}
  G -- "Cancels" --> G1["status ACTIVE: normal access"]
  G -- "No action" --> H["Daily cleanup job after scheduled date"]
  H --> I{"Shared-household condition<br/>still false?"}
  I -- No --> I1["Abort: status ACTIVE, notify at next login"]
  I -- Yes --> J["BEGIN per user"]
  J --> K["Solely owned households: soft delete with purge schedule"]
  K --> L["Other memberships: LEFT, display_name Former member"]
  L --> M["Anonymize user row, status DELETED"]
  M --> N["Delete sessions, tokens, subscriptions,<br/>preferences, notifications, own exports"]
  N --> O["INSERT audit ACCOUNT_DELETED, COMMIT"]
```

| Item | Detail |
|---|---|
| **API** | `DELETE /users/me`, `POST /users/me/cancel-deletion` |
| **DB operations** | UPDATE `users`, `household_members`, `households`, `invitations`; DELETE session, token, subscription, preference, notification rows; INSERT `audit_logs` |
| **Success** | Request: `202` `{ scheduledFor }`. Execution leaves no recoverable personal data in the user row |
| **Failures** | 403; 409; 422; execution failure is retried the next night (idempotent) |
| **Side effects** | Households may be scheduled for deletion; other households show "Former member" |
| **Edge cases** | User tries to register again with the same email afterwards (allowed, because the old email was tombstoned). Pending invitations the user sent are revoked. Another member still needs the departing admin's data (it remains, anonymized). Reminders assigned to the user are cancelled. Data already included in someone else's export is out of our control |
| **Business rules** | A47, `04-household-management.md` ownership rules |

---

## 15. Workflow: Household deletion (Diagram 56)

| Item | Detail |
|---|---|
| **Business objective** | Allow an owner to erase a household completely, with protection against mistakes and a clean, resumable purge |
| **Actors** | OWNER, purge job |
| **Trigger** | "Delete household" |
| **Preconditions** | Actor is the OWNER |
| **Input data** | `confirmName` (typed household name), `password` |
| **Validation** | Name matches exactly; password correct |
| **Authorization** | OWNER only, with re-authentication |

**Phase 1: schedule.** In one transaction: set `deleted_at = now`, `purge_after = now + 30 days`; cancel pending reminder occurrences; revoke pending invitations; audit; notify all members in-app (and by email when configured): "This household was scheduled for deletion by the owner." From this moment the guard returns 404 for every household route for everyone, so no further data changes can occur.

**Restore.** `POST /households/:id/restore`, OWNER only, until `purge_after`, using a guard variant that allows deleted households. It clears `deleted_at` and `purge_after`, and the sync job restores reminders. Only the owner sees the household in `GET /households` while pending deletion (status `PENDING_DELETION`, `restorableUntil`).

**Phase 2: purge** (daily job, after `purge_after`). Delete in dependency order, in batches of at most 5,000 rows per statement so locks stay short. The job is resumable: it repeats until the household row is gone, and every step is a no-op when already done.

1. Storage files for the household's attachments and exports, then the rows.
2. `notification_deliveries`, `notifications` tied to the household, `reminder_occurrences`, `reminders`.
3. `utility_payments`, `meter_readings`, `utility_bills`, `utility_accounts`, household-owned `utility_providers`.
4. `maintenance_completions`, `maintenance_tasks`, `shopping_list_items`, `shopping_lists`.
5. `recurring_occurrences`, `recurring_expenses`, then `expenses`.
6. `budget_categories`, `budgets`, then `expense_categories`, `payment_methods`.
7. `invitations`, `data_exports`, `idempotency_keys`, `household_members`, `audit_logs` for the household.
8. The `households` row, and finally one minimal audit tombstone `HOUSEHOLD_PURGED` with `household_id = NULL` containing only the id and timestamp (no name or data).

Owners reference expenses (payments, lists, completions, occurrences), so owners are removed before `expenses`; this ordering matches the foreign keys, which are all `RESTRICT`.

```mermaid
flowchart TD
  A["DELETE /households/:id with name and password"] --> B{"Actor OWNER?"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"Name matches and password correct?"}
  C -- No --> C1["422 CONFIRMATION_MISMATCH or 403 REAUTH_REQUIRED"]
  C -- Yes --> D["BEGIN: deleted_at now, purge_after plus 30 days,<br/>cancel occurrences, revoke invitations,<br/>audit, notify members"]
  D --> E["COMMIT, 202 with restorableUntil"]
  E --> F["Guard: household is 404 for everyone,<br/>owner sees PENDING_DELETION"]
  F --> G{"Owner restores before purge_after?"}
  G -- Yes --> G1["POST restore: clear deleted_at and purge_after,<br/>sync recreates reminders"]
  G -- No --> H["Purge job after purge_after"]
  H --> I["Delete files, then rows in dependency order,<br/>batches of 5000, resumable"]
  I --> J{"All tables empty for household?"}
  J -- No --> I
  J -- Yes --> K["Delete households row, write HOUSEHOLD_PURGED tombstone"]
```

| Item | Detail |
|---|---|
| **API** | `DELETE /households/:householdId`, `POST /households/:householdId/restore` |
| **DB operations** | UPDATE `households`, `reminder_occurrences`, `invitations`; INSERT `audit_logs`, `notifications`; purge deletes as listed |
| **Success** | `202` `{ restorableUntil }`; restore `200` |
| **Failures** | 403; 422; restore after the window (404) |
| **Side effects** | All members lose access immediately; storage reclaimed after the purge |
| **Edge cases** | Purge interrupted by a restart (resumes). Owner account deleted meanwhile (purge proceeds on schedule). Exports in progress (aborted). Backups still contain the data until they roll off (stated in the privacy notice: up to the backup retention of 8 weeks). Member who left earlier is unaffected |
| **Business rules** | D8 guard behaviour, `12-database-design.md` section 7 |

---

## 16. Workflow: API error handling (Diagram 57)

| Item | Detail |
|---|---|
| **Business objective** | Every failure produces a consistent, safe, debuggable response, and the UI reacts correctly |
| **Actors** | Global exception filter, logger, client error mapper |
| **Trigger** | Any thrown error or rejected promise during a request |
| **Preconditions** | Request pipeline running |
| **Authorization** | n/a. Error bodies never reveal other households' data |

**Response shape (all errors)**

```json
{
  "error": {
    "code": "BILL_OVERPAYMENT",
    "message": "Payment exceeds the amount payable on this date.",
    "details": { "maxAllowedAmount": "4500.00" },
    "requestId": "req_01J..."
  }
}
```

`code` is stable and machine-readable; `message` is English for developers (the UI shows its own localized text per code); `details` carries field errors (`[{ field, code, message }]`) or context. The full code registry is in `13-api-specification.md`.

**Mapping**

| Source | HTTP | Code |
|---|---|---|
| Zod or pipe validation | 422 | `VALIDATION_ERROR` (field list) |
| Malformed JSON, missing required header | 400 | `BAD_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED` |
| No or invalid session | 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `SESSION_INVALID` |
| Guard: not a member, or foreign resource | 404 | `NOT_FOUND` |
| Guard: role insufficient, re-auth needed | 403 | `FORBIDDEN`, `REAUTH_REQUIRED` |
| Business rule violation | 409 or 422 | Specific codes (`BILL_OVERPAYMENT`, `ALREADY_VOID`, `LINKED_EXPENSE`, and so on) |
| Prisma unique violation (P2002) | 409 | Mapped from the **constraint name** to a specific code (for example `uq_bill_account_period` becomes `DUPLICATE_BILL`); unmapped becomes `CONFLICT` |
| Prisma foreign-key violation (P2003) | 422 | `INVALID_REFERENCE` |
| Record not found (P2025) | 404 | `NOT_FOUND` |
| Deadlock or serialization (P2034) | retry once, then 409 | `CONFLICT_RETRY` |
| Payload too large, wrong type | 413, 415 | `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` |
| Throttled | 429 | `RATE_LIMITED` with `Retry-After` |
| Dependency timeout | 504 | `UPSTREAM_TIMEOUT` |
| Anything else | 500 | `INTERNAL_ERROR` (generic message, request id, no stack, no SQL) |

```mermaid
flowchart TD
  A["Error thrown in pipeline"] --> B{"Error type"}
  B -- "Validation" --> C["422 VALIDATION_ERROR with field list"]
  B -- "Auth guard" --> D["401 with specific code"]
  B -- "Membership or foreign resource" --> E["404 NOT_FOUND"]
  B -- "Role or re-auth" --> F["403"]
  B -- "Domain exception" --> G["Status and code from the exception class"]
  B -- "Prisma known error" --> H{"Which?"}
  H -- "P2002 unique" --> H1["409 code by constraint name"]
  H -- "P2003 foreign key" --> H2["422 INVALID_REFERENCE"]
  H -- "P2025 not found" --> H3["404 NOT_FOUND"]
  H -- "P2034 conflict" --> H4["Retry once, then 409 CONFLICT_RETRY"]
  B -- "Throttler" --> I["429 with Retry-After"]
  B -- "Unknown" --> J["500 INTERNAL_ERROR generic"]
  C --> K["Build body with requestId"]
  D --> K
  E --> K
  F --> K
  G --> K
  H1 --> K
  H2 --> K
  H3 --> K
  H4 --> K
  I --> K
  J --> K
  K --> L{"Status 5xx?"}
  L -- Yes --> M["Log error with stack, user, household, route,<br/>redact secrets"]
  L -- No --> N["Log at info or warn without stack"]
  M --> O["Return JSON error"]
  N --> O
  O --> P["Client error mapper"]
  P --> Q{"Client reaction"}
  Q -- "401 TOKEN_EXPIRED" --> Q1["Silent refresh once, retry request"]
  Q -- "401 other" --> Q2["Clear state, go to login"]
  Q -- "422" --> Q3["Show field errors on the form"]
  Q -- "409 and business codes" --> Q4["Show specific message and offered action"]
  Q -- "429" --> Q5["Show wait time from Retry-After"]
  Q -- "Network error or 502, 503, 504" --> Q6["GET: retry with backoff up to 3 times.<br/>Mutation with key: one retry with the same key.<br/>Then banner with Retry"]
  Q -- "500" --> Q7["Generic message with request id to quote"]
```

| Item | Detail |
|---|---|
| **API** | All endpoints (global exception filter) |
| **DB operations** | None, except the retry of a conflicted transaction |
| **Success** | n/a |
| **Failures** | The filter itself must never throw: the last fallback is a static 500 body |
| **Side effects** | Structured error log lines; counters for 5xx and for specific codes |
| **Edge cases** | Error during streaming (headers already sent: the connection is closed and the error logged). Non-HTTP errors from jobs (logged with job name; no response). Validation messages never echo secrets. 404 for another household's ID is deliberately identical to "does not exist". Sensitive fields (`password`, `token`, `refresh`) redacted in any logged context |
| **Business rules** | Never reveal internals; same error shape everywhere; mutations retried only with an idempotency key |

## 17. Security tests and release checklist

**Automated (CI gates)**

- Tenant isolation suite across every household-scoped route (section 3).
- Role matrix tests (`04-household-management.md` section 2).
- Authentication tests listed in `03-user-management.md` section 9.
- Upload tests: spoofed extension and type, oversize, decompression bomb, SVG and HEIC rejection, metadata stripped, duplicate hash.
- Error-handling tests: constraint-to-code mapping, no stack traces or SQL in any response, request ID present.
- Rate-limit tests for each class in section 5.
- Dependency audit with a failing threshold for high severity findings.

**Before each release**

- Review new endpoints for guard coverage and household scoping.
- Run migrations on a copy of production data.
- Confirm the latest backup restored in the monthly drill.
- Verify CSP and headers on the staging site.

**Periodic**

- Quarterly review of rate limits and retention settings.
- Annual or pre-launch review by someone who did not write the code, ideally including a scan with a tool such as OWASP ZAP against staging.
