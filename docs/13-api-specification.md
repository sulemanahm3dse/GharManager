# 13. API Specification

REST API for GharManager, version 1. This is the contract between `apps/web` and `apps/api`. Behaviour, validation reasoning, and database effects are in the module documents; this document is the lookup reference. If an endpoint here disagrees with a workflow there, the workflow document wins and this file must be corrected in the same change.

## 1. Conventions

| Topic | Convention |
|---|---|
| Base path | `/api/v1`. In the tables, `{H}` stands for `/households/:householdId` |
| Format | JSON (`application/json; charset=utf-8`), except multipart uploads and CSV, PDF, ZIP downloads |
| Authentication | Cookies `gm_at` (access, 15 min) and `gm_rt` (refresh, path `/api/v1/auth`). No bearer tokens in the browser |
| CSRF | Every non-GET request must send `X-Requested-With: gharmanager`; the `Origin` header must match |
| Household scoping | All household data lives under `{H}`. The server verifies active membership on **every** request; a household or resource the caller cannot access returns `404 NOT_FOUND` |
| IDs | UUIDv7 strings |
| Money | Decimal **strings** with at most two decimals, for example `"12500.50"`. Never JSON numbers |
| Dates and times | Business dates `YYYY-MM-DD` (household local date). Timestamps ISO 8601 in UTC (`2027-02-08T04:00:00Z`). Months `YYYY-MM` |
| Idempotency | Marked **(IK)** below: the `Idempotency-Key` header (UUID) is required. Same key and body replays the stored response with `Idempotent-Replay: true` |
| Optimistic concurrency | Edits that carry `updatedAt` return `409 STALE_WRITE` when it no longer matches |
| Request ID | Every response has `X-Request-Id`; error bodies include it |
| Pagination | Keyset: `?limit=20` (max 100) and `?cursor=...`. Response `{ "data": [...], "page": { "nextCursor": "...", "hasMore": true } }`. Small bounded lists return `{ "data": [...] }` |
| Filters | Query parameters as listed. Repeatable parameters use repetition (`categoryId=a&categoryId=b`) |
| Unknown fields | Rejected with `422 VALIDATION_ERROR` |
| Rate limits | See `15-security-reliability.md` section 5. `429 RATE_LIMITED` with `Retry-After` |
| Phase | The **Ph** column gives the roadmap phase in which the endpoint ships |

**Roles in tables:** Public (no login); User (any authenticated user); M (any active member); A+ (ADMIN or OWNER); O (OWNER); Own (resource creator).

**Errors that can occur on any authenticated endpoint and are omitted from the rows:** `401 UNAUTHENTICATED` / `TOKEN_EXPIRED`, `404 NOT_FOUND` (not a member or foreign resource), `403 FORBIDDEN` (role), `422 VALIDATION_ERROR`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`, and `403 ACCOUNT_PENDING_DELETION` while an account is in cooling-off (only `GET /users/me`, `POST /users/me/cancel-deletion`, and logout work then).

**Error body**

```json
{ "error": { "code": "BILL_OVERPAYMENT", "message": "Payment exceeds the amount payable on this date.",
             "details": { "maxAllowedAmount": "4500.00" }, "requestId": "req_01J8..." } }
