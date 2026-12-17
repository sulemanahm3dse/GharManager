# 06. Utility Management

Covers utility accounts, bills, payments (including partial payments), meter readings, consumption analysis, duplicate and high-bill detection, bill attachments, and OCR (Phase 6). Diagrams 23-32.

Financial rules are in `17-business-rules.md` (BR-UTL, BR-PAY). Tables are in `12-database-design.md`. All endpoints are relative to `/api/v1/households/:householdId`.

## 1. Design summary

| Topic | Decision |
|---|---|
| Bill versus payment | Separate concepts. A bill is a liability and never counts as spending. Each payment creates one linked expense in the same transaction (BR-UTL-6, BR-PAY-9) |
| Two payable amounts | Bills carry `amount_due` (on or before the due date) and an optional `amount_due_late`. The payable cap depends on the payment date (A21) |
| Provider neutrality | Providers are data. No provider-specific code. Line items are free-form JSON |
| Payments are manual records | No bank, wallet, or utility integration (BR-PAY-16) |
| Corrections | Payments are not edited; void and re-enter (A23) |
| Reminders | Bill reminders are created by the reminders module's sync job, not by the bill request. Cancellation is lazy: the runner re-checks the bill before delivering (A29) |
| OCR (Phase 6) | Runs **in the browser** with Tesseract.js, so the server needs no OCR CPU and the image is not uploaded until the user saves the bill (A28). Always verified by the user |

New assumptions: **A27** consumption is derived from readings within 3 days of the period boundaries. **A28** OCR runs client-side by default (this refines the server-side `OcrService` shown in `02-system-architecture.md`, which remains an optional adapter). **A29** reminders for bills come from the reminder sync job and are cancelled lazily.

## 2. Endpoints (schemas in `13-api-specification.md`)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| GET | `/utility-providers` | Global and household providers, filter by `utilityType` | Member |
| POST | `/utility-providers` | Add a household provider | ADMIN, OWNER |
| GET / POST | `/utility-accounts` | List, create | Read: Member. Create: ADMIN, OWNER |
| GET / PATCH | `/utility-accounts/:id` | Read, edit | ADMIN, OWNER for edit |
| POST | `/utility-accounts/:id/archive` | Archive | ADMIN, OWNER |
| GET | `/utility-accounts/:id/analysis?months=12` | Consumption and cost comparison series | Member |
| GET | `/utility-bills` | List (`accountId`, `status`, `overdue`, `from`, `to`, cursor) | Member |
| POST | `/utility-bills` | Create (+ optional meter reading) | Member |
| GET | `/utility-bills/:id` | Detail with payments, flags, attachments, outstanding | Member |
| PATCH | `/utility-bills/:id` | Edit | Creator (MEMBER, while `OPEN`), ADMIN, OWNER |
| POST | `/utility-bills/:id/void` | Void (no active payments) | ADMIN, OWNER |
| POST | `/utility-bills/:id/payments` | Record a payment (requires `Idempotency-Key`) | Member |
| GET | `/utility-payments` | List payments | Member |
| POST | `/utility-payments/:id/void` | Void a payment | ADMIN, OWNER |
| GET / POST | `/meter-readings` (`accountId`) | List, add reading | Member |
| PATCH / DELETE | `/meter-readings/:id` | Correct or remove a reading | Creator, ADMIN, OWNER |
| POST / GET / DELETE | `/utility-bills/:id/attachments[/:attachmentId]` | Bill images and PDFs | Uploader or ADMIN+ to delete |

## 3. Bill lifecycle (supports diagrams 29 and 30)

```mermaid
stateDiagram-v2
  [*] --> OPEN: bill recorded
  [*] --> PAID: bill recorded with amount due 0
  OPEN --> PARTIALLY_PAID: partial payment recorded
  OPEN --> PAID: payment settles the bill
  PARTIALLY_PAID --> PARTIALLY_PAID: another partial payment
  PARTIALLY_PAID --> PAID: payment settles the bill
  PAID --> PARTIALLY_PAID: payment voided, balance remains
  PAID --> OPEN: only payment voided
  PARTIALLY_PAID --> OPEN: last payment voided
  OPEN --> VOID: bill voided, no active payments
  VOID --> [*]
```

"Overdue" is not a state. It is derived: `due_date < today` and status `OPEN` or `PARTIALLY_PAID` (BR-UTL, section 2 of `17-business-rules.md`).

---

## 4. Workflow: Utility account creation (Diagram 23)

