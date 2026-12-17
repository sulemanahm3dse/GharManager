# 04. Household Management

Covers households, members, roles, invitations, removal, ownership transfer, and role-based authorization. Diagrams 11-16.

## 1. Concepts and design decisions

| Concept | Decision |
|---|---|
| Household | The tenancy boundary. Every household-scoped row carries `household_id` |
| Membership | A user can belong to many households (max 10, assumption A12). One `household_members` row per (household, user) |
| Roles | `OWNER` (exactly one per household), `ADMIN`, `MEMBER` |
| Membership status | `ACTIVE`, `LEFT`, `REMOVED`. Rows are never deleted, because expenses and audit entries reference members |
| Invitations | Token-based, link-first (works over WhatsApp), optionally bound to an email |
| Ownership | Exactly one active OWNER, enforced by a partial unique index |
| Household deletion | Owner only; defined in `15-security-reliability.md` (workflow 56) |

### New assumptions introduced here

| # | Assumption |
|---|---|
| A13 | OWNER can invite ADMIN or MEMBER. ADMIN can invite only MEMBER. MEMBER cannot invite |
| A14 | Ownership transfer is immediate (no acceptance step), requires password re-entry, and notifies the new owner. If you prefer a two-step acceptance, say so, since it adds a `pending_ownership_transfers` table |
| A16 | A household holds at most 20 active members |
| A17 | A removed or departed member who rejoins reuses their old membership row (history stays attached to one identity) |

## 2. Role permission matrix (core of Diagram 16)

`own` means records the user created. Module-specific rules are repeated in each module's document.

| Capability | OWNER | ADMIN | MEMBER |
|---|:-:|:-:|:-:|
| View household data (all modules) | Yes | Yes | Yes |
| Create expenses, bills, payments, shopping items | Yes | Yes | Yes |
| Edit expenses | All | All | Own only (D5) |
| Void expenses and payments | Yes | Yes | No (D5) |
| Manage categories, payment methods, utility providers | Yes | Yes | No |
| Manage budgets | Yes | Yes | No |
| Manage utility accounts | Yes | Yes | No |
| Record bills and payments | Yes | Yes | Yes |
| Export household reports | Yes | Yes | Yes |
| Invite members | ADMIN or MEMBER | MEMBER only | No |
| Revoke invitations | All | Own and MEMBER invites | No |
| Remove members | ADMIN or MEMBER | MEMBER only | No |
| Change a member's role | Yes (between ADMIN and MEMBER) | No | No |
| Leave household | No (must transfer first) | Yes | Yes |
| Edit household name and settings | Yes | Yes (except currency and timezone, which are fixed in MVP) | No |
| Transfer ownership | Yes | No | No |
| Delete household | Yes | No | No |

## 3. Data model for this module

| Table | Purpose | Key columns |
|---|---|---|
| `households` | The tenancy root | `id`, `name`, `currency` default `PKR`, `timezone` default `Asia/Karachi`, `created_by`, `created_at`, `deleted_at` null |
| `household_members` | Membership and role | `id`, `household_id` FK, `user_id` FK, `role`, `status`, `display_name` null, `joined_at`, `removed_at` null, `removed_by` null |
| `invitations` | Pending and historical invites | `id`, `household_id` FK, `invited_by` FK (member), `role`, `email` null, `token_hash` (unique), `max_uses` default 1, `use_count` default 0, `status`, `expires_at`, `created_at`, `accepted_by` null, `accepted_at` null |
| `audit_logs` | Append-only history | `id`, `household_id` null, `actor_user_id`, `action`, `entity_type`, `entity_id`, `before` jsonb, `after` jsonb, `created_at` |

Key constraints:

```sql
-- Exactly one active owner per household
CREATE UNIQUE INDEX uq_household_one_owner
  ON household_members (household_id)
  WHERE role = 'OWNER' AND status = 'ACTIVE';

-- One membership row per user per household
ALTER TABLE household_members
  ADD CONSTRAINT uq_household_user UNIQUE (household_id, user_id);
```