```

Validation errors carry `details: [{ "field": "amount", "code": "AMOUNT_PRECISION", "message": "..." }]`.

## 2. Shared schemas

| Schema | Fields |
|---|---|
| `User` | `id`, `email`, `fullName`, `phone?`, `emailVerified`, `locale`, `status` (`ACTIVE`, `PENDING_DELETION`) |
| `HouseholdSummary` | `id`, `name`, `currency`, `timezone`, `role`, `status` (`ACTIVE`, `PENDING_DELETION`), `restorableUntil?` |
| `Member` | `id` (membership id), `userId`, `displayName`, `role`, `status`, `joinedAt`, `removedAt?`, `isYou`. Emails are never returned for other members |
| `Invitation` | `id`, `role`, `email?`, `status`, `expiresAt`, `maxUses`, `useCount`, `createdBy`, `createdAt`; `link` only in the creation response |
| `Category` | `id`, `name`, `systemKey?`, `color?`, `icon?`, `sortOrder`, `isActive`, `archived` |
| `PaymentMethod` | `id`, `name`, `type`, `isActive`, `archived` |
| `Expense` | `id`, `amount`, `expenseDate`, `category {id,name}`, `paymentMethod? {id,name}`, `paidBy? {memberId,displayName}`, `createdBy {memberId,displayName}`, `description?`, `notes?`, `sourceType`, `status`, `voidedAt?`, `voidReason?`, `attachmentCount`, `createdAt`, `updatedAt`, `warnings[]` (creation only) |
| `RecurringRule` | `id`, `name`, `category`, `amount`, `frequency`, `intervalCount`, `dayOfMonth?`, `weekday?`, `startDate`, `endDate?`, `autoConfirm`, `paymentMethod?`, `paidBy?`, `status`, `nextOccurrences[]`, `updatedAt` |
| `Occurrence` | `id`, `ruleId`, `ruleName`, `scheduledDate`, `plannedAmount`, `status`, `expenseId?`, `category` |
| `UtilityProvider` | `id`, `name`, `utilityType`, `isGlobal` |
| `UtilityAccount` | `id`, `utilityType`, `provider? {id,name}`, `customProviderName?`, `nickname`, `accountNumber?`, `meterNumber?`, `unit?`, `category {id,name}`, `isActive`, `archived`, `openBillCount`, `updatedAt` |
| `UtilityBill` | `id`, `account {id,nickname,utilityType}`, `billingPeriodStart`, `billingPeriodEnd`, `issueDate?`, `dueDate`, `amountDue`, `amountDueLate?`, `unitsConsumed?`, `billReference?`, `lineItems[{label,amount}]`, `paidAmount`, `status`, `outstanding`, `payableToday`, `isOverdue`, `isUnusuallyHigh`, `highBill? {basis,average,ratio}`, `payments[]` (detail only), `attachmentCount`, `enteredBy`, `createdAt`, `updatedAt` |
| `UtilityPayment` | `id`, `billId`, `amount`, `paymentDate`, `paymentMethod?`, `paidBy?`, `reference?`, `status`, `expenseId`, `voidedAt?`, `createdAt` |
| `MeterReading` | `id`, `accountId`, `readingDate`, `readingValue` (string, 3 decimals), `unit`, `isReset`, `billId?`, `notes?`, `consumptionSincePrevious?`, `previousReadingDate?` |
| `Budget` | `month`, `totalAmount`, `allocatedAmount`, `unallocatedAmount`, `spentTotal`, `remaining`, `utilizationPct`, `status` (`OK`, `WARNING`, `EXCEEDED`), `elapsedFraction?`, `noLimitSpent`, `categories[{categoryId,name,limit,spent,remaining,utilizationPct,status,archived,rolloverEnabled?,carryIn?,effectiveLimit?}]`, `updatedAt` |
| `ShoppingList` | `id`, `name`, `status`, `plannedFor?`, `completedAt?`, `expenseId?`, `items[]` (detail only), `estimatedTotal`, `actualTotal`, `remainingEstimated`, `updatedAt` |
| `ShoppingItem` | `id`, `name`, `quantity`, `unit?`, `estimatedPrice?`, `actualPrice?`, `isPurchased`, `purchasedAt?`, `sortOrder` |
| `MaintenanceTask` | `id`, `title`, `category`, `description?`, `dueDate`, `estimatedCost?`, `status`, `isOverdue`, `recurrence? {unit,every,basis}`, `lastCompletedOn?`, `updatedAt` |
| `MaintenanceCompletion` | `id`, `taskId`, `completedOn`, `actualCost?`, `expenseId?`, `notes?`, `status` |
| `Reminder` | `id`, `type`, `title`, `body?`, `audience`, `targetMember?`, `nextFireAt?`, `recurrence?`, `status`, `entityType?`, `entityId?` |
| `CalendarEvent` | `date`, `type`, `title`, `entityType`, `entityId`, `amount?`, `status`, `isOverdue` |
| `Notification` | `id`, `type`, `title`, `body?`, `householdId?`, `entityType?`, `entityId?`, `readAt?`, `createdAt` |
| `NotificationPreference` | `householdId`, `pushEnabled`, `emailEnabled`, `billLeadDays`, `quietStart?`, `quietEnd?` |
| `Attachment` | `id`, `mimeType`, `sizeBytes`, `originalFilename`, `uploadedBy`, `createdAt` |
| `DataExport` | `id`, `scope`, `status`, `sizeBytes?`, `expiresAt?`, `createdAt` |

---

## 3. Authentication and account (`/auth`, `/users`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| AUTH-01 | `POST /auth/register` | Create account and session | Public | Body: `fullName` 2-100, `email` valid max 254, `password` 10-128 (policy), `acceptTerms` must be true | `201` `{ user, households: [] }` + cookies | `409 EMAIL_TAKEN`, `422 WEAK_PASSWORD` | 1 |
| AUTH-02 | `POST /auth/login` | Log in | Public | Body: `email`, `password` | `200` `{ user, households: HouseholdSummary[] }` + cookies | `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED` | 1 |
| AUTH-03 | `POST /auth/refresh` | Rotate refresh token, issue access token | Cookie `gm_rt` | none | `204` + new cookies | `401 SESSION_INVALID`, `401 SESSION_REVOKED` | 1 |
| AUTH-04 | `POST /auth/logout` | End this session | User | none | `204`, cookies cleared | none | 1 |
| AUTH-05 | `POST /auth/logout-all` | End all sessions | User | none | `204` | none | 1 |
| AUTH-06 | `POST /auth/password-reset/request` | Send reset link | Public | Body: `email` | `202` always (generic) | `503 FEATURE_UNAVAILABLE` when email is not configured | 1 |
| AUTH-07 | `POST /auth/password-reset/confirm` | Set a new password | Public | Body: `token`, `newPassword` | `200`; all sessions revoked | `400 TOKEN_INVALID_OR_EXPIRED`, `422 WEAK_PASSWORD` | 1 |
| AUTH-08 | `POST /auth/verify-email/request` | Send verification email | User | none | `202` | `503 FEATURE_UNAVAILABLE`, `409 ALREADY_VERIFIED` | 1 |
| AUTH-09 | `POST /auth/verify-email/confirm` | Confirm email | Public | Body: `token` | `200` | `400 TOKEN_INVALID_OR_EXPIRED` | 1 |
| USR-01 | `GET /users/me` | Profile, households, pending-deletion state | User | none | `200` `{ user, households[], deletionScheduledFor? }` | none | 1 |
| USR-02 | `PATCH /users/me` | Update profile | User | Body (partial): `fullName`, `phone` (Pakistani format, stored E.164, or null), `locale` (`en`) | `200 User` | none | 1 |
| USR-03 | `POST /users/me/password` | Change password | User | Body: `currentPassword`, `newPassword` | `204`; other sessions revoked | `403 REAUTH_REQUIRED` (wrong current password), `422 WEAK_PASSWORD` | 1 |
| USR-04 | `GET /users/me/sessions` | List sessions | User | none | `200 { data: [{ id, userAgent, createdAt, lastUsedAt, current }] }` | none | 1 |
| USR-05 | `DELETE /users/me/sessions/:sessionId` | Revoke a session | User (own) | Path: `sessionId` | `204` | none | 1 |
| USR-06 | `GET /users/me/notification-preferences/:householdId` | Read preferences | User, member | Path | `200 NotificationPreference` | none | 3 |
| USR-07 | `PATCH /users/me/notification-preferences/:householdId` | Update preferences | User, member | Body (partial): `pushEnabled`, `emailEnabled`, `billLeadDays` 1-14, `quietStart`, `quietEnd` (`HH:MM`) | `200 NotificationPreference` | none | 3 |
| USR-08 | `DELETE /users/me` | Request account deletion (7-day cooling-off) | User | Body: `password`, `confirmation` = `"DELETE"`, `deleteSoleHouseholds` bool | `202` `{ scheduledFor }` | `403 REAUTH_REQUIRED`, `409 OWNS_SHARED_HOUSEHOLD` (details lists households), `422 CONFIRM_HOUSEHOLD_DELETION` | 3 |
| USR-09 | `POST /users/me/cancel-deletion` | Cancel pending deletion | User | none | `200 User` | `409 NOT_PENDING_DELETION` | 3 |
| USR-10 | `POST /users/me/exports` | Request account data export | User | Body: `password` | `202 DataExport` | `403 REAUTH_REQUIRED`, `409 EXPORT_IN_PROGRESS`, `429` | 2 |
| USR-11 | `GET /users/me/exports/:exportId` | Export status | User (own) | Path | `200 DataExport` | none | 2 |
| USR-12 | `GET /users/me/exports/:exportId/download` | Download the ZIP | User (own) | Path | `200` binary stream | `410 EXPORT_EXPIRED` | 2 |

## 4. Households (`/households`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| HH-01 | `POST /households` (IK) | Create household | User | Body: `name` 2-60 | `201 HouseholdSummary` (role OWNER) | `409 HOUSEHOLD_LIMIT_REACHED` | 1 |
| HH-02 | `GET /households` | My households (incl. `PENDING_DELETION` for owners) | User | none | `200 { data: HouseholdSummary[] }` | none | 1 |
| HH-03 | `GET {H}` | Household details and settings | M | none | `200 { ...HouseholdSummary, autoCopyBudget, memberCount }` | none | 1 |
| HH-04 | `PATCH {H}` | Update name and settings | A+ | Body (partial): `name` 2-60, `autoCopyBudget` bool | `200` household | none | 1 |
| HH-05 | `DELETE {H}` | Schedule deletion (30-day restore window) | O | Body: `confirmName`, `password` | `202` `{ restorableUntil }` | `403 REAUTH_REQUIRED`, `422 CONFIRMATION_MISMATCH` | 3 |
| HH-06 | `POST {H}/restore` | Restore a household pending deletion | O (allows deleted households) | none | `200 HouseholdSummary` | `404` after `purge_after` | 3 |
| HH-07 | `POST {H}/transfer-ownership` | Transfer ownership | O | Body: `targetMemberId`, `password` | `200` `{ previousOwner, newOwner }` | `403 REAUTH_REQUIRED`, `422 INVALID_TARGET`, `409 CONFLICT` | 1 |
| HH-08 | `GET {H}/members` | List members | M | Query: `status` (`ACTIVE` default, `all`) | `200 { data: Member[] }` | none | 1 |
| HH-09 | `PATCH {H}/members/:memberId` | Change role or own display name | O (role); self (display name) | Body (partial): `role` (`ADMIN`, `MEMBER`), `displayName` 1-60 | `200 Member` | `409 OWNER_ROLE_PROTECTED` | 1 |
| HH-10 | `DELETE {H}/members/:memberId` | Remove member | O (ADMIN or MEMBER targets); ADMIN (MEMBER targets) | Path | `204` | `409 OWNER_CANNOT_LEAVE`, `409 LAST_MEMBER` | 1 |
| HH-11 | `POST {H}/members/me/leave` | Leave household | ADMIN, MEMBER | none | `204` | `409 OWNER_CANNOT_LEAVE` | 1 |
| HH-12 | `POST {H}/invitations` (IK) | Create invitation | A+ | Body: `role` (`ADMIN`, `MEMBER`), `email?`, `maxUses?` 1-10 (OWNER only) | `201 Invitation` with `link` once | `403 ROLE_GRANT_NOT_ALLOWED`, `409 MEMBER_LIMIT_REACHED`, `409 ALREADY_MEMBER` | 1 |
| HH-13 | `GET {H}/invitations` | List pending invitations | A+ | Query: `status` | `200 { data: Invitation[] }` | none | 1 |
| HH-14 | `DELETE {H}/invitations/:invitationId` | Revoke | A+ (OWNER: any; ADMIN: own and MEMBER invites) | Path | `204` | none | 1 |
| HH-15 | `GET /invitations/preview` | Preview an invite | Public, rate limited | Query: `token` | `200` `{ householdName, inviterName, role, expiresAt }` | `410 INVITATION_INVALID` | 1 |
| HH-16 | `POST /invitations/accept` | Accept an invite | User | Body: `token` | `200` `{ household, role }` | `410 INVITATION_INVALID`, `403 INVITATION_EMAIL_MISMATCH`, `409 ALREADY_MEMBER`, `409 MEMBER_LIMIT_REACHED` | 1 |
| HH-17 | `POST {H}/exports` | Request household data export | A+ | Body: `password`, `includeAttachments?` bool | `202 DataExport` | `403 REAUTH_REQUIRED`, `409 EXPORT_IN_PROGRESS`, `429` | 2 |
| HH-18 | `GET {H}/exports` | List my exports for this household | A+ | none | `200 { data: DataExport[] }` | none | 2 |
| HH-19 | `GET {H}/exports/:exportId`, `GET .../download` | Status, download | A+ (requester) | Path | `200 DataExport` / binary | `410 EXPORT_EXPIRED` | 2 |

## 5. Expenses, categories, payment methods, recurring (`05-expense-management.md`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| EXP-01 | `GET {H}/expenses` | List and search | M | Query: `from`, `to`, `categoryId*`, `paymentMethodId*`, `paidByMemberId`, `createdByMemberId`, `sourceType`, `minAmount`, `maxAmount`, `q` (max 100), `status` (`ACTIVE`; `VOID`, `ALL` need A+), `sort` (`date_desc`, `date_asc`, `amount_desc`), `cursor`, `limit` | `200 Page<Expense>` with `totals { count, sum }` for the filter | `422` bad range | 2 |
| EXP-02 | `POST {H}/expenses` (IK) | Create | M | Body: `amount`, `categoryId`, `expenseDate`, `paymentMethodId?`, `paidByMemberId?`, `description?` max 500, `notes?` max 2000, `confirmDuplicate?` | `201 Expense` | `409 POSSIBLE_DUPLICATE_EXPENSE` (details: candidates), `422 AMOUNT_INVALID`, `AMOUNT_TOO_LARGE`, `AMOUNT_PRECISION`, `DATE_IN_FUTURE`, `DATE_TOO_OLD`, `CATEGORY_INACTIVE`, `INVALID_REFERENCE`, `TEXT_TOO_LONG`, `400 IDEMPOTENCY_KEY_REQUIRED` | 2 |
| EXP-03 | `GET {H}/expenses/:id` | Detail with attachments and linked source | M | Path | `200 Expense` + `attachments[]`, `source?` | none | 2 |
| EXP-04 | `PATCH {H}/expenses/:id` | Edit | Own (MEMBER), A+ (all) | Body (partial, as create) + required `updatedAt` | `200 Expense` | `409 STALE_WRITE`, `EXPENSE_VOID`, `LINKED_EXPENSE`; `422 NO_CHANGES` | 2 |
| EXP-05 | `POST {H}/expenses/:id/void` | Void | A+ | Body: `reason` 3-300 | `200 Expense` | `409 ALREADY_VOID`, `LINKED_EXPENSE` (details.action) | 2 |
| EXP-06 | `GET {H}/expenses/:id/history` | Audit trail | A+ | Path | `200 { data: [{ at, actor, action, before, after }] }` | none | 2 |
| EXP-07 | `GET {H}/expenses/summary` | Aggregates | M | Query: filters as EXP-01 plus `groupBy` (`category`, `member`, `paymentMethod`, `day`, `month`) | `200 { from, to, total, groups[{key,label,amount,count,percentage}] }` | `422` range over 5 years | 2 |
| EXP-08 | `GET {H}/expenses/export.csv` | CSV export | M | Query: filters as EXP-01 | `200 text/csv` stream | `422 EXPORT_TOO_LARGE`, `429` | 2 |
| EXP-09 | `POST {H}/expenses/:id/attachments` | Upload receipt (multipart `file`) | Own, A+ | multipart | `201 Attachment` | `409 ATTACHMENT_LIMIT`, `DUPLICATE_ATTACHMENT`; `413 FILE_TOO_LARGE`, `QUOTA_EXCEEDED`; `415`; `422 IMAGE_INVALID`, `PDF_INVALID` | 2 |
| EXP-10 | `GET {H}/expenses/:id/attachments`, `GET .../:attachmentId` | List, download | M | Path | `200` list / file stream | none | 2 |
| EXP-11 | `DELETE {H}/expenses/:id/attachments/:attachmentId` | Remove (soft) | Uploader, A+ | Path | `204` | none | 2 |
| CAT-01 | `GET {H}/expense-categories` | List | M | Query: `includeArchived` | `200 { data: Category[] }` | none | 2 |
| CAT-02 | `POST {H}/expense-categories` | Create | A+ | Body: `name` 1-40, `color?`, `icon?` | `201 Category` | `409 NAME_TAKEN`, `409 CATEGORY_LIMIT_REACHED` | 2 |
| CAT-03 | `PATCH {H}/expense-categories/:id` | Rename, recolor, hide | A+ | Body (partial): `name`, `color`, `icon`, `sortOrder`, `isActive` | `200 Category` | `409 NAME_TAKEN` | 2 |
| CAT-04 | `POST {H}/expense-categories/:id/archive` | Archive | A+ | none | `200 Category` | `409 CATEGORY_IN_USE` | 2 |
| PM-01 | `GET / POST {H}/payment-methods` | List, create | M / A+ | Create body: `name` 1-40, `type` | `200` list / `201 PaymentMethod` | `409 NAME_TAKEN` | 2 |
| PM-02 | `PATCH {H}/payment-methods/:id`, `POST .../:id/archive` | Edit, archive | A+ | Body (partial): `name`, `type`, `isActive` | `200 PaymentMethod` | `409 NAME_TAKEN` | 2 |
| REC-01 | `GET {H}/recurring-expenses` | List rules | M | Query: `status` | `200 { data: RecurringRule[] }` | none | 2 |
| REC-02 | `POST {H}/recurring-expenses` (IK) | Create rule and initial occurrences | A+ | Body: `name` 1-60, `categoryId`, `amount`, `frequency`, `intervalCount?` 1-12, `dayOfMonth?`, `weekday?`, `startDate`, `endDate?`, `autoConfirm?`, `paymentMethodId?`, `paidByMemberId?` | `201 RecurringRule` | `409 RECURRING_LIMIT_REACHED`, `422 INVALID_RECURRENCE` | 2 |
| REC-03 | `PATCH {H}/recurring-expenses/:id` | Edit (affects future planned only) | A+ | Body (partial) + `updatedAt` | `200 RecurringRule` | `409 STALE_WRITE` | 2 |
| REC-04 | `POST {H}/recurring-expenses/:id/pause`, `/resume`, `/end` | Lifecycle | A+ | none | `200 RecurringRule` | `409 INVALID_STATE` | 2 |
| REC-05 | `GET {H}/recurring-occurrences` | List occurrences | M | Query: `status`, `from`, `to` | `200 { data: Occurrence[] }` | none | 2 |
| REC-06 | `POST {H}/recurring-occurrences/:id/confirm` (IK) | Confirm into an expense | M | Body: `amount?`, `expenseDate?`, `paymentMethodId?`, `paidByMemberId?` | `200` `{ occurrence, expense }` | `409 OCCURRENCE_NOT_PLANNED`, date and amount errors as EXP-02 | 2 |
| REC-07 | `POST {H}/recurring-occurrences/:id/skip` | Skip | M | none | `200 Occurrence` | `409 OCCURRENCE_NOT_PLANNED` | 2 |
| REC-08 | `POST {H}/recurring-occurrences/:id/unconfirm` | Void linked expense, back to planned | A+ | Body: `reason` | `200 Occurrence` | `409 OCCURRENCE_NOT_CONFIRMED` | 2 |

## 6. Utilities (`06-utility-management.md`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| UTL-01 | `GET {H}/utility-providers` | Global and household providers | M | Query: `utilityType` | `200 { data: UtilityProvider[] }` | none | 3 |
| UTL-02 | `POST {H}/utility-providers` | Add household provider | A+ | Body: `name` 1-60, `utilityType` | `201 UtilityProvider` | `409 NAME_TAKEN` | 3 |
| UTL-03 | `GET {H}/utility-accounts` | List accounts | M | Query: `utilityType`, `includeArchived` | `200 { data: UtilityAccount[] }` | none | 3 |
| UTL-04 | `POST {H}/utility-accounts` | Create account | A+ | Body: `utilityType`, `providerId` or `customProviderName`, `nickname` 1-60, `accountNumber?` max 40, `meterNumber?`, `unit?`, `expenseCategoryId?`, `notes?` | `201 UtilityAccount` | `409 ACCOUNT_LIMIT_REACHED`, `ACCOUNT_EXISTS`; `422 CATEGORY_INACTIVE`, `INVALID_REFERENCE` | 3 |
| UTL-05 | `GET {H}/utility-accounts/:id` | Account detail | M | Path | `200 UtilityAccount` | none | 3 |
| UTL-06 | `PATCH {H}/utility-accounts/:id` | Edit | A+ | Body (partial) | `200 UtilityAccount` | `422 TYPE_LOCKED` | 3 |
| UTL-07 | `POST {H}/utility-accounts/:id/archive` | Archive | A+ | none | `200 UtilityAccount` | `409 ACCOUNT_HAS_OPEN_BILLS` | 3 |
| UTL-08 | `GET {H}/utility-accounts/:id/analysis` | Consumption and cost comparison | M | Query: `months` 3-36 (12) | `200 { unit, series[], average }` | none | 3 |
| BILL-01 | `GET {H}/utility-bills` | List bills | M | Query: `accountId`, `status`, `overdue` bool, `unusuallyHigh` bool, `from`, `to` (due date), `cursor`, `limit` | `200 Page<UtilityBill>` | none | 3 |
| BILL-02 | `POST {H}/utility-bills` | Create bill | M | Body: `utilityAccountId`, `billingPeriodStart`, `billingPeriodEnd`, `issueDate?`, `dueDate`, `amountDue`, `amountDueLate?`, `unitsConsumed?`, `billReference?`, `lineItems?` max 30, `meterReading? {readingDate, readingValue, isReset}`, `confirmPossibleDuplicate?` | `201 UtilityBill` | `409 DUPLICATE_BILL`, `POSSIBLE_DUPLICATE_BILL`; `422 READING_OUT_OF_SEQUENCE`, `ACCOUNT_INACTIVE` | 3 |
| BILL-03 | `GET {H}/utility-bills/:id` | Detail | M | Path | `200 UtilityBill` with payments | none | 3 |
| BILL-04 | `PATCH {H}/utility-bills/:id` | Edit | Own while `OPEN`, A+ | Body (partial) + `updatedAt` | `200 UtilityBill` | `409 STALE_WRITE`, `BILL_VOID`, `DUPLICATE_BILL`; `422 PAYABLE_BELOW_PAID` | 3 |
| BILL-05 | `POST {H}/utility-bills/:id/void` | Void bill | A+ | Body: `reason` | `200 UtilityBill` | `409 BILL_HAS_PAYMENTS` | 3 |
| BILL-06 | `GET {H}/utility-bills/:id/history` | Audit trail | A+ | Path | `200 { data: [...] }` | none | 3 |
| PAY-01 | `POST {H}/utility-bills/:id/payments` (IK) | Record payment | M | Body: `amount`, `paymentDate`, `paymentMethodId?`, `paidByMemberId?`, `reference?` max 60 | `201` `{ payment: UtilityPayment, bill: UtilityBill }` | `422 BILL_OVERPAYMENT` (details.maxAllowedAmount), `AMOUNT_INVALID`, `DATE_IN_FUTURE`, `DATE_BEFORE_PERIOD`; `409 BILL_ALREADY_PAID`, `BILL_VOID` | 3 |
| PAY-02 | `GET {H}/utility-payments` | List payments | M | Query: `billId`, `accountId`, `from`, `to`, `status`, cursor | `200 Page<UtilityPayment>` | none | 3 |
| PAY-03 | `POST {H}/utility-payments/:id/void` | Void payment (and its expense) | A+ | Body: `reason` | `200` `{ payment, bill }` | `409 ALREADY_VOID` | 3 |
| MTR-01 | `GET {H}/meter-readings` | List readings | M | Query: `accountId` (required), `from`, `to` | `200 { data: MeterReading[] }` | none | 3 |
| MTR-02 | `POST {H}/meter-readings` | Add reading | M | Body: `utilityAccountId`, `readingDate`, `readingValue`, `isReset?`, `notes?` | `201 MeterReading` | `409 READING_EXISTS`, `422 READING_OUT_OF_SEQUENCE` | 3 |
| MTR-03 | `PATCH / DELETE {H}/meter-readings/:id` | Correct or remove | Own, A+ | Body (partial) | `200` / `204` | `422 READING_OUT_OF_SEQUENCE` | 3 |
| BATT-01 | `POST / GET / DELETE {H}/utility-bills/:id/attachments[/:attachmentId]` | Bill images and PDFs | Own, A+ to upload; M to read; uploader, A+ to delete | multipart `file` | `201 Attachment` / list or stream / `204` | As EXP-09 | 3 |

## 7. Budgets (`07-budget-management.md`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| BUD-01 | `GET {H}/budgets/:month` | Budget with utilization (`month` = `YYYY-MM`) | M | Path | `200 Budget` | `404 BUDGET_NOT_FOUND` | 2 |
| BUD-02 | `GET {H}/budgets` | List months | M | Query: `from`, `to` (`YYYY-MM`) | `200 { data: [{ month, totalAmount, spentTotal, utilizationPct, status }] }` | none | 2 |
| BUD-03 | `PUT {H}/budgets/:month` | Create or replace plan | A+ | Body: `totalAmount`, `categories: [{ categoryId, limitAmount, rolloverEnabled? }]` max 40, `updatedAt` (when replacing) | `200` or `201 Budget` | `422 ALLOCATION_EXCEEDS_TOTAL` (details: total, allocated, excess), `MONTH_OUT_OF_RANGE`, `CATEGORY_INACTIVE`, `FEATURE_NOT_AVAILABLE`; `409 STALE_WRITE` | 2 |
| BUD-04 | `POST {H}/budgets/:month/copy-from-previous` | Copy most recent earlier budget | A+ | none | `201 Budget` | `409 BUDGET_EXISTS`, `404 BUDGET_NOT_FOUND` (nothing to copy) | 2 |
| BUD-05 | `DELETE {H}/budgets/:month` | Remove current or future plan | A+ | none | `204` | `422 MONTH_OUT_OF_RANGE` | 2 |
| BUD-06 | `GET {H}/budgets/suggestions` | Suggested limits from trailing averages | A+ | Query: `month` | `200 { categories: [{ categoryId, suggested }], total }` | none | 2 |
| BUD-07 | `GET {H}/budgets/history` | Budget versus actual | M | Query: `months` (12) | `200 { data: [...] }` | none | 5 |

## 8. Groceries and maintenance (`08`, `09`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| GRC-01 | `GET {H}/shopping-lists` | List | M | Query: `status` | `200 Page<ShoppingList>` | none | 4 |
| GRC-02 | `POST {H}/shopping-lists` | Create | M | Body: `name` 1-60, `plannedFor?`, `items?` max 100, `copyFromListId?` | `201 ShoppingList` | `409 LIST_LIMIT_REACHED`, `422 TOO_MANY_ITEMS` | 4 |
| GRC-03 | `GET / PATCH {H}/shopping-lists/:id` | Detail, rename, change date | M | Body (partial): `name`, `plannedFor` | `200 ShoppingList` | `409 LIST_NOT_OPEN` | 4 |
| GRC-04 | `DELETE {H}/shopping-lists/:id` | Delete an open list | Own, A+ | none | `204` | `409 LIST_NOT_OPEN` | 4 |
| GRC-05 | `POST {H}/shopping-lists/:id/items` | Add one or many items | M | Body: `items[]` each `name` 1-80, `quantity` above 0, `unit?`, `estimatedPrice?` | `201` `{ items, totals }` | `409 LIST_NOT_OPEN`, `422 TOO_MANY_ITEMS` | 4 |
| GRC-06 | `PATCH / DELETE {H}/shopping-lists/:id/items/:itemId` | Edit, mark purchased, remove | M | Body (partial): `isPurchased`, `actualPrice`, `quantity`, `estimatedPrice`, `name`, `unit` | `200` `{ item, totals }` / `204` | `409 LIST_NOT_OPEN`, `422 PRICE_REQUIRES_PURCHASE` | 4 |
| GRC-07 | `POST {H}/shopping-lists/:id/complete` (IK) | Record trip as one expense | M | Body: `totalAmount?`, `expenseDate?`, `paymentMethodId?`, `paidByMemberId?`, `categoryId?`, `carryOverUnpurchased?`, `confirmDuplicate?` | `201` `{ list, expense, itemSum, difference, carriedOverListId? }` | `409 LIST_NOT_OPEN`; `422 NO_PURCHASED_ITEMS`, `TOTAL_REQUIRED`, `CATEGORY_REQUIRED` | 4 |
| GRC-08 | `POST {H}/shopping-lists/:id/reopen` | Undo completion | A+ | Body: `reason` | `200 ShoppingList` | `409 LIST_NOT_COMPLETED` | 4 |
| GRC-09 | `POST {H}/shopping-lists/:id/archive` | Archive | M | none | `200 ShoppingList` | none | 4 |
| GRC-10 | `GET {H}/groceries/frequent-items` | Suggestions | M | none | `200 { data: [{ name, quantity, unit, lastPrice, timesBought }] }` | none | 4 |
| GRC-11 | `GET {H}/groceries/summary` | Spending and trip stats | M | Query: `from`, `to` | `200` (see doc 08 section 7) | none | 4 |
| MNT-01 | `GET {H}/maintenance-tasks` | List | M | Query: `status`, `overdue`, `category`, `from`, `to` | `200 Page<MaintenanceTask>` | none | 4 |
| MNT-02 | `POST {H}/maintenance-tasks` | Create | M | Body: `title` 1-80, `category` 1-30, `description?`, `dueDate`, `estimatedCost?`, `recurrence? {unit, every, basis}` | `201 MaintenanceTask` | `409 TASK_LIMIT_REACHED`, `422 INVALID_RECURRENCE` | 4 |
| MNT-03 | `GET / PATCH {H}/maintenance-tasks/:id` | Detail with history, edit | M | Body (partial) + `updatedAt` | `200 MaintenanceTask` (+ `completions[]` on GET) | `409 STALE_WRITE`, `TASK_NOT_PENDING` | 4 |
| MNT-04 | `POST {H}/maintenance-tasks/:id/cancel` | Cancel | Own, A+ | none | `200 MaintenanceTask` | `409 TASK_NOT_PENDING` | 4 |
| MNT-05 | `POST {H}/maintenance-tasks/:id/complete` (IK) | Complete, optional cost | M | Body: `completedOn?`, `actualCost?`, `notes?`, `paymentMethodId?`, `paidByMemberId?`, `categoryId?` | `201` `{ completion, task, nextDueDate? }` | `409 TASK_NOT_PENDING`; date and amount errors as EXP-02 | 4 |
| MNT-06 | `POST {H}/maintenance-completions/:id/void` | Undo latest completion | A+ | Body: `reason` | `200 { completion, task }` | `409 NOT_LATEST_COMPLETION`, `ALREADY_VOID` | 4 |
| MNT-07 | `GET {H}/maintenance/suggestions` | Category suggestions | M | none | `200 { data: string[] }` | none | 4 |

## 9. Reminders, calendar, notifications (`10-reminders-notifications.md`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| REM-01 | `GET {H}/reminders` | Custom and upcoming system reminders | M | Query: `from`, `to`, `type` | `200 { data: Reminder[] }` | none | 3 (read), 4 (custom) |
| REM-02 | `POST {H}/reminders` | Create custom reminder | M | Body: `title` 1-100, `body?` max 500, `fireAt`, `recurrence? {unit, every}`, `audience` (`HOUSEHOLD`, `MEMBER`), `targetMemberId?` | `201 Reminder` | `409 REMINDER_LIMIT_REACHED`, `422 FIRE_TIME_INVALID`, `INVALID_RECURRENCE` | 4 |
| REM-03 | `GET / PATCH {H}/reminders/:id` | Read, edit custom | Own, A+ | Body (partial) | `200 Reminder` | `409 SYSTEM_REMINDER` | 4 |
| REM-04 | `POST {H}/reminders/:id/cancel` | Cancel custom | Own, A+ | none | `200 Reminder` | `409 SYSTEM_REMINDER`, `ALREADY_CANCELLED` | 4 |
| CAL-01 | `GET {H}/calendar` | Calendar events | M | Query: `from`, `to` (max 62 days) | `200 { data: CalendarEvent[] }` | `422 RANGE_TOO_LARGE` | 4 |
| NOT-01 | `GET /notifications` | My notifications | User | Query: `unread` bool, `householdId?`, `cursor`, `limit` | `200 Page<Notification>` | none | 3 |
| NOT-02 | `GET /notifications/unread-count` | Badge count | User | Query: `householdId?` | `200 { count }` | none | 3 |
| NOT-03 | `POST /notifications/:id/read`, `POST /notifications/read-all` | Mark read | User | Query (read-all): `householdId?` | `204` | none | 3 |
| PSH-01 | `GET /push/public-key` | VAPID public key | User | none | `200 { publicKey }` | `503 FEATURE_UNAVAILABLE` | 3 |
| PSH-02 | `POST /push-subscriptions` | Register browser subscription | User | Body: `endpoint` (https URL), `keys { p256dh, auth }`, `userAgent?` | `201 { id }` | none | 3 |
| PSH-03 | `DELETE /push-subscriptions/:id` | Remove | User (own) | none | `204` | none | 3 |

## 10. Dashboard and reports (`11-reports-analytics.md`)

| ID | Endpoint | Purpose | Role | Request | Success | Specific errors | Ph |
|---|---|---|---|---|---|---|---|
| DSH-01 | `GET {H}/dashboard` | All widgets | M | Query: `widgets` (comma list) | `200 { generatedAt, today, widgets: { key: { status, metric, data } } }` | none (per-widget `status: "error"`) | 2+ |
| RPT-01 | `GET {H}/reports/monthly` | Monthly report | M | Query: `month` | `200` report | `422` month out of range | 3 |
| RPT-02 | `GET {H}/reports/yearly` | Yearly report | M | Query: `year` | `200` report | `422` | 5 |
| RPT-03 | `GET {H}/reports/trends` | Trends and rising categories | M | Query: `months` (12), `groupBy` (`category`, `total`) | `200` | none | 5 |
| RPT-04 | `GET {H}/reports/utilities` | Billed, paid, outstanding by account and type | M | Query: `from`, `to` | `200` | none | 3 |
| RPT-05 | `GET {H}/reports/budget-performance` | Utilization, committed, projected | M | Query: `month` | `200` | none | 3 |
| RPT-06 | `GET {H}/reports/recurring-summary` | Recurring commitments | M | none | `200` | none | 5 |
| RPT-07 | `GET {H}/reports/forecast` | Next-month estimate | M | Query: `month` | `200` | `422` month out of range | 5 |
| RPT-08 | `GET {H}/reports/export.csv` | CSV exports | M | Query: `type` (`expenses`, `category-summary`, `utility-bills`, `budget`), `from`, `to` | `200 text/csv` | `422 EXPORT_TOO_LARGE`, `429` | 2 |
| RPT-09 | `GET {H}/reports/monthly.pdf`, `/yearly.pdf` | PDF export | M | Query: `month` or `year` | `200 application/pdf` | `422` | 5 |

## 11. System

| ID | Endpoint | Purpose | Role | Success | Ph |
|---|---|---|---|---|---|
| SYS-01 | `GET /health/live` | Process alive | Public | `200 { status: "ok" }` | 0 |
| SYS-02 | `GET /health/ready` | Database, migrations, storage | Public (no internals) | `200` or `503` | 0 |
| SYS-03 | `GET /config/public` | Feature flags for the UI | Public | `200 { emailEnabled, pushEnabled, ocrEnabled, version }` | 0 |

---

## 12. Worked examples

**Create expense** (`POST /api/v1/households/{hid}/expenses`, header `Idempotency-Key: 5f0c...`)

```json
{ "amount": "1500.00", "categoryId": "0191...", "expenseDate": "2027-02-08",
  "paymentMethodId": "0191...", "description": "Weekly vegetables" }
