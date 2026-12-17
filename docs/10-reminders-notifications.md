# 10. Reminders, Notifications, and Calendar

Covers reminder creation, the scheduler, notification delivery (in-app, browser push, optional email), retries, cancellation, the calendar feed, and every scheduled job in the system. Diagrams 45-49.

Tables: `reminders`, `reminder_occurrences`, `notifications`, `notification_deliveries`, `push_subscriptions`, `notification_preferences` in `12-database-design.md` (including the `locked_at` delivery claim column and the `data` column on notifications). Household-scoped endpoints are relative to `/api/v1/households/:householdId`; notification endpoints are per user.

## 1. Design summary

| Topic | Decision |
|---|---|
| Baseline channel | **In-app notifications are always created and always work.** Push and email are best-effort extras |
| Infrastructure | No queue broker. The database is the queue: rows plus `FOR UPDATE SKIP LOCKED` (see `02-system-architecture.md`) |
| Two kinds of reminders | **System reminders** derived from data (bills, recurring occurrences, maintenance, planned shopping lists) and **custom reminders** created by users |
| Keeping financial modules clean | The reminders module *reads* due items through exported query services. Utilities, expenses, maintenance, and groceries do not call it. A sync job reconciles reminders with the data (A29) |
| Duplicate prevention | Six independent layers (section 7). In-app delivery is exactly-once; external channels are at-least-once with collapse keys |
| Time | Reminders fire at 09:00 Asia/Karachi by default, stored as UTC `timestamptz` |
| Privacy | Push and email text omits amounts by default (A40) |
| Polling, not sockets | The client polls `GET /notifications/unread-count` every 60 s while visible and on focus. Server-sent events can be added later without schema changes |

New assumptions:

| # | Assumption |
|---|---|
| A38 | Recipients by type: utility bills, recurring expenses, rent, and staff salary go to OWNER and ADMIN; maintenance and grocery reminders go to all active members; custom reminders follow their audience |
| A39 | Default fire time 09:00 local. Offsets relative to the due date: bills `-lead`, `0`, `+1`; recurring, rent, and staff salary `-lead`, `0`; maintenance `-7`, `0`; grocery list `0`. `lead` is each user's `bill_lead_days` (default 3) |
| A40 | Push and email bodies omit monetary amounts (lock-screen privacy). In-app text may include them |
| A41 | Email notifications go only to verified email addresses, at most 20 per user per day |
| A42 | Delivery retry policy: up to 4 attempts at 1, 5, 30, and 120 minutes (with 10% jitter) |
| A43 | A reminder occurrence more than 48 hours overdue when picked up (for example after long downtime) is dropped as `CANCELLED` with `last_error = 'EXPIRED'`. Dashboards still show the underlying item |
| A44 | In the MVP a user cannot change the fire time of system reminders (only lead days, channels, and quiet hours) |

## 2. Reminder catalogue

| Type | Source | Created by | Fire offsets (A39) | Recipients (A38) | Cancelled when |
|---|---|---|---|---|---|
| `UTILITY_BILL_DUE` | Open bill | Sync job | `-lead`, `0`, `+1` | OWNER, ADMIN | Bill `PAID` or `VOID` |
| `RECURRING_EXPENSE` | `PLANNED` occurrence | Sync job | `-lead`, `0` | OWNER, ADMIN | Occurrence confirmed or skipped, rule paused or ended |
| `RENT` | Occurrence whose category `system_key` is `RENT` | Sync job | `-lead`, `0` | OWNER, ADMIN | As above |
| `STAFF_SALARY` | Occurrence whose category `system_key` is `DOMESTIC_STAFF` | Sync job | `-lead`, `0` | OWNER, ADMIN | As above |
| `MAINTENANCE` | `PENDING` task | Sync job | `-7`, `0` | All members | Task done or cancelled; due date edited (reconciled) |
| `GROCERY` | `OPEN` list with `planned_for` | Sync job | `0` | All members | List completed, archived, deleted |
| `CUSTOM` | User | API | One time or repeating | Audience | Cancelled or finished |