## 4. Membership lifecycle

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: create household, or accept invitation
  ACTIVE --> LEFT: member leaves
  ACTIVE --> REMOVED: removed by OWNER or ADMIN
  LEFT --> ACTIVE: accepts a new invitation
  REMOVED --> ACTIVE: accepts a new invitation
  ACTIVE --> ACTIVE: role change or ownership transfer
```

---

## 5. Workflow: Household creation (Diagram 11)

| Item | Detail |
|---|---|
| **Business objective** | Create a household with sensible Pakistani defaults, ready to use immediately |
| **Actors** | Authenticated user |
| **Trigger** | Onboarding "Create household" or "Add another household" |
| **Preconditions** | Logged in. Owns fewer than 5 households and belongs to fewer than 10 |
| **Input data** | `name`; optional `membersCount` hint for onboarding copy |
| **Validation** | `name` 2-60 chars, trimmed |
| **Authorization** | Any authenticated user |

**Steps**

1. Check ownership and membership limits.
2. In **one transaction**: INSERT `households`; INSERT `household_members` (OWNER, ACTIVE); seed default expense categories and payment methods (copied as household-owned rows so they can be renamed or hidden); seed utility provider suggestions as lookup references.
3. Audit entry. Return the household.
4. Client stores it as the active household and shows the dashboard with onboarding hints (set a monthly budget, add a utility account).

```mermaid
flowchart TD
  A["User submits household name"] --> B{"Authenticated?"}
  B -- No --> B1["401"]
  B -- Yes --> C{"Name valid?"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Owned households < 5<br/>and memberships < 10?"}
  D -- No --> D1["409 HOUSEHOLD_LIMIT_REACHED"]
  D -- Yes --> E["BEGIN transaction"]
  E --> F["INSERT households<br/>currency PKR, tz Asia/Karachi"]
  F --> G["INSERT household_members<br/>role OWNER, status ACTIVE"]
  G --> H["INSERT default expense_categories<br/>and payment_methods"]
  H --> I["INSERT audit_logs"]
  I --> J{"All succeeded?"}
  J -- No --> J1["ROLLBACK, 500<br/>nothing created"]
  J -- Yes --> K["COMMIT"]
  K --> L["201 household + role OWNER"]
  L --> M["Client sets active household,<br/>shows onboarding checklist"]
```

| Item | Detail |
|---|---|
| **API** | `POST /api/v1/households` |
| **DB operations** | As above, all in one transaction; the limits check uses counts inside the same transaction |
| **Success** | `201` `{ id, name, currency, timezone, role: "OWNER" }` |
| **Failures** | 401; 422; 409 `HOUSEHOLD_LIMIT_REACHED`; 500 (full rollback) |
| **Side effects** | Seeded categories and payment methods; audit entry |
| **Edge cases** | Double submit (idempotency key returns the first result). Two households with the same name are allowed (names are labels, not identifiers). Seeding partially fails (whole transaction rolls back, no empty household remains) |
| **Business rules** | Creator is always OWNER. Currency and timezone are fixed to PKR and Asia/Karachi in MVP |

---

## 6. Workflow: Household invitation (Diagram 12)

| Item | Detail |
|---|---|
| **Business objective** | Bring family members into a household without requiring email infrastructure |
| **Actors** | Inviter (OWNER or ADMIN), invitee, API, optional mail service |
| **Trigger** | "Invite member" |
| **Preconditions** | Inviter is an active member with invite rights; household below 20 members |
| **Input data** | `role` (ADMIN or MEMBER), optional `email`, optional `maxUses` (OWNER only, 1-10, default 1) |
| **Validation** | Role allowed by A13. `email` valid if present. Household member count plus pending single-use invites must not exceed the limit. Max 20 pending invitations per household |
| **Authorization** | `HouseholdGuard`, role OWNER or ADMIN, plus the role-grant rule |

**Steps**

1. Verify the inviter's role may grant the requested role.
2. Generate token: 32 random bytes, base64url. Store only the SHA-256 hash.
3. INSERT `invitations` (status `PENDING`, expires in 7 days).
4. Return the **full link once** (`https://<host>/invite/<token>`). The token is not retrievable later; the UI offers "regenerate" (revokes the old one and creates a new one).
5. If an `email` was given and SMTP is configured, send the email. Otherwise the UI offers Copy link and Share via WhatsApp.

```mermaid
flowchart TD
  A["Inviter opens Invite member"] --> B{"Role OWNER or ADMIN?"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"May grant requested role?<br/>ADMIN can only invite MEMBER"}
  C -- No --> C1["403 ROLE_GRANT_NOT_ALLOWED"]
  C -- Yes --> D{"Members + pending invites<br/>under limit?"}
  D -- No --> D1["409 MEMBER_LIMIT_REACHED"]
  D -- Yes --> E{"Email provided and<br/>already an active member?"}
  E -- Yes --> E1["409 ALREADY_MEMBER"]
  E -- No --> F["Generate token, store SHA-256 hash"]
  F --> G["INSERT invitations<br/>PENDING, expires +7 days"]
  G --> H["INSERT audit_logs INVITATION_CREATED"]
  H --> I["201: return link once"]
  I --> J{"Email provided and<br/>SMTP configured?"}
  J -- Yes --> K["Send invitation email"]
  J -- No --> L["UI: Copy link or Share via WhatsApp"]
  K --> L
```

| Item | Detail |
|---|---|
| **API** | `POST /households/:householdId/invitations`, `GET /households/:householdId/invitations`, `DELETE /households/:householdId/invitations/:invitationId` (revoke) |
| **DB operations** | INSERT `invitations`; INSERT `audit_logs`. Revoke: UPDATE status to `REVOKED` |
| **Success** | `201` `{ id, role, expiresAt, link }` (link only in this response) |
| **Failures** | 403; 409 limits or already member; 422 validation; mail failure does not fail the request (UI still shows the link) |
| **Side effects** | Optional email; audit entry |
| **Edge cases** | Link leaked in a group chat: single-use by default, so the first accepter consumes it; revoke is instant. Inviter loses their role before acceptance (invitation stays valid but the granted role is **re-capped at accept time** to what the inviter's current role may grant, and an inviter who was removed has their pending invitations revoked) |
| **Business rules** | Never store plaintext tokens. OWNER role can never be granted by invitation |

---

## 7. Workflow: Invitation acceptance and expiration (Diagram 13)

| Item | Detail |
|---|---|
| **Business objective** | Join a household safely, exactly once per use, with expired or used links failing cleanly |
| **Actors** | Invitee, API |
| **Trigger** | Invitee opens `/invite/:token` |
| **Preconditions** | Invitee has an account, or creates one on the way |
| **Input data** | Token from the URL |
| **Validation** | Token format; invitation exists, is `PENDING`, not expired, `use_count < max_uses`; if the invitation has an `email`, the accepter's email must match |
| **Authorization** | Authenticated user (unauthenticated visitors are sent to login or register and returned here) |

**Steps**

1. `GET /invitations/preview?token=...` (public, rate limited): returns household name, inviter name, role, expiry. No member data. An invalid, used, or expired token returns the same generic `INVITATION_INVALID` to avoid probing, with a specific hint only when authenticated.
2. If not logged in, store the token in `sessionStorage`, redirect to login or register, then return.
3. `POST /invitations/accept` with the token. In **one transaction**:
   - Hash token; `UPDATE invitations SET use_count = use_count + 1, status = CASE WHEN use_count + 1 >= max_uses THEN 'ACCEPTED' ELSE status END ... WHERE token_hash = $1 AND status = 'PENDING' AND expires_at > now() AND use_count < max_uses RETURNING *`. Zero rows means invalid, used, or expired, and the transaction aborts. This single conditional UPDATE makes concurrent accepts safe.
   - Check the user is below the membership limit and the household is below 20 members.
   - If a membership row exists with status LEFT or REMOVED, reactivate it (A17). If ACTIVE, abort with `ALREADY_MEMBER` (without consuming the invitation).
   - INSERT or UPDATE `household_members` with the role capped per the inviter's current rights.
   - Audit `MEMBER_JOINED`.
4. Return the household. Notify the inviter (in-app).

An expired invitation is evaluated at read time (`expires_at <= now()`), and a daily job sets `status = 'EXPIRED'` for tidiness. The system never relies on that job for correctness.

```mermaid
stateDiagram-v2
  [*] --> PENDING: created
  PENDING --> ACCEPTED: used up, use_count reaches max_uses
  PENDING --> EXPIRED: expires_at passes
  PENDING --> REVOKED: inviter or OWNER revokes
  PENDING --> REVOKED: inviter removed from household
  ACCEPTED --> [*]
  EXPIRED --> [*]
  REVOKED --> [*]
```

```mermaid
flowchart TD
  A["Invitee opens /invite/token"] --> B["GET preview"]
  B --> C{"Token valid, pending,<br/>not expired?"}
  C -- No --> C1["Show: link invalid or expired,<br/>ask inviter for a new link"]
  C -- Yes --> D{"Logged in?"}
  D -- No --> D1["Keep token in sessionStorage<br/>login or register, then return"]
  D1 --> E
  D -- Yes --> E["User taps Join household"]
  E --> F["POST /invitations/accept"]
  F --> G["BEGIN transaction"]
  G --> H["Conditional UPDATE invitations<br/>WHERE PENDING and not expired and uses left"]
  H --> I{"Row updated?"}
  I -- No --> I1["ROLLBACK: 410 INVITATION_INVALID"]
  I -- Yes --> J{"Email bound and<br/>mismatch?"}
  J -- Yes --> J1["ROLLBACK: 403 INVITATION_EMAIL_MISMATCH"]
  J -- No --> K{"Already ACTIVE member?"}
  K -- Yes --> K1["ROLLBACK: 409 ALREADY_MEMBER<br/>invitation not consumed"]
  K -- No --> L{"Member limits OK?"}
  L -- No --> L1["ROLLBACK: 409 MEMBER_LIMIT_REACHED"]
  L -- Yes --> M["INSERT or reactivate household_members<br/>role capped by inviter rights"]
  M --> N["INSERT audit_logs MEMBER_JOINED"]
  N --> O["COMMIT"]
  O --> P["Notify inviter in-app"]
  P --> Q["200: household, role"]
```

| Item | Detail |
|---|---|
| **API** | `GET /invitations/preview?token=...`, `POST /invitations/accept` |
| **DB operations** | Conditional UPDATE `invitations`; INSERT/UPDATE `household_members`; INSERT `audit_logs`; INSERT `notifications` |
| **Success** | `200` `{ household: { id, name }, role }` |
| **Failures** | 410 invalid/expired/used; 403 email mismatch; 409 already member or limits; 429 |
| **Side effects** | Membership created; inviter notified; link consumed |
| **Edge cases** | Two people open a single-use link at once (one wins, the other gets 410). Invitee already a member (409, link not burned). Invitee was previously removed (re-activation; the owner may have intended otherwise, so removal events are visible in the audit log). Network failure after commit (retry returns `ALREADY_MEMBER`, and the client treats that as success and loads the household) |
| **Business rules** | Single-use by default; 7-day expiry; role capped at accept time; token never stored in plaintext |

---

## 8. Workflow: Member removal and leaving (Diagram 14)

| Item | Detail |
|---|---|
| **Business objective** | Remove access promptly while preserving financial history |
| **Actors** | OWNER or ADMIN (remove), any non-owner member (leave) |
| **Trigger** | "Remove member" or "Leave household" |
| **Preconditions** | Target is an ACTIVE member |
| **Input data** | `memberId` (the membership id) |
| **Validation** | Target exists in this household; target is not the OWNER |
| **Authorization** | OWNER may remove ADMIN or MEMBER. ADMIN may remove MEMBER only. Anyone except OWNER may remove themselves (leave). Cannot remove yourself via the remove endpoint, which uses leave instead |

**Steps**

1. Load the target membership within the household (404 if not found).
2. Check actor-versus-target rules.
3. In one transaction: UPDATE membership `status = REMOVED` (or `LEFT`), set `removed_at`, `removed_by`; revoke pending invitations created by the target; mark the target's pending reminders for this household as `CANCELLED` where they are personal reminders; audit.
4. Existing records stay: expenses keep `created_by_member_id` and `paid_by_member_id`, displayed as "Former member" with their stored `display_name`.
5. The removed user's next request to this household returns 404 (the guard looks up an ACTIVE membership). Their other households and session are untouched.
6. In-app notification to the removed user if they next log in; owner is notified on leave.

```mermaid
flowchart TD
  A["Actor requests removal or leave"] --> B{"Target membership<br/>ACTIVE in this household?"}
  B -- No --> B1["404 NOT_FOUND"]
  B -- Yes --> C{"Target is OWNER?"}
  C -- Yes --> C1["409 OWNER_CANNOT_LEAVE<br/>transfer ownership first"]
  C -- No --> D{"Actor is target?"}
  D -- Yes --> E["Leave path: status LEFT"]
  D -- No --> F{"Actor OWNER, or ADMIN<br/>removing a MEMBER?"}
  F -- No --> F1["403 FORBIDDEN"]
  F -- Yes --> G["Remove path: status REMOVED"]
  E --> H["BEGIN transaction"]
  G --> H
  H --> I["UPDATE household_members<br/>status, removed_at, removed_by"]
  I --> J["UPDATE invitations<br/>revoke pending ones created by target"]
  J --> K["UPDATE reminders<br/>cancel target's personal reminders"]
  K --> L["INSERT audit_logs"]
  L --> M["COMMIT"]
  M --> N["Notify OWNER on leave,<br/>removed user on next login"]
  N --> O["204 No Content"]
```

| Item | Detail |
|---|---|
| **API** | `DELETE /households/:householdId/members/:memberId` (remove), `POST /households/:householdId/members/me/leave` |
| **DB operations** | UPDATE `household_members`, `invitations`, `reminders`; INSERT `audit_logs`, `notifications` |
| **Success** | `204` |
| **Failures** | 404; 403; 409 `OWNER_CANNOT_LEAVE`; 409 `LAST_MEMBER` (the owner is alone, so offer household deletion instead) |
| **Side effects** | Access lost immediately; invitations revoked; history retained |
| **Edge cases** | Removing a member who is mid-request (their in-flight write may complete, as the guard checked before removal; acceptable). Removing the only ADMIN is allowed. A removed member's data export remains their right (requested before removal; covered in `15-security-reliability.md`, workflow 54). Member removed twice (second call returns 404) |
| **Business rules** | History is never deleted on removal. Records referencing the member remain attributed |

---

## 9. Workflow: Ownership transfer (Diagram 15)

| Item | Detail |
|---|---|
| **Business objective** | Hand over control safely so a household is never ownerless or doubly owned |
| **Actors** | Current OWNER, target member |
| **Trigger** | "Transfer ownership" in household settings |
| **Preconditions** | Target is an ACTIVE member other than the current owner |
| **Input data** | `targetMemberId`, `password` (re-authentication) |
| **Validation** | Target active in this household; password correct |
| **Authorization** | OWNER only; `REAUTH_REQUIRED` if the password is missing or wrong |

**Steps**

1. Verify the password (counted against login rate limits).
2. Lock both membership rows with `SELECT ... FOR UPDATE`, ordered by id to avoid deadlocks.
3. Revalidate both are still ACTIVE and the actor is still OWNER.
4. **Demote first, then promote**, because the partial unique index is checked per statement: set current owner to `ADMIN`, then set the target to `OWNER`.
5. Audit with before and after roles. Notify the new owner (in-app, plus email if configured) and the previous owner.

```mermaid
flowchart TD
  A["Owner chooses target member<br/>and enters password"] --> B{"Actor is OWNER?"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"Password correct?"}
  C -- No --> C1["403 REAUTH_REQUIRED"]
  C -- Yes --> D{"Target ACTIVE,<br/>not the actor?"}
  D -- No --> D1["422 INVALID_TARGET"]
  D -- Yes --> E["BEGIN transaction"]
  E --> F["SELECT both memberships FOR UPDATE<br/>ordered by id"]
  F --> G{"Roles and statuses<br/>unchanged?"}
  G -- No --> G1["ROLLBACK: 409 CONFLICT, retry"]
  G -- Yes --> H["UPDATE current owner to ADMIN"]
  H --> I["UPDATE target to OWNER"]
  I --> J{"Unique owner index OK?"}
  J -- No --> J1["ROLLBACK: 500 INTEGRITY_ERROR"]
  J -- Yes --> K["INSERT audit_logs OWNERSHIP_TRANSFERRED"]
  K --> L["COMMIT"]
  L --> M["Notify both parties"]
  M --> N["200: new roles"]
```

| Item | Detail |
|---|---|
| **API** | `POST /households/:householdId/transfer-ownership` |
| **DB operations** | SELECT FOR UPDATE, two UPDATEs, INSERT audit and notifications, in one transaction |
| **Success** | `200` `{ previousOwner: { memberId, role: "ADMIN" }, newOwner: { memberId, role: "OWNER" } }` |
| **Failures** | 403; 422; 409 concurrent change; 429 on repeated wrong passwords |
| **Side effects** | Previous owner becomes ADMIN; notifications; audit entry |
| **Edge cases** | Two transfers at once (second sees changed roles and fails). Target removed in the meantime (revalidation fails). Owner's session hijacked (re-authentication blocks silent transfer). Previous owner can leave afterwards (they are now ADMIN) |
| **Business rules** | Exactly one OWNER at all times. The household can never be left without an owner: the previous owner cannot leave before transfer |

---

## 10. Workflow: Role-based authorization (Diagram 16)

| Item | Detail |
|---|---|
| **Business objective** | Guarantee data isolation between households and enforce role limits on every request |
| **Actors** | Any authenticated user, guards, services |
| **Trigger** | Every request to a household-scoped endpoint |
| **Preconditions** | Valid access token |
| **Input data** | `:householdId` from the route, endpoint role metadata, resource IDs |
| **Validation** | `householdId` is a UUID |
| **Authorization** | This workflow *is* the authorization model |

**Steps**

1. `JwtAuthGuard` validates the token and loads `userId`.
2. `HouseholdGuard` queries `household_members WHERE household_id = :id AND user_id = :userId AND status = 'ACTIVE'` and checks the household is not deleted. No membership means 404.
3. `RolesGuard` compares the membership role with the `@Roles()` decorator on the endpoint.
4. The controller passes `{ userId, memberId, householdId, role }` from the request context to the service.
5. The service applies **resource-level rules** (e.g. MEMBER may edit only own expenses) and includes `householdId` in every query.
6. Denials are audited when they look suspicious (repeated cross-household attempts).

```mermaid
flowchart TD
  A["Request to /households/:householdId/..."] --> B{"Valid access token?"}
  B -- No --> B1["401 UNAUTHENTICATED"]
  B -- Yes --> C{"Active membership in<br/>this household?"}
  C -- No --> C1["404 NOT_FOUND<br/>existence not revealed"]
  C -- Yes --> D{"Household not deleted?"}
  D -- No --> D1["404 NOT_FOUND"]
  D -- Yes --> E{"Role satisfies endpoint<br/>requirement?"}
  E -- No --> E1["403 FORBIDDEN"]
  E -- Yes --> F["Controller passes context:<br/>userId, memberId, householdId, role"]
  F --> G{"Resource-level rule?<br/>e.g. MEMBER edits own only"}
  G -- Denied --> G1["403 FORBIDDEN"]
  G -- Allowed --> H["Query with<br/>WHERE id AND household_id"]
  H --> I{"Row found?"}
  I -- No --> I1["404 NOT_FOUND<br/>including other households' IDs"]
  I -- Yes --> J["Perform operation,<br/>write audit if financial"]
```

| Item | Detail |
|---|---|
| **API** | Applies to all `/households/:householdId/*` routes and to all module routes (see note below) |
| **DB operations** | One membership lookup per request (indexed by `household_id, user_id`); cached for the duration of the request only |
| **Success** | Request continues |
| **Failures** | 401, 403, 404 as per the diagram |
| **Side effects** | Audit on suspicious denials |
| **Edge cases** | Resource ID belongs to another household (returns 404, tested for every endpoint). Mixed IDs: a URL household with a body field referencing another household's category returns 422 `INVALID_REFERENCE`, because every foreign key reference is validated against `householdId`. Membership revoked while a token is valid (checked from the database every time, never from the token). Bulk endpoints validate every ID |
| **Business rules** | Never trust the household ID from the frontend; the server verifies it every time |

**Routing note.** Module endpoints listed in the brief (`/api/v1/expenses`, `/utility-bills`, ...) will be served **nested under the household** (`/api/v1/households/:householdId/expenses`) so the guard always has the household in the path. `13-api-specification.md` will document this uniformly. This is a deliberate refinement of the suggested layout: it removes any chance of a module endpoint forgetting to resolve the household.

---

## 11. Household settings and member management endpoints

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| POST | `/households` | Create household | Any user |
| GET | `/households` | List my households with roles | Any user |
| GET | `/households/:householdId` | Household details and settings | Member |
| PATCH | `/households/:householdId` | Rename; edit settings | ADMIN+ |
| GET | `/households/:householdId/members` | List members (active by default, `?status=all` for history) | Member |
| PATCH | `/households/:householdId/members/:memberId` | Change role (ADMIN or MEMBER) or display name | OWNER (role); self (display name) |
| DELETE | `/households/:householdId/members/:memberId` | Remove member | OWNER, ADMIN (members only) |
| POST | `/households/:householdId/members/me/leave` | Leave | ADMIN, MEMBER |
| POST | `/households/:householdId/invitations` | Create invitation | OWNER, ADMIN |
| GET | `/households/:householdId/invitations` | List pending invitations | OWNER, ADMIN |
| DELETE | `/households/:householdId/invitations/:invitationId` | Revoke | OWNER, ADMIN |
| GET | `/invitations/preview` | Preview invite (public, rate limited) | Public |
| POST | `/invitations/accept` | Accept invite | Authenticated |
| POST | `/households/:householdId/transfer-ownership` | Transfer ownership | OWNER |
| DELETE | `/households/:householdId` | Delete household (`15-security-reliability.md`, workflow 56) | OWNER |

Full request and response schemas are in `13-api-specification.md`.

## 12. Tests required

- Cross-household access attempts return 404 for every household-scoped endpoint (generated test suite).
- Role matrix: parameterized tests across OWNER, ADMIN, MEMBER for each row of the permission table.
- Concurrent invitation acceptance: one success, others 410.
- Ownership transfer: exactly one OWNER after concurrent attempts; unique index violation never reaches the user.
- Removal preserves expense attribution; removed user receives 404 immediately.
- Role capping at accept time when the inviter was demoted.

## 13. Open question for you

**A14 (ownership transfer):** immediate with password re-entry (current design), or two-step with acceptance by the new owner? Immediate is simpler; two-step protects against transferring to the wrong person. I recommend keeping immediate for the MVP.