```

```json
{ "id": "0191...", "amount": "1500.00", "expenseDate": "2027-02-08",
  "category": { "id": "0191...", "name": "Groceries" }, "sourceType": "MANUAL", "status": "ACTIVE",
  "attachmentCount": 0, "createdAt": "2027-02-08T09:12:44Z", "updatedAt": "2027-02-08T09:12:44Z", "warnings": [] }
```

**Record a payment** (`POST .../utility-bills/{bid}/payments`, `Idempotency-Key` header)

```json
{ "amount": "6000.00", "paymentDate": "2027-02-08", "paymentMethodId": "0191...", "reference": "RAAST-884213" }
```

```json
{ "payment": { "id": "0191...", "billId": "0191...", "amount": "6000.00", "paymentDate": "2027-02-08",
               "expenseId": "0191...", "status": "ACTIVE" },
  "bill": { "status": "PARTIALLY_PAID", "amountDue": "10000.00", "amountDueLate": "10500.00",
            "paidAmount": "6000.00", "outstanding": "4000.00", "payableToday": "10000.00", "isOverdue": false } }
```

**Overpayment rejected** (after the due date, 6,000 already paid)

```json
{ "error": { "code": "BILL_OVERPAYMENT", "message": "Payment exceeds the amount payable on this date.",
             "details": { "maxAllowedAmount": "4500.00" }, "requestId": "req_01J..." } }