| Item | Detail |
|---|---|
| **Business objective** | Register a meter, connection, or subscription so bills can be recorded against it |
| **Actors** | ADMIN, OWNER |
| **Trigger** | "Add utility account" |
| **Preconditions** | Household has an active category for the utility type; fewer than 30 active accounts |
| **Input data** | `utilityType`, `providerId` or `customProviderName`, `nickname`, `accountNumber` (consumer or reference no.), `meterNumber`, `unit`, `expenseCategoryId`, `notes` |
| **Validation** | `utilityType` in enum. Exactly one of provider or custom name. Provider must be global or this household's and match the type. `nickname` 1-60. `accountNumber` up to 40 characters, trimmed, letters, digits, spaces, dashes, slashes only. `unit` from the allowed list for the type (electricity: kWh; gas: m3, MMBTU, hm3; water: m3, litre, gallon; internet and mobile: none). Category active and same household. Defaults: category chosen by the type's `system_key` |
| **Authorization** | ADMIN, OWNER |

```mermaid
flowchart TD
  A["POST /utility-accounts"] --> B{"Role ADMIN or OWNER?"}
  B -- No --> B1["403 FORBIDDEN"]
  B -- Yes --> C{"Payload valid?<br/>type, provider or custom name,<br/>nickname, number format, unit"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Provider matches type and<br/>visible to this household?"}
  D -- No --> D1["422 INVALID_REFERENCE"]
  D -- Yes --> E{"Category active, same household?"}
  E -- No --> E1["422 CATEGORY_INACTIVE"]
  E -- Yes --> F{"Under 30 active accounts?"}
  F -- No --> F1["409 ACCOUNT_LIMIT_REACHED"]
  F -- Yes --> G["INSERT utility_accounts"]
  G --> H{"Unique violation on<br/>provider + account number?"}
  H -- Yes --> H1["409 ACCOUNT_EXISTS<br/>with existing account id"]
  H -- No --> I["INSERT audit_logs"]
  I --> J["201 account"]
  J --> K["UI: Add first bill?"]
```

| Item | Detail |
|---|---|
| **API** | `POST /utility-accounts` |
| **DB operations** | INSERT `utility_accounts`, `audit_logs`; lookup of provider and category |
| **Success** | `201` account with provider name, unit, category |
| **Failures** | 403; 422; 409 limit or duplicate; 500 |
| **Side effects** | Audit entry. None on spending |
| **Edge cases** | Same account number under a different provider is allowed (different companies). Missing account number is allowed (mobile packages, prepaid). Archived duplicate (the unique index ignores archived accounts) can be recreated. Provider not in the seed: user adds a household provider or types a custom name. Changing `utilityType` after bills exist is not allowed (422 `TYPE_LOCKED`); create a new account instead. Archiving blocked while unpaid bills exist (409 `ACCOUNT_HAS_OPEN_BILLS`) |
| **Business rules** | BR-UTL-12, BR-UTL-13 |

---

## 5. Workflow: Monthly utility bill creation (Diagram 24)

| Item | Detail |
|---|---|
| **Business objective** | Record what the provider billed so the household sees what is due, when, and how it compares with past bills |
| **Actors** | Any member |
| **Trigger** | "Add bill" (manual, or pre-filled from a scan in Phase 6) |
| **Preconditions** | Active utility account in the household |
| **Input data** | `utilityAccountId`, `billingPeriodStart`, `billingPeriodEnd`, `issueDate`, `dueDate`, `amountDue`, `amountDueLate`, `unitsConsumed`, `billReference`, `lineItems[]`, optional `meterReading { date, value, isReset }`, `confirmPossibleDuplicate` |
| **Validation** | BR-UTL-1 to 5: period order and length (at most 366 days), `dueDate >= billingPeriodStart`, amounts as per BR-MNY (zero allowed), late amount at least on-time amount. `unitsConsumed` at least 0 with at most 3 decimals. Line items: at most 30, each label 1-60 characters and amount in decimal string. If a meter reading is provided it is validated per BR-UTL-11 |
| **Authorization** | MEMBER, ADMIN, OWNER |

**Steps**

1. Validate, confirm the account is active and in the household.
2. Duplicate detection (Diagram 31). Hard block, or soft warning requiring `confirmPossibleDuplicate`.
3. In one transaction: INSERT bill (`OPEN`, or `PAID` when `amountDue = 0`); compute the high-bill flag (Diagram 32); optionally INSERT meter reading; recompute flags of later bills of the same account; INSERT audit.
4. Return the bill with computed `outstanding`, `payableToday`, `isOverdue`, and flags. Attachments are uploaded afterwards (Diagram 25).
5. The reminder sync job later sees the open bill and creates reminders (A29).