## 3. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET | `/reminders` | List custom reminders and upcoming system reminders (`from`, `to`, `type`) | Member |
| POST | `/reminders` | Create a custom reminder | Member |
| GET / PATCH | `/reminders/:id` | Read, edit (custom only) | Creator, ADMIN, OWNER |
| POST | `/reminders/:id/cancel` | Cancel a custom reminder | Creator, ADMIN, OWNER |
| GET | `/calendar?from&to` | Read-only calendar events, max 62 days | Member |
| GET | `/api/v1/notifications` | My notifications (`unread`, cursor). Only for households I am an active member of | User |
| GET | `/api/v1/notifications/unread-count` | Badge count (`householdId` optional) | User |
| POST | `/api/v1/notifications/:id/read`, `/read-all` | Mark read | User |
| GET | `/api/v1/push/public-key` | VAPID public key | User |
| POST / DELETE | `/api/v1/push-subscriptions[/:id]` | Register or remove a browser subscription | User |
| GET / PATCH | `/api/v1/users/me/notification-preferences/:householdId` | `pushEnabled`, `emailEnabled`, `billLeadDays` (1-14), quiet hours | User |

## 4. State diagrams

```mermaid
stateDiagram-v2
  direction LR
  [*] --> ACTIVE: reminder created
  ACTIVE --> COMPLETED: all occurrences done, or source resolved
  ACTIVE --> CANCELLED: user cancels, or owner removed
  COMPLETED --> [*]
  CANCELLED --> [*]
```

```mermaid
stateDiagram-v2
  direction LR
  [*] --> PENDING: occurrence created
  PENDING --> PROCESSING: claimed by runner
  PROCESSING --> DELIVERED: notifications created
  PROCESSING --> PENDING: stale claim reclaimed or error, attempts less than 5
  PROCESSING --> FAILED: attempts exhausted
  PENDING --> CANCELLED: source resolved or reminder cancelled or expired
  PROCESSING --> CANCELLED: source resolved
  DELIVERED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

---

## 5. Workflow: Reminder creation (Diagram 45)

| Item | Detail |
|---|---|
| **Business objective** | Make sure nothing due is forgotten, with minimal setup |
| **Actors** | Member (custom reminders); sync job (system reminders) |
| **Trigger** | "Add reminder", or the hourly sync |
| **Preconditions** | Custom: fewer than 50 active custom reminders per member |
| **Input data (custom)** | `title`, `body`, `fireAt` (local date and time), optional `recurrence { unit, every }`, `audience` (`HOUSEHOLD` or `MEMBER`), `targetMemberId` |
| **Validation (custom)** | Title 1-100, body up to 500. `fireAt` at least 1 minute ahead and within 2 years. Recurrence per maintenance rules (unit and every together; `every` bounded). `MEMBER` audience: MEMBER role can target only themselves; ADMIN and OWNER can target any active member |
| **Authorization** | Any member for custom reminders |

**Sync job (hourly, and at startup)**

For each household, for each source entity type, compute the **expected set of occurrences** from current data, then reconcile:

1. Load actionable entities (open bills, planned occurrences in the next 35 days, pending tasks, open lists with a planned date).
2. Ensure each has a system `reminders` row (insert if missing, keyed by `entity_type` and `entity_id`).
3. Expected occurrences = offsets from section 2 applied to the entity's date at 09:00 local, **future times only**. For bills, the `-lead` offsets are the distinct `bill_lead_days` values among current recipients.
4. `INSERT ... ON CONFLICT (reminder_id, scheduled_for) DO NOTHING` for missing ones. `PENDING` occurrences not in the expected set (due date edited, preference changed) become `CANCELLED`.
5. Reminders whose entity is no longer actionable are set `COMPLETED` and their `PENDING` occurrences `CANCELLED`.

Past times are never inserted: a bill entered after its lead time still appears on the dashboard, and only the remaining future offsets fire.

```mermaid
flowchart TD
  subgraph User["Custom reminder: API"]
    A["POST /reminders"] --> B{"Member?"}
    B -- No --> B1["401 or 404"]
    B -- Yes --> C{"Valid? title, fireAt in range,<br/>recurrence, audience and target"}
    C -- No --> C1["422 VALIDATION_ERROR"]
    C -- Yes --> D{"Under 50 active custom reminders?"}
    D -- No --> D1["409 REMINDER_LIMIT_REACHED"]
    D -- Yes --> E["BEGIN: INSERT reminders CUSTOM ACTIVE"]
    E --> F["INSERT reminder_occurrences for fire times<br/>within next 35 days"]
    F --> G["INSERT audit_logs, COMMIT"]
    G --> H["201 reminder with next fire time"]
  end

  subgraph Sync["System reminders: hourly sync job"]
    S1["Load actionable entities<br/>bills, occurrences, tasks, lists"] --> S2["Ensure reminders row per entity"]
    S2 --> S3["Compute expected occurrence times<br/>offsets, 09:00 local, future only"]
    S3 --> S4["INSERT missing occurrences<br/>ON CONFLICT DO NOTHING"]
    S4 --> S5["Cancel PENDING occurrences<br/>not in expected set"]
    S5 --> S6["Complete reminders whose entity<br/>is no longer actionable"]
  end