```

**List response**

```json
{ "data": [ { "id": "0191...", "amount": "1500.00", "expenseDate": "2027-02-08" } ],
  "page": { "nextCursor": "eyJkIjoiMjAyNy0wMi0wOCIsImkiOiIwMTkxIn0", "hasMore": true },
  "totals": { "count": 87, "sum": "184500.00" } }
```

## 13. Error code registry

| Code | HTTP | Meaning |
|---|---|---|
| `BAD_REQUEST` | 400 | Malformed request |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | Missing `Idempotency-Key` on an (IK) endpoint |
| `TOKEN_INVALID_OR_EXPIRED` | 400 | Reset or verification token unusable |
| `UNAUTHENTICATED` | 401 | No valid session |
| `TOKEN_EXPIRED` | 401 | Access token expired; refresh and retry |
| `SESSION_INVALID`, `SESSION_REVOKED` | 401 | Refresh failed |
| `INVALID_CREDENTIALS` | 401 | Email or password wrong (generic) |
| `FORBIDDEN` | 403 | Role insufficient |
| `ROLE_GRANT_NOT_ALLOWED` | 403 | Inviter cannot grant that role |
| `REAUTH_REQUIRED` | 403 | Password missing or wrong for a sensitive action |
| `ACCOUNT_DISABLED`, `ACCOUNT_PENDING_DELETION` | 403 | Account state blocks the call |
| `INVITATION_EMAIL_MISMATCH` | 403 | Invitation bound to another email |
| `NOT_FOUND`, `BUDGET_NOT_FOUND` | 404 | Missing, or not accessible to the caller |
| `CONFLICT`, `CONFLICT_RETRY` | 409 | Generic uniqueness or transaction conflict |
| `STALE_WRITE` | 409 | `updatedAt` no longer matches |
| `REQUEST_IN_PROGRESS` | 409 | Same idempotency key still processing |
| `EMAIL_TAKEN`, `ALREADY_VERIFIED`, `NAME_TAKEN` | 409 | Uniqueness |
| `HOUSEHOLD_LIMIT_REACHED`, `MEMBER_LIMIT_REACHED`, `ACCOUNT_LIMIT_REACHED`, `LIST_LIMIT_REACHED`, `TASK_LIMIT_REACHED`, `REMINDER_LIMIT_REACHED`, `RECURRING_LIMIT_REACHED`, `CATEGORY_LIMIT_REACHED`, `ATTACHMENT_LIMIT` | 409 | Configured limits |
| `ALREADY_MEMBER`, `OWNER_CANNOT_LEAVE`, `OWNER_ROLE_PROTECTED`, `LAST_MEMBER`, `OWNS_SHARED_HOUSEHOLD` | 409 | Membership rules |
| `POSSIBLE_DUPLICATE_EXPENSE`, `POSSIBLE_DUPLICATE_BILL` | 409 | Confirmable duplicate warnings (repeat with `confirmDuplicate` or `confirmPossibleDuplicate`) |
| `DUPLICATE_BILL`, `ACCOUNT_EXISTS`, `READING_EXISTS`, `DUPLICATE_ATTACHMENT`, `BUDGET_EXISTS` | 409 | Hard duplicates |
| `EXPENSE_VOID`, `ALREADY_VOID`, `BILL_VOID`, `LINKED_EXPENSE` | 409 | Void and link rules |
| `BILL_ALREADY_PAID`, `BILL_HAS_PAYMENTS`, `ACCOUNT_HAS_OPEN_BILLS`, `CATEGORY_IN_USE` | 409 | Blocked by dependent data |
| `OCCURRENCE_NOT_PLANNED`, `OCCURRENCE_NOT_CONFIRMED`, `LIST_NOT_OPEN`, `LIST_NOT_COMPLETED`, `TASK_NOT_PENDING`, `NOT_LATEST_COMPLETION`, `INVALID_STATE`, `NOT_PENDING_DELETION` | 409 | State machine violations |
| `SYSTEM_REMINDER`, `ALREADY_CANCELLED`, `EXPORT_IN_PROGRESS` | 409 | Reminder and export rules |
| `INVITATION_INVALID`, `EXPORT_EXPIRED` | 410 | Gone, used, expired, or revoked |
| `FILE_TOO_LARGE`, `QUOTA_EXCEEDED`, `PAYLOAD_TOO_LARGE` | 413 | Size limits |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | File type not allowed |
| `VALIDATION_ERROR` | 422 | Field errors in `details` |
| `INVALID_REFERENCE` | 422 | Referenced ID missing or in another household |
| `IDEMPOTENCY_KEY_REUSED` | 422 | Same key with a different body |
| `AMOUNT_INVALID`, `AMOUNT_TOO_LARGE`, `AMOUNT_PRECISION` | 422 | Money validation |
| `DATE_IN_FUTURE`, `DATE_TOO_OLD`, `DATE_BEFORE_PERIOD`, `MONTH_OUT_OF_RANGE`, `RANGE_TOO_LARGE`, `FIRE_TIME_INVALID` | 422 | Date validation |
| `WEAK_PASSWORD` | 422 | Password policy |
| `CATEGORY_INACTIVE`, `CATEGORY_REQUIRED` | 422 | Category problems |
| `BILL_OVERPAYMENT`, `PAYABLE_BELOW_PAID` | 422 | Payment rules |
| `READING_OUT_OF_SEQUENCE`, `TYPE_LOCKED` | 422 | Utility rules |
| `ALLOCATION_EXCEEDS_TOTAL`, `FEATURE_NOT_AVAILABLE` | 422 | Budget rules |
| `NO_PURCHASED_ITEMS`, `TOTAL_REQUIRED`, `TOO_MANY_ITEMS`, `PRICE_REQUIRES_PURCHASE` | 422 | Grocery rules |
| `INVALID_RECURRENCE`, `NO_CHANGES`, `INVALID_TARGET`, `CONFIRMATION_MISMATCH`, `CONFIRM_HOUSEHOLD_DELETION`, `IMAGE_INVALID`, `PDF_INVALID`, `EXPORT_TOO_LARGE` | 422 | Other validation |
| `RATE_LIMITED` | 429 | Throttled; see `Retry-After` |
| `INTERNAL_ERROR` | 500 | Unexpected; quote `requestId` |
| `FEATURE_UNAVAILABLE` | 503 | Email, push, or similar not configured |
| `UPSTREAM_TIMEOUT` | 504 | A dependency timed out |

## 14. Consistency notes

- Endpoint IDs are used in tests and in the frontend client's function names (`EXP-02` becomes `createExpense`).
- The brief suggested flat paths such as `/api/v1/expenses`; this API nests household data under `/households/:householdId` so the guard always sees the household (`04-household-management.md`, workflow 16).
- Endpoints marked **(IK)** correspond to BR-IDEM-1 in `17-business-rules.md`.
- Pending decision before Phase 1 code starts: whether to generate an OpenAPI document from NestJS decorators and Zod schemas and publish it as the machine-readable twin of this file (recommended).