```mermaid
flowchart TD
  A["POST /utility-bills"] --> B{"Member of household?"}
  B -- No --> B1["401 or 404"]
  B -- Yes --> C{"Payload valid?<br/>dates, amounts, units, line items"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Account active and in<br/>this household?"}
  D -- No --> D1["404 or 422 ACCOUNT_INACTIVE"]
  D -- Yes --> E["Duplicate detection: Diagram 31"]
  E -- "Hard duplicate" --> E1["409 DUPLICATE_BILL"]
  E -- "Soft duplicate, not confirmed" --> E2["409 POSSIBLE_DUPLICATE_BILL<br/>with candidates"]
  E -- "Clear or confirmed" --> F["BEGIN transaction"]
  F --> G["INSERT utility_bills<br/>OPEN, or PAID if amount due is 0"]
  G --> H["High-bill check: Diagram 32<br/>set is_unusually_high"]
  H --> I{"Meter reading supplied?"}
  I -- Yes --> J{"Reading valid in sequence?<br/>Diagram 27"}
  J -- No --> J1["ROLLBACK 422 READING_OUT_OF_SEQUENCE"]
  J -- Yes --> K["INSERT meter_readings linked to bill"]
  I -- No --> L["Skip"]
  K --> M["Recompute flags of later bills"]
  L --> M
  M --> N["INSERT audit_logs"]
  N --> O["COMMIT"]
  O --> P["201 bill with outstanding and flags"]
  P --> Q["Client: upload bill image or PDF"]
  P -.-> R["Reminder sync job creates reminders later"]
```

| Item | Detail |
|---|---|
| **API** | `POST /utility-bills`; edit `PATCH /utility-bills/:id`; void `POST /utility-bills/:id/void` |
| **DB operations** | INSERT `utility_bills`, optional INSERT `meter_readings`, UPDATE flags on neighbouring bills, INSERT `audit_logs`. **No expense is created** |
| **Success** | `201` `{ id, status: "OPEN", amountDue: "10000.00", amountDueLate: "10500.00", paidAmount: "0.00", outstanding: "10000.00", dueDate, isOverdue: false, isUnusuallyHigh: false, highBill: {...} }` |
| **Failures** | 401/404; 422; 409 duplicate; 422 reading out of sequence; 500 |
| **Side effects** | Dashboard "Upcoming bills" and "Outstanding" change. Spent figures do not (BR-UTL-6). Reminders appear after the sync job |
| **Edge cases** | Bill amount zero (set to `PAID`, no payment allowed). Bill for a past period entered late (allowed; due date may be in the past, so the bill is immediately overdue). Editing a bill with payments (BR-UTL-7: payable cannot fall below paid). Editing period or amounts re-runs duplicate detection and flag recomputation. Voiding a bill that has payments is blocked (409 `BILL_HAS_PAYMENTS`). Bills for a year-in-advance or semi-annual plan: period limit is 366 days |
| **Business rules** | BR-UTL-1 to 9 |

---

## 6. Workflow: Bill image upload (Diagram 25)

Generic storage mechanics (private storage, quotas, streaming) are in `15-security-reliability.md` (workflow 53). This is the bill-specific flow.

| Item | Detail |
|---|---|
| **Business objective** | Keep the original bill for reference and disputes |
| **Actors** | Bill creator, ADMIN, OWNER (upload). Any member (view) |
| **Trigger** | "Attach bill photo or PDF" after bill creation, or Phase 6 scan |
| **Preconditions** | Bill exists in the household; fewer than 5 attachments |
| **Input data** | Multipart file |
| **Validation** | Size at most 10 MB (rejected while streaming with 413). Content sniffed by magic bytes: JPEG, PNG, WebP, or PDF (`%PDF-`). The client-reported type is ignored. Images are auto-rotated, EXIF stripped (removes GPS and device data), and downscaled to 2560 px on the long edge. Household quota 200 MB (A26). Same SHA-256 already attached to this bill: 409 `DUPLICATE_ATTACHMENT` |
| **Authorization** | Creator, ADMIN, OWNER |