```

Recurring custom reminders also get their next occurrences from the same job (35-day horizon) so there is one generation path.

| Item | Detail |
|---|---|
| **API** | `POST /reminders`, `PATCH /reminders/:id`, `GET /reminders` |
| **DB operations** | INSERT `reminders`, `reminder_occurrences`, `audit_logs`; sync: SELECT entities, upsert reminders and occurrences |
| **Success** | `201` `{ id, type: "CUSTOM", title, nextFireAt, audience, status: "ACTIVE" }` |
| **Failures** | 401/404; 422; 409 limit; 500 |
| **Side effects** | Notifications at fire time |
| **Edge cases** | Sync runs twice or on two instances (unique key makes it idempotent). Bill due date edited (old occurrences cancelled, new ones inserted). Recipient changes their lead days (reconciled at the next sync, at most one hour later). A reminder created for a time less than a minute ahead is rejected, not silently dropped. Editing a recurring custom reminder regenerates future pending occurrences. Household in deletion (excluded) |
| **Business rules** | A38, A39, A44 |

---

## 6. Workflow: Scheduled reminder execution (Diagram 46)

| Item | Detail |
|---|---|
| **Business objective** | Fire each due occurrence exactly once, correctly targeted, even with restarts and multiple instances |
| **Actors** | Reminder runner (cron every minute, `Asia/Karachi`) |
| **Trigger** | Cron tick |
| **Preconditions** | Job lock acquired (`pg_try_advisory_lock`, so overlapping ticks skip) |
| **Input data** | Due occurrences |
| **Authorization** | System |

**Steps**

1. **Reclaim** stale claims: `PROCESSING` with `locked_at` older than 5 minutes return to `PENDING` with `attempts + 1`; those at 5 attempts become `FAILED`.
2. **Claim** a batch: `UPDATE reminder_occurrences SET status='PROCESSING', locked_at=now() WHERE id IN (SELECT id ... WHERE status='PENDING' AND scheduled_for <= now() AND next_attempt_at <= now() ORDER BY scheduled_for LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *`.
3. For each claimed occurrence, in its **own transaction**:
   - Drop it as `CANCELLED` (`EXPIRED`) if `scheduled_for` is more than 48 hours old (A43).
   - Load the reminder and **re-check the source** through the owning module's query service (bill still unpaid, occurrence still planned, task pending, list open). Not actionable: mark `CANCELLED` and complete the reminder.
   - Resolve recipients (section 2). For lead-time occurrences keep only recipients whose preference matches the offset; for due-day and overdue occurrences keep all recipients. Exclude members no longer `ACTIVE`.
   - Build the text from templates (English; titles and bodies carry no secrets).
   - `INSERT notifications ... ON CONFLICT (user_id, reminder_occurrence_id) DO NOTHING`; for each new notification create delivery rows (`IN_APP` already `SENT`; `PUSH` and `EMAIL` `PENDING` when the user's preferences, subscriptions, and quiet hours allow).
   - Mark the occurrence `DELIVERED`.
4. A failure in one occurrence returns it to `PENDING` (attempts + 1, small delay) and never blocks the others.

```mermaid
flowchart TD
  A["Cron tick every minute"] --> B{"Advisory lock acquired?"}
  B -- No --> B1["Skip: another tick is running"]
  B -- Yes --> C["Reclaim stale PROCESSING older than 5 min"]
  C --> D["Claim up to 50 due PENDING occurrences<br/>FOR UPDATE SKIP LOCKED, mark PROCESSING"]
  D --> E{"Any claimed?"}
  E -- No --> E1["Release lock, done"]
  E -- Yes --> F["For each occurrence: own transaction"]
  F --> G{"scheduled_for older than 48 h?"}
  G -- Yes --> G1["CANCELLED, EXPIRED"]
  G -- No --> H["Re-check source via owning module"]
  H --> I{"Source still actionable?"}
  I -- No --> I1["CANCELLED, complete reminder"]
  I -- Yes --> J["Resolve recipients and filter by offset,<br/>drop inactive members"]
  J --> K{"Any recipients?"}
  K -- No --> K1["DELIVERED with no notifications"]
  K -- Yes --> L["INSERT notifications<br/>ON CONFLICT user and occurrence DO NOTHING"]
  L --> M["INSERT notification_deliveries per channel<br/>IN_APP SENT, PUSH and EMAIL PENDING if allowed"]
  M --> N["Occurrence DELIVERED, COMMIT"]
  F -- "Error" --> O["ROLLBACK, back to PENDING<br/>attempts plus 1, or FAILED at 5"]
  N --> P["Next occurrence"]
  O --> P
```

| Item | Detail |
|---|---|
| **API** | None (job). Results appear via `GET /notifications` |
| **DB operations** | UPDATE claim; SELECT reminder and source; INSERT `notifications`, `notification_deliveries`; UPDATE occurrence |
| **Success** | Notification rows exist, occurrence `DELIVERED` |
| **Failures** | Transient DB error (retry next tick). Poison occurrence (fails five times, becomes `FAILED`, logged with the error) |
| **Side effects** | Unread counts rise; delivery runner picks up external deliveries |
| **Edge cases** | Server down for hours (backlog processed oldest first, 48-hour expiry rule). Two instances (SKIP LOCKED, plus the unique notification key). Crash after inserting notifications but before marking `DELIVERED` (reprocessing hits `ON CONFLICT DO NOTHING`, so no duplicates). Bill paid minutes before the reminder fires (source re-check cancels it). Clock change (all comparisons in UTC; Pakistan has no daylight saving now, but nothing depends on that). Household member removed between sync and fire (recipients resolved at fire time) |
| **Business rules** | A38, A39, A43; layered duplicate prevention in section 8 |

---

## 7. Workflows: Notification delivery and retry (Diagrams 47 and 48)

### 7.1 Notification delivery (Diagram 47)

| Item | Detail |
|---|---|
| **Business objective** | Get each notification to the user on the channels they chose, without blocking the app or leaking details |
| **Actors** | Delivery runner (every minute), push service, SMTP server |
| **Trigger** | `PENDING` deliveries whose `next_attempt_at` has passed |
| **Preconditions** | Delivery rows created by the reminder runner, budget alerts, or other `NotificationsService.notify()` callers |
| **Input data** | Delivery, notification, user preferences, subscriptions |
| **Validation** | Channel enabled for the user and household; quiet hours; push subscription active; email verified and under the daily cap (A41); notification not older than 24 hours |
| **Authorization** | System |

**Claiming.** `UPDATE notification_deliveries SET locked_at = now() WHERE id IN (SELECT id ... WHERE status='PENDING' AND next_attempt_at <= now() AND (locked_at IS NULL OR locked_at < now() - interval '5 minutes') ORDER BY next_attempt_at LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *`. External calls happen **outside** any open transaction.

**Push.** Payload `{ title, body, url, notificationId }` with no amounts (A40), sent with the `web-push` library and VAPID keys, `TTL` 24 hours, `Urgency: normal`, and `Topic` set to a short hash of the notification id so a re-send replaces rather than stacks. The service worker uses the notification id as the `tag`. A user with several devices has several subscriptions; the delivery is `SENT` when at least one succeeds. iOS delivers web push only to a PWA installed to the home screen; the app explains this in notification settings.

**Email.** Plain text and simple HTML, generic subject ("GharManager reminder"), a deep link, and an unsubscribe link that turns off email for that household. Sent via the `MailService` interface (SMTP).

```mermaid
flowchart TD
  A["Delivery runner tick"] --> B["Claim up to 50 due deliveries<br/>SKIP LOCKED, set locked_at"]
  B --> C["For each delivery"]
  C --> D{"Notification older than 24 h?"}
  D -- Yes --> D1["SKIPPED: STALE"]
  D -- No --> E{"Channel allowed?<br/>preference on, quiet hours,<br/>subscription active, email verified"}
  E -- "Quiet hours" --> E1["Reschedule next_attempt_at<br/>to end of quiet hours, no attempt used"]
  E -- "Not allowed" --> E2["SKIPPED with reason"]
  E -- Allowed --> F{"Channel"}
  F -- PUSH --> G["web-push to each active subscription<br/>timeout 10 s"]
  F -- EMAIL --> H["Send via SMTP, timeout 15 s"]
  G --> I{"Result"}
  H --> I
  I -- "At least one success" --> J["SENT, sent_at"]
  I -- "404 or 410 on subscription" --> K["Revoke that subscription<br/>if none left: SKIPPED NO_SUBSCRIPTION"]
  I -- "Transient: 429, 5xx, timeout" --> L["Retry flow: Diagram 48"]
  I -- "Permanent: 400, 413, bad address" --> M["FAILED, last_error"]
```

### 7.2 Retry and failure handling (Diagram 48)

| Item | Detail |
|---|---|
| **Business objective** | Recover from temporary outages without spamming or retrying forever |
| **Actors** | Delivery runner |
| **Trigger** | Transient delivery error |
| **Policy (A42)** | Attempts at 1, 5, 30, 120 minutes after each failure (+/- 10% jitter); after the fourth failed retry the delivery is `FAILED`. Permanent errors skip retries. Deliveries older than 24 hours are `SKIPPED` rather than sent late |
| **Circuit breaker** | After 5 consecutive email failures, the email channel pauses for 10 minutes (rescheduling, without using attempts) to protect the SMTP account |

```mermaid
stateDiagram-v2
  [*] --> PENDING: delivery created
  PENDING --> SENT: success
  PENDING --> PENDING: transient failure, attempts below 5, next_attempt_at backoff
  PENDING --> FAILED: permanent error or attempts exhausted
  PENDING --> SKIPPED: stale, channel off, no subscription
  SENT --> [*]
  FAILED --> [*]
  SKIPPED --> [*]
```

```mermaid
flowchart TD
  A["Delivery attempt fails"] --> B{"Error class"}
  B -- Permanent --> C["FAILED, store last_error"]
  B -- Transient --> D["attempts = attempts + 1"]
  D --> E{"attempts above 4?"}
  E -- Yes --> C
  E -- No --> F["next_attempt_at = now + backoff<br/>1, 5, 30, 120 min with jitter"]
  F --> G{"Notification will be older than 24 h<br/>at that time?"}
  G -- Yes --> H["SKIPPED: STALE"]
  G -- No --> I["Stay PENDING, release lock"]
  C --> J["Log and metric: delivery_failed"]
  H --> J
```

| Item | Detail |
|---|---|
| **API** | None. `GET /notifications` always shows the item because the in-app notification exists regardless of external results |
| **DB operations** | UPDATE `notification_deliveries` (status, attempts, `next_attempt_at`, `last_error`, `sent_at`, `locked_at`); UPDATE `push_subscriptions` (revocation, `last_success_at`) |
| **Success** | `SENT` on any attempt |
| **Failures** | `FAILED` rows are kept 90 days for diagnostics; a daily count above a threshold is logged at warning level |
| **Side effects** | Revoked subscriptions stop future push attempts. The UI shows "Browser notifications off" when none remain |
| **Edge cases** | Crash after the push is sent but before `SENT` is stored (the retry re-sends; the `Topic` and `tag` collapse it on the device, so at-least-once is invisible in practice). Push provider outage (backoff, then stale-skip, in-app unaffected). User disables a channel while retries are pending (re-checked on every attempt). Email daily cap reached (`SKIPPED`, `DAILY_CAP`). Wrong VAPID configuration (startup validation logs and disables push rather than failing the app) |
| **Business rules** | A40, A41, A42 |

---

## 8. Workflow: Reminder cancellation (Diagram 49)

| Item | Detail |
|---|---|
| **Business objective** | Stop reminders that are no longer useful (bill paid, task done, user changed their mind) without ever deleting history |
| **Actors** | User; system |
| **Trigger** | User cancels; source entity resolved; member removed; household deleted |
| **Authorization** | Custom reminder: creator, ADMIN, OWNER. System reminders cannot be cancelled by users (they disappear when resolved) |

```mermaid
flowchart TD
  subgraph U["User cancels custom reminder"]
    A["POST /reminders/:id/cancel"] --> B{"Creator, ADMIN or OWNER<br/>and type CUSTOM?"}
    B -- No --> B1["403, or 409 SYSTEM_REMINDER"]
    B -- Yes --> C["BEGIN: reminder CANCELLED<br/>PENDING occurrences CANCELLED"]
    C --> D["INSERT audit_logs, COMMIT, 200"]
  end

  subgraph S["Source resolved: system reminders"]
    E["Bill paid or voided,<br/>occurrence confirmed or skipped,<br/>task done or cancelled,<br/>list completed or archived"] --> F{"How is it noticed?"}
    F -- "Lazily at fire time" --> G["Runner re-checks the source<br/>and cancels the occurrence"]
    F -- "Eagerly within the hour" --> H["Sync marks reminder COMPLETED<br/>and cancels PENDING occurrences"]
  end

  subgraph M["Membership and tenancy"]
    I["Member removed or leaves"] --> J["Same transaction as removal:<br/>cancel personal MEMBER-audience reminders"]
    K["Household deleted"] --> L["Excluded from sync and runner;<br/>purged with the household"]
  end
```

Already delivered notifications are never deleted by cancellation. They stay in the inbox until the retention job removes them after 90 days.

| Item | Detail |
|---|---|
| **API** | `POST /reminders/:id/cancel` |
| **DB operations** | UPDATE `reminders`, `reminder_occurrences`; INSERT `audit_logs` |
| **Success** | `200` reminder with `status: "CANCELLED"` |
| **Failures** | 403; 404; 409 `SYSTEM_REMINDER`; 409 `ALREADY_CANCELLED` (treated as success by the UI) |
| **Side effects** | No future notifications. Past ones remain |
| **Edge cases** | Cancel racing with the runner claiming the occurrence (the runner's source re-check sees the cancelled reminder and cancels the occurrence; at worst one notification already created is kept, which is correct because it was already due). Cancel of a one-off reminder after it fired (no-op, 409). Recurring custom reminder cancelled mid-series (all future occurrences cancelled) |
| **Business rules** | Delivered history is immutable |

---

## 9. Calendar

`GET /calendar?from&to` (maximum 62 days) returns a read-only list assembled from the owning modules' query services (the reminders module reads them; nothing writes through the calendar):

| Event type | Source | Date | Shown when | Link |
|---|---|---|---|---|
| `BILL_DUE` | `utility_bills` | `due_date` | `OPEN` or `PARTIALLY_PAID` (overdue ones flagged) | Bill detail |
| `RECURRING_PLANNED` | `recurring_occurrences` | `scheduled_date` | `PLANNED` | Confirm dialog |
| `MAINTENANCE_DUE` | `maintenance_tasks` | `due_date` | `PENDING` | Task detail |
| `SHOPPING_PLANNED` | `shopping_lists` | `planned_for` | `OPEN` | List |
| `REMINDER` | `reminders` and occurrences | `scheduled_for` local date | Custom reminders `PENDING` | Reminder |

Each event: `{ date, type, title, entityType, entityId, amount (when applicable), status, isOverdue }`. Amounts are included in the calendar response (it is an authenticated in-app view, unlike push text). Events respect the same visibility as the owning modules (all household members can see all of them).

## 10. Duplicate prevention: the six layers

| # | Layer | Prevents |
|---|---|---|
| 1 | `UNIQUE (reminder_id, scheduled_for)` | Duplicate occurrences from repeated or concurrent sync runs |
| 2 | Claim with `FOR UPDATE SKIP LOCKED` plus `PROCESSING` state and stale reclaim | Two runners processing the same occurrence |
| 3 | `UNIQUE (user_id, reminder_occurrence_id)` on `notifications`, inserted with `ON CONFLICT DO NOTHING` | Duplicate notifications after crash and reprocessing |
| 4 | `UNIQUE (notification_id, channel)` on `notification_deliveries` | Duplicate delivery rows |
| 5 | `UNIQUE (user_id, dedupe_key)` on `notifications` | Duplicate non-reminder alerts such as budget thresholds |
| 6 | Push `Topic` and service-worker `tag` | Visible duplicates on a device if an at-least-once resend happens |

Guarantee: **in-app notifications are exactly-once per occurrence and recipient; push and email are at-least-once, collapsed on device for push.** A resent email after a crash at the worst window is possible but rare, and the delivery row's state makes it traceable.

## 11. Scheduled jobs (all jobs in the system)

All jobs use `@nestjs/schedule` with `timeZone: 'Asia/Karachi'`, take a Postgres advisory lock so overlapping runs skip, log start, duration, and counts, and are idempotent.

| Job | Schedule | Does | Document |
|---|---|---|---|
| Reminder runner | Every minute | Claim and process due occurrences | This document |
| Delivery runner | Every minute | Send push and email, retries | This document |
| Reminder sync | Hourly, and at startup | Reconcile system reminders and custom recurrences | This document |
| Recurring generation and auto-confirm | Daily 00:10 | Generate occurrences, auto-confirm | `05-expense-management.md` |
| Monthly budget copy | Daily 00:05 (acts when the month has no budget) | Create the month's budget | `07-budget-management.md` |
| Budget alert safety net | Hourly | Re-evaluate budgets with recent expense changes | `07-budget-management.md` |
| Invitation expiry tidy | Daily 02:00 | Mark expired invitations | `04-household-management.md` |
| Integrity checks | Daily 02:30 | Run SQL checks, alert on findings | `12-database-design.md` |
| Cleanup | Daily 03:00 | Delete expired sessions, tokens, idempotency keys, old notifications, occurrences, failed deliveries; purge deleted attachments and households past retention | `15-security-reliability.md` |
| Backup | Daily 01:30 (separate container) | `pg_dump`, uploads sync | `02-system-architecture.md` |

## 12. Tests required

- Sync idempotency (run twice, twice concurrently): one occurrence per expected time.
- Reconciliation: bill due date edited, bill paid, lead preference changed, recipients added and removed.
- Runner: concurrent runners produce exactly one notification per recipient; crash simulation between insert and `DELIVERED`; stale claim reclaim; 48-hour expiry; source re-check cancellation.
- Delivery: backoff schedule, permanent versus transient classification, 410 revokes the subscription, quiet hours reschedule without consuming attempts, stale skip, circuit breaker.
- Recipients: type-based rules, removed members excluded, lead-day filtering.
- Notification listing hides notifications of households the user no longer belongs to.
- Cross-household access returns 404 on every household-scoped endpoint.