```mermaid
flowchart TD
  A["Client compresses image, uploads file"] --> B{"Member with upload right<br/>on this bill?"}
  B -- No --> B1["403 or 404"]
  B -- Yes --> C{"Under 5 attachments<br/>and household quota?"}
  C -- No --> C1["409 ATTACHMENT_LIMIT or 413 QUOTA_EXCEEDED"]
  C -- Yes --> D{"Within 10 MB while streaming?"}
  D -- No --> D1["413 FILE_TOO_LARGE, abort"]
  D -- Yes --> E{"Magic bytes: JPEG, PNG, WebP or PDF?"}
  E -- No --> E1["415 UNSUPPORTED_MEDIA_TYPE"]
  E -- Yes --> F["Images: rotate, strip EXIF, downscale"]
  F --> G["Compute SHA-256"]
  G --> H{"Same hash already on this bill?"}
  H -- Yes --> H1["409 DUPLICATE_ATTACHMENT"]
  H -- No --> I["Write file to private storage<br/>random key"]
  I --> J["INSERT attachments"]
  J --> K{"DB insert OK?"}
  K -- No --> K1["Delete stored file, 500"]
  K -- Yes --> L["INSERT audit_logs"]
  L --> M["201 attachment metadata"]
```

| Item | Detail |
|---|---|
| **API** | `POST /utility-bills/:id/attachments`; `GET .../attachments/:attachmentId` streams through the API with `X-Content-Type-Options: nosniff` and `Cache-Control: private`; `DELETE` soft-deletes |
| **DB operations** | INSERT `attachments`, `audit_logs` |
| **Success** | `201` `{ id, mimeType, sizeBytes, originalFilename }` |
| **Failures** | 403/404; 409; 413; 415; 500 with compensating file deletion |
| **Side effects** | Storage usage grows; no financial effect |
| **Edge cases** | Upload interrupted (nothing stored). Storage write succeeds but DB fails (file deleted; a nightly orphan cleaner also catches leftovers). Large phone photos (client resizes first, server enforces). PDF with scripts (never executed; served as a download or sandboxed viewer). Very long filenames (sanitized, display only) |
| **Business rules** | Receipts and bills are private. No public URLs |

---

## 7. Workflow: OCR extraction and confirmation (Diagram 26, Phase 6)

OCR is an **optional assist** to fill the bill form. Manual entry stays fast enough that OCR is never required (see the risk table in `02-system-architecture.md` section 9).

| Item | Detail |
|---|---|
| **Business objective** | Reduce typing by pre-filling a bill form from a photo, with the user remaining the authority |
| **Actors** | Any member |
| **Trigger** | "Scan bill" |
| **Preconditions** | Phase 6 enabled; device has a camera or file; Tesseract language data cached |
| **Input data** | Image chosen locally |
| **Validation** | Same bill validation as the manual path (the final save is an ordinary `POST /utility-bills`) |
| **Authorization** | Same as bill creation |

**Steps**

1. In the browser, pre-process the image (grayscale, contrast, resize) and run Tesseract.js in a Web Worker (English; Urdu data optional) with a 45-second timeout.
2. A generic extractor looks for candidate values near keywords for each field (due date, amount payable within due date, amount after due date, units, reference number, billing month). Keyword lists are plain configuration, not provider code, and may be extended per provider as data.
3. Show the form pre-filled. Every pre-filled field is marked "From scan: please check", with the recognized text snippet beside it. The Save button stays disabled until the user ticks "I have checked these values".
4. Save uses the normal API; then the original image is uploaded as an attachment (Diagram 25). The scan creates no special server-side record.

```mermaid
flowchart TD
  A["User taps Scan bill, picks image"] --> B["Browser: pre-process image"]
  B --> C["Tesseract.js in Web Worker"]
  C --> D{"Finished within 45 s<br/>with usable text?"}
  D -- No --> D1["Show message, open empty manual form,<br/>keep image for attaching"]
  D -- Yes --> E["Generic extractor finds candidates<br/>per field near keywords"]
  E --> F["Pre-fill form: fields marked From scan"]
  F --> G{"User reviews and corrects each field"}
  G --> H{"Checked the values box<br/>and form valid?"}
  H -- No --> G
  H -- Yes --> I["POST /utility-bills: normal validation, duplicate checks"]
  I -- Error --> I1["Show field errors, user corrects"]
  I1 --> G
  I -- Created --> J["Upload original image as attachment"]
  J --> K["Done"]
```

| Item | Detail |
|---|---|
| **API** | None specific. Uses `POST /utility-bills` and the attachment endpoint |
| **DB operations** | As bill creation |
| **Success** | Bill saved, image attached |
| **Failures** | OCR timeout or empty text: manual fallback. Server validation errors: user corrects |
| **Side effects** | One-time download of language data (cached by the service worker). No server load |
| **Edge cases** | Blurry photo (low-confidence fields left empty rather than guessed). Urdu or mixed scripts (English numerals are usually recognized; Urdu labels may not be, and that only affects hints). Misread digits (the verification gate and bill validation catch many; the duplicate check catches repeat scans). Multi-page bills (scan the page with the totals; attach all pages). Privacy: the image never leaves the device until the user saves |
| **Business rules** | Nothing is saved without user confirmation. OCR output is never trusted. An optional server-side `OcrService` adapter can be added later without changing the API |

---

## 8. Workflow: Meter reading submission (Diagram 27)

| Item | Detail |
|---|---|
| **Business objective** | Track consumption independently of bills, and cross-check what the provider billed |
| **Actors** | Any member |
| **Trigger** | "Add reading", or the optional reading on the bill form |
| **Preconditions** | Active account with a unit |
| **Input data** | `utilityAccountId`, `readingDate`, `readingValue`, `isReset`, `notes` |
| **Validation** | Date not in the future; value at least 0, at most 3 decimals; one reading per account per date (409 `READING_EXISTS` with the existing reading); **sequence check** below |
| **Authorization** | Any member. Edit and delete: creator, ADMIN, OWNER |

**Sequence rule (BR-UTL-11).** Let `prev` be the latest reading with an earlier date and `next` the earliest with a later date. For a reading that is not a reset: `value >= prev.value`, and unless `next` is a reset, `value <= next.value`. A reading flagged `isReset` starts a new baseline and skips the lower bound, and later readings compare against it.

```mermaid
flowchart TD
  A["POST /meter-readings"] --> B{"Member, account in household,<br/>account active?"}
  B -- No --> B1["404 or 422"]
  B -- Yes --> C{"Date not future,<br/>value valid?"}
  C -- No --> C1["422 VALIDATION_ERROR"]
  C -- Yes --> D{"Reading already exists<br/>for this account and date?"}
  D -- Yes --> D1["409 READING_EXISTS: offer edit"]
  D -- No --> E["Find prev and next readings by date"]
  E --> F{"isReset?"}
  F -- Yes --> I["Accept as new baseline"]
  F -- No --> G{"value at least prev?"}
  G -- No --> G1["422 READING_OUT_OF_SEQUENCE<br/>return prev reading"]
  G -- Yes --> H{"next exists, is not a reset,<br/>and value above next?"}
  H -- Yes --> H1["422 READING_OUT_OF_SEQUENCE<br/>return next reading"]
  H -- No --> I
  I --> J["INSERT meter_readings"]
  J --> K["INSERT audit_logs"]
  K --> L["201 reading with consumption since previous"]
```

| Item | Detail |
|---|---|
| **API** | `POST /meter-readings`, `GET /meter-readings?accountId=`, `PATCH`, `DELETE` |
| **DB operations** | SELECT neighbours, INSERT `meter_readings`, `audit_logs` |
| **Success** | `201` `{ id, readingDate, readingValue, unit, consumptionSincePrevious: "212.000" or null, previousReadingDate }` |
| **Failures** | 404; 409; 422 (sequence; the error includes neighbours so the user can see what conflicts); 500 |
| **Side effects** | Consumption analysis changes on next read. Nothing financial |
| **Edge cases** | Meter replaced (user ticks "meter reset", baseline restarts; consumption across the reset is unknown). Reading entered for an earlier date than the latest (backfill, allowed, checked against both neighbours). Digit typo (the sequence check catches decreases, and the UI also warns when the jump exceeds 5 times the account's typical monthly consumption). Edit or delete re-validates the sequence of neighbours (422 if it would break order) |
| **Business rules** | BR-UTL-11, BR-UTL-12 |

---

## 9. Workflow: Utility consumption comparison (Diagram 28)

| Item | Detail |
|---|---|
| **Business objective** | Show whether usage and cost are rising, and why (usage or unit rate) |
| **Actors** | Any member |
| **Trigger** | Account analysis screen, bill detail comparison panel |
| **Input data** | `accountId`, `months` (3-36, default 12) |
| **Validation** | Account in household |
| **Authorization** | Any member |

**Calculation per bill (non-void bills of the account, ordered by `billing_period_end`)**

1. **Units**: use `units_consumed` if present. Otherwise derive from readings: the last reading within 3 days of `billing_period_end` minus the last reading within 3 days of `billing_period_start` (A27). If a reset reading lies in between, or readings are missing: `null` ("unknown").
2. **Billed**: `amount_due`. **Cost per unit** = billed / units when units exist and are above 0.
3. **Comparisons**: change versus the previous bill, versus the same month a year earlier (if present), and versus the trailing three-bill average, each as absolute and percentage (percentage `null` when the base is 0).
4. Flags: `isUnusuallyHigh` from Diagram 32.

```mermaid
flowchart TD
  A["GET /utility-accounts/:id/analysis?months=12"] --> B{"Account in household?"}
  B -- No --> B1["404"]
  B -- Yes --> C["Load non-void bills in window,<br/>ordered by period end"]
  C --> D["Load readings in window plus margin"]
  D --> E{"For each bill: units_consumed set?"}
  E -- Yes --> G["Use bill units"]
  E -- No --> F{"Readings near both period boundaries<br/>and no reset between?"}
  F -- Yes --> F1["Units = end reading minus start reading"]
  F -- No --> F2["Units unknown"]
  F1 --> G
  F2 --> G
  G --> H["Billed amount, cost per unit if units known"]
  H --> I["Compare: previous bill, same month last year,<br/>trailing 3-bill average"]
  I --> J["Add is_unusually_high flags"]
  J --> K["200 series for charts and table"]
```

| Item | Detail |
|---|---|
| **API** | `GET /utility-accounts/:id/analysis?months=12` |
| **DB operations** | Read-only |
| **Success** | `200` `{ unit, series: [{ billId, periodEnd, billed, units, costPerUnit, vsPreviousPct, vsLastYearPct, vsAvg3Pct, isUnusuallyHigh }], average: {...} }` |
| **Failures** | 404; 422 bad `months` |
| **Side effects** | None |
| **Edge cases** | Fewer than 2 bills (comparisons are null, UI explains). Missing months (bills compared in sequence, not by calendar gaps, with a gap marker). Seasonality (the same-month-last-year comparison is the fairer one for electricity and gas). Cost per unit rising while units flat means tariff or tax change. Bills billed in kWh against readings in a different unit cannot occur: unit is per account |
| **Business rules** | BR-UTL-9, BR-UTL-10, BR-UTL-11. Billed figures are **not** spending (BR-RPT-3) |

---

## 10. Workflow: Bill payment (Diagram 29)

| Item | Detail |
|---|---|
| **Business objective** | Record that the household paid some or all of a bill, correctly and exactly once |
| **Actors** | Any member |
| **Trigger** | "Record payment" on a bill (pre-filled with the payable outstanding amount) |
| **Preconditions** | Bill is `OPEN` or `PARTIALLY_PAID` and has a positive payable balance |
| **Input data** | `amount`, `paymentDate`, optional `paymentMethodId`, `paidByMemberId`, `reference`. Header `Idempotency-Key` |
| **Validation** | BR-PAY-2 to 8: amount positive with 2 decimals; date not future, at least `billing_period_start`, within 12 months; method and payer in household; overpayment check against `payable_as_of(paymentDate)`; status allows payment |
| **Authorization** | MEMBER, ADMIN, OWNER |

**Steps** are those of BR-PAY-9. The bill row is locked so concurrent payments serialize.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API and guards
  participant S as UtilitiesService
  participant D as PostgreSQL

  C->>A: POST /utility-bills/:id/payments with Idempotency-Key
  A->>A: Authenticate, verify membership
  A->>S: recordPayment with householdId, actor, body
  S->>D: BEGIN
  S->>D: INSERT idempotency key or read existing
  alt key already completed with same body
    D-->>S: stored response
    S-->>C: 200 or 201 replay
  else new key
    S->>D: SELECT bill WHERE id and household_id FOR UPDATE
    alt bill not found
      S->>D: ROLLBACK
      S-->>C: 404
    else found
      S->>S: Validate status, date, method, payer
      S->>S: payable = payable_as_of paymentDate
      alt paid + amount exceeds payable
        S->>D: ROLLBACK
        S-->>C: 422 BILL_OVERPAYMENT with maxAllowedAmount
      else amount fits
        S->>D: INSERT expense UTILITY_PAYMENT ACTIVE
        S->>D: INSERT utility_payments with expense_id
        S->>S: Recompute paid_amount and status
        S->>D: UPDATE utility_bills paid_amount, status
        S->>D: INSERT audit_logs
        S->>D: Store idempotency response
        S->>D: COMMIT
        S-->>C: 201 payment, updated bill, linked expense id
      end
    end
  end
```

**Linked expense** (BR-PAY-10): amount = payment amount, date = payment date, category = the account's category, description "K-Electric, bill for Jan 2027", payer and method copied, `source_type = UTILITY_PAYMENT`.

| Item | Detail |
|---|---|
| **API** | `POST /utility-bills/:id/payments`; void with `POST /utility-payments/:id/void` |
| **DB operations** | `SELECT ... FOR UPDATE` on the bill; INSERT `expenses`, `utility_payments`, `audit_logs`; UPDATE `utility_bills`; idempotency row |
| **Success** | `201` `{ payment: {id, amount, paymentDate, expenseId}, bill: {status, paidAmount, outstanding} }` |
| **Failures** | 404; 409 `BILL_ALREADY_PAID` / `BILL_VOID`; 422 `BILL_OVERPAYMENT`, `AMOUNT_INVALID`, `DATE_IN_FUTURE`, `DATE_BEFORE_PERIOD`; 409 `REQUEST_IN_PROGRESS`; 400 key missing; 500 (full rollback: no payment, no expense) |
| **Side effects** | Spent figures rise by the amount on the payment date's month. Budget alert evaluation (`expense.changed`). If status becomes `PAID`, bill reminders stop at delivery time (A29). In-app notification to the payer is not needed (the user just did it) |
| **Edge cases** | Duplicate submission (replay). Two members pay at once (serialized: second is checked against the updated total; both succeed only if the sum fits). Payment after the due date uses the late amount cap. Paying the exact outstanding closes the bill. Payment of 0.00 (422). Currency formatting `1,500` in the UI is normalized client-side. Bill edited while the payment dialog is open (the server uses locked current values; a changed cap gives a clear `BILL_OVERPAYMENT` with the new max). Payment dated before another existing payment (allowed; status recomputed from the latest date) |
| **Business rules** | BR-PAY-1 to 16, BR-UTL-6 |

---

## 11. Workflow: Partial payment (Diagram 30)

A partial payment is the same endpoint with an amount below the payable balance. The distinct logic is the **status and cap recomputation**, shown here (BR-PAY-5, BR-PAY-6).

| Item | Detail |
|---|---|
| **Business objective** | Allow paying a bill in instalments while always knowing the exact balance |
| **Actors** | Any member |
| **Trigger** | A payment whose amount is below the payable balance, or a later payment that completes it, or a void |
| **Preconditions** | As Diagram 29 |
| **Authorization** | Record: any member. Void: ADMIN, OWNER |

```mermaid
flowchart TD
  A["After payment or void:<br/>load active payments of the bill"] --> B{"Any active payments?"}
  B -- No --> C["paid_amount 0, status OPEN"]
  B -- Yes --> D["paid_amount = sum of active payments"]
  D --> E["d = latest payment_date among active payments"]
  E --> F["payable = amount_due if d on or before due_date,<br/>else late amount or amount_due"]
  F --> G{"paid_amount at least payable?"}
  G -- Yes --> H["status PAID"]
  G -- No --> I["status PARTIALLY_PAID"]
  C --> J["UPDATE utility_bills in same transaction"]
  H --> J
  I --> J
  J --> K["Outstanding for display:<br/>PAID or VOID: 0, otherwise<br/>max 0, payable as of today minus paid"]
```

Worked numbers are in section 16 of `17-business-rules.md`. In short, with `amount_due` 10,000, late amount 10,500, due 10 Feb: paying 6,000 on 8 Feb leaves 4,000 outstanding; on 11 Feb the outstanding is 4,500; a further 5,000 is rejected (max 4,500); paying 4,500 on 12 Feb settles the bill with 10,500 spent in total.

| Item | Detail |
|---|---|
| **API** | Same as Diagram 29 |
| **DB operations** | As Diagram 29; void path also voids the linked expense |
| **Success** | Updated bill status and outstanding |
| **Failures** | As Diagram 29 |
| **Side effects** | Dashboard outstanding and "Needs attention" lists update |
| **Edge cases** | Voiding a middle payment recomputes using the remaining payments. Voiding the only payment returns the bill to `OPEN`. A bill that is `PAID` on time does not become partial again when the due date passes (status is judged at the latest payment date). Late surcharge visible as billed-versus-spent difference. Rounding: all values are exact 2-decimal numerics; no rounding occurs |
| **Business rules** | BR-PAY-4 to 6, BR-PAY-11, BR-PAY-12 |

---

## 12. Workflow: Bill duplicate detection (Diagram 31)

| Item | Detail |
|---|---|
| **Business objective** | Prevent the same bill being entered twice (a very common error with WhatsApp-forwarded and re-scanned bills) |
| **Actors** | System, creating member |
| **Trigger** | Create bill, and edit of period, reference, amount, or due date |
| **Input data** | Candidate bill fields |
| **Authorization** | As bill creation |

```mermaid
flowchart TD
  A["Candidate bill"] --> B{"Non-void bill exists with same<br/>account and same period start and end?"}
  B -- Yes --> B1["Hard block: 409 DUPLICATE_BILL<br/>return existing bill id"]
  B -- No --> C{"Another bill of this account has the<br/>same bill_reference?"}
  C -- Yes --> W["Soft duplicate"]
  C -- No --> D{"Same amount_due and due date<br/>within 7 days of another bill?"}
  D -- Yes --> W
  D -- No --> E["No duplicate: continue"]
  W --> F{"confirmPossibleDuplicate true?"}
  F -- No --> G["409 POSSIBLE_DUPLICATE_BILL with candidates"]
  F -- Yes --> E
```

| Item | Detail |
|---|---|
| **API** | Part of `POST` and `PATCH /utility-bills` |
| **DB operations** | SELECT by (account, period) and by reference or amount and date; the partial unique index is the final authority (a race between two creates ends in a unique violation mapped to `DUPLICATE_BILL`) |
| **Success** | Proceeds to creation |
| **Failures** | 409 hard or soft |
| **Side effects** | None |
| **Edge cases** | Corrected bill issued by the provider for the same period (the user voids the old one first, or edits it). Void bills are ignored by the unique index. Different account with the same numbers is not a duplicate. Blank reference never matches |
| **Business rules** | BR-UTL-4 |

---

## 13. Workflow: Unusually high bill detection (Diagram 32)

| Item | Detail |
|---|---|
| **Business objective** | Help the household notice billing errors or usage spikes early |
| **Actors** | System |
| **Trigger** | Bill create, edit, void; recomputed for the next three later bills of the account |
| **Input data** | The account's non-void bills ordered by `billing_period_end` |
| **Authorization** | Automatic |

**Rule (BR-UTL-9, A9).** For bill B, take the three most recent non-void bills of the same account with `billing_period_end` before B's. If fewer than three exist, no flag. Compute the average `amount_due` (and units if B and all three have units). Flag when B's amount exceeds 1.5 times the average amount, or B's units exceed 1.5 times the average units.

```mermaid
flowchart TD
  A["Bill created, edited or voided"] --> B["Load previous 3 non-void bills<br/>of account by period end"]
  B --> C{"3 bills available?"}
  C -- No --> C1["is_unusually_high false"]
  C -- Yes --> D["avg_amount = mean of amount_due"]
  D --> E{"amount_due greater than 1.5 times avg_amount?"}
  E -- Yes --> H["is_unusually_high true, basis AMOUNT"]
  E -- No --> F{"Units on this bill and all 3 previous?"}
  F -- No --> C1
  F -- Yes --> G{"units greater than 1.5 times avg_units?"}
  G -- Yes --> H2["is_unusually_high true, basis UNITS"]
  G -- No --> C1
  H --> I["UPDATE flag"]
  H2 --> I
  C1 --> I
  I --> J["Recompute the next 3 later bills of this account"]
```

The flag is stored for list queries. The bill detail response also computes the explanation on read: `{ basis, average, ratio }`, so the screen can say "62% above your 3-month average (Rs 8,400)".

| Item | Detail |
|---|---|
| **API** | Part of bill create, edit, void; read via bill detail and list (`isUnusuallyHigh` filter) |
| **DB operations** | SELECT previous bills; UPDATE `utility_bills.is_unusually_high` for this and up to 3 later bills |
| **Success** | Flag and explanation |
| **Failures** | None user-visible |
| **Side effects** | Badge on bill list, banner on creation response, "Needs attention" dashboard item. No push notification in the MVP |
| **Edge cases** | A backfilled older bill changes baselines of later bills (hence the recompute). A voided spike bill stops inflating later averages (recomputed). Zero-amount bills are included in averages (they are real). Seasonal spikes (summer electricity) are flagged; the user can dismiss the banner, which is UI-only and not stored. New accounts (fewer than three bills) never flag |
| **Business rules** | BR-UTL-9. Thresholds are constants for the MVP (A9) |

---

## 14. Tests required

- Payment: exact settlement, partial, overpayment rejection with `maxAllowedAmount`, late amount after due date, concurrent payments (property test: total never exceeds cap), idempotent replay, failure mid-transaction leaves no orphan expense or payment.
- Void payment: bill status recomputation across scenarios (void middle, last, only), linked expense voided, spent totals drop.
- Section 16 worked example from `17-business-rules.md` as an executable test.
- Duplicate detection: hard and soft cases, race condition.
- High-bill flag: threshold boundaries, fewer than 3 bills, recompute after backfill and void.
- Meter readings: sequence rules including reset, backfill between two readings, edit breaking order.
- Analysis: units from bill versus readings, tolerance window, reset handling.
- Attachment: magic-byte spoofing (`.jpg` that is an executable), oversize, duplicate hash, EXIF stripped.
- Cross-household access returns 404 on every endpoint.
