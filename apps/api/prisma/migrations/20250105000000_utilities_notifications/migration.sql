-- M007 utilities + M008 reminders/notifications
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE "utility_providers" (
    "id" UUID NOT NULL,
    "household_id" UUID,
    "name" TEXT NOT NULL,
    "utility_type" "UtilityType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "utility_providers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "utility_accounts" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "utility_type" "UtilityType" NOT NULL,
    "provider_id" UUID,
    "custom_provider_name" TEXT,
    "nickname" TEXT NOT NULL,
    "account_number" TEXT,
    "meter_number" TEXT,
    "unit" TEXT,
    "expense_category_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "utility_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "utility_accounts_provider_xor" CHECK (
      ("provider_id" IS NOT NULL AND "custom_provider_name" IS NULL)
      OR ("provider_id" IS NULL AND "custom_provider_name" IS NOT NULL)
    )
);

CREATE TABLE "utility_bills" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "utility_account_id" UUID NOT NULL,
    "billing_period_start" DATE NOT NULL,
    "billing_period_end" DATE NOT NULL,
    "issue_date" DATE,
    "due_date" DATE NOT NULL,
    "amount_due" DECIMAL(14,2) NOT NULL,
    "amount_due_late" DECIMAL(14,2),
    "units_consumed" DECIMAL(14,3),
    "bill_reference" TEXT,
    "line_items" JSONB NOT NULL DEFAULT '[]',
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "BillStatus" NOT NULL DEFAULT 'OPEN',
    "is_unusually_high" BOOLEAN NOT NULL DEFAULT false,
    "entered_by_member_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_member_id" UUID,
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "utility_bills_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "utility_bills_period" CHECK ("billing_period_end" >= "billing_period_start"),
    CONSTRAINT "utility_bills_amounts" CHECK (
      "amount_due" >= 0
      AND ("amount_due_late" IS NULL OR "amount_due_late" >= "amount_due")
      AND "paid_amount" >= 0
    ),
    CONSTRAINT "utility_bills_void_consistency" CHECK (("status" = 'VOID') = ("voided_at" IS NOT NULL))
);

CREATE TABLE "utility_payments" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "utility_bill_id" UUID NOT NULL,
    "expense_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "payment_date" DATE NOT NULL,
    "payment_method_id" UUID,
    "paid_by_member_id" UUID,
    "reference" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_member_id" UUID,
    "void_reason" TEXT,
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "utility_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "utility_payments_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "utility_payments_void_consistency" CHECK (("status" = 'VOID') = ("voided_at" IS NOT NULL))
);

CREATE TABLE "meter_readings" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "utility_account_id" UUID NOT NULL,
    "reading_date" DATE NOT NULL,
    "reading_value" DECIMAL(14,3) NOT NULL,
    "is_reset" BOOLEAN NOT NULL DEFAULT false,
    "utility_bill_id" UUID,
    "notes" TEXT,
    "recorded_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "meter_readings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "meter_readings_value_nonneg" CHECK ("reading_value" >= 0)
);

CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "type" "ReminderType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "entity_type" TEXT,
    "entity_id" UUID,
    "audience" "ReminderAudience" NOT NULL DEFAULT 'HOUSEHOLD',
    "target_member_id" UUID,
    "fire_at" TIMESTAMPTZ(6) NOT NULL,
    "recurrence_unit" "RecurrenceUnit",
    "recurrence_every" SMALLINT,
    "lead_days" SMALLINT NOT NULL DEFAULT 0,
    "next_fire_at" TIMESTAMPTZ(6),
    "status" "ReminderStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reminder_occurrences" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "reminder_id" UUID NOT NULL,
    "scheduled_for" TIMESTAMPTZ(6) NOT NULL,
    "status" "ReminderOccurrenceStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(6),
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "reminder_occurrences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "household_id" UUID,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "entity_type" TEXT,
    "entity_id" UUID,
    "dedupe_key" TEXT,
    "data" JSONB,
    "reminder_occurrence_id" UUID,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6),
    "last_error" TEXT,
    "locked_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" TEXT,
    "last_success_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "push_enabled" BOOLEAN NOT NULL DEFAULT true,
    "email_enabled" BOOLEAN NOT NULL DEFAULT false,
    "bill_lead_days" SMALLINT NOT NULL DEFAULT 3,
    "quiet_start" TIME(0),
    "quiet_end" TIME(0),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- Uniques / indexes
CREATE UNIQUE INDEX "utility_providers_scope_name" ON "utility_providers" (COALESCE("household_id", '00000000-0000-0000-0000-000000000000'), "utility_type", lower("name"));

CREATE UNIQUE INDEX "utility_accounts_household_id_id_key" ON "utility_accounts"("household_id", "id");
CREATE UNIQUE INDEX "utility_accounts_provider_number" ON "utility_accounts"("household_id", "provider_id", "account_number") WHERE "account_number" IS NOT NULL AND "archived_at" IS NULL;

CREATE UNIQUE INDEX "utility_bills_household_id_id_key" ON "utility_bills"("household_id", "id");
CREATE UNIQUE INDEX "utility_bills_period_unique" ON "utility_bills"("utility_account_id", "billing_period_start", "billing_period_end") WHERE "status" <> 'VOID';
CREATE INDEX "utility_bills_due_open_idx" ON "utility_bills"("household_id", "due_date") WHERE "status" IN ('OPEN','PARTIALLY_PAID');
CREATE INDEX "utility_bills_account_period_idx" ON "utility_bills"("utility_account_id", "billing_period_end" DESC);

CREATE UNIQUE INDEX "utility_payments_expense_id_key" ON "utility_payments"("expense_id");
CREATE UNIQUE INDEX "utility_payments_household_id_id_key" ON "utility_payments"("household_id", "id");
CREATE INDEX "utility_payments_bill_idx" ON "utility_payments"("utility_bill_id");
CREATE INDEX "utility_payments_date_idx" ON "utility_payments"("household_id", "payment_date" DESC);

CREATE UNIQUE INDEX "meter_readings_account_date_key" ON "meter_readings"("utility_account_id", "reading_date");
CREATE UNIQUE INDEX "meter_readings_household_id_id_key" ON "meter_readings"("household_id", "id");
CREATE INDEX "meter_readings_account_date_idx" ON "meter_readings"("utility_account_id", "reading_date" DESC);

CREATE UNIQUE INDEX "reminders_household_id_id_key" ON "reminders"("household_id", "id");
CREATE INDEX "reminders_active_fire_idx" ON "reminders"("status", "next_fire_at") WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX "reminder_occurrences_reminder_scheduled_key" ON "reminder_occurrences"("reminder_id", "scheduled_for");
CREATE INDEX "reminder_occurrences_claim_idx" ON "reminder_occurrences"("status", "next_attempt_at");

CREATE UNIQUE INDEX "notifications_user_occurrence_key" ON "notifications"("user_id", "reminder_occurrence_id");
CREATE UNIQUE INDEX "notifications_user_dedupe_key" ON "notifications"("user_id", "dedupe_key");
CREATE INDEX "notifications_inbox_idx" ON "notifications"("user_id", "read_at", "created_at" DESC);

CREATE UNIQUE INDEX "notification_deliveries_notification_channel_key" ON "notification_deliveries"("notification_id", "channel");
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions"("user_id");
CREATE UNIQUE INDEX "notification_preferences_user_household_key" ON "notification_preferences"("user_id", "household_id");

-- FKs
ALTER TABLE "utility_providers" ADD CONSTRAINT "utility_providers_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "utility_accounts" ADD CONSTRAINT "utility_accounts_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_accounts" ADD CONSTRAINT "utility_accounts_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "utility_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_accounts" ADD CONSTRAINT "utility_accounts_category_fkey" FOREIGN KEY ("household_id", "expense_category_id") REFERENCES "expense_categories"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "utility_bills" ADD CONSTRAINT "utility_bills_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_bills" ADD CONSTRAINT "utility_bills_account_fkey" FOREIGN KEY ("household_id", "utility_account_id") REFERENCES "utility_accounts"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_bills" ADD CONSTRAINT "utility_bills_entered_by_fkey" FOREIGN KEY ("household_id", "entered_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_bills" ADD CONSTRAINT "utility_bills_voided_by_fkey" FOREIGN KEY ("household_id", "voided_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_bill_fkey" FOREIGN KEY ("household_id", "utility_bill_id") REFERENCES "utility_bills"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_expense_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_method_fkey" FOREIGN KEY ("household_id", "payment_method_id") REFERENCES "payment_methods"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_paid_by_fkey" FOREIGN KEY ("household_id", "paid_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_created_by_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utility_payments" ADD CONSTRAINT "utility_payments_voided_by_fkey" FOREIGN KEY ("household_id", "voided_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_account_fkey" FOREIGN KEY ("household_id", "utility_account_id") REFERENCES "utility_accounts"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_bill_fkey" FOREIGN KEY ("household_id", "utility_bill_id") REFERENCES "utility_bills"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_recorded_by_fkey" FOREIGN KEY ("household_id", "recorded_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reminders" ADD CONSTRAINT "reminders_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_created_by_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_target_fkey" FOREIGN KEY ("household_id", "target_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_reminder_fkey" FOREIGN KEY ("household_id", "reminder_id") REFERENCES "reminders"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_occurrence_fkey" FOREIGN KEY ("reminder_occurrence_id") REFERENCES "reminder_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Global provider seed
INSERT INTO "utility_providers" ("id", "household_id", "name", "utility_type", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), NULL, v.name, v.utility_type::"UtilityType", true, NOW(), NOW()
FROM (VALUES
  ('K-Electric', 'ELECTRICITY'),
  ('LESCO', 'ELECTRICITY'),
  ('IESCO', 'ELECTRICITY'),
  ('FESCO', 'ELECTRICITY'),
  ('GEPCO', 'ELECTRICITY'),
  ('MEPCO', 'ELECTRICITY'),
  ('PESCO', 'ELECTRICITY'),
  ('HESCO', 'ELECTRICITY'),
  ('QESCO', 'ELECTRICITY'),
  ('SEPCO', 'ELECTRICITY'),
  ('TESCO', 'ELECTRICITY'),
  ('Other', 'ELECTRICITY'),
  ('SSGC', 'GAS'),
  ('SNGPL', 'GAS'),
  ('Other', 'GAS'),
  ('KWSC', 'WATER'),
  ('WASA Lahore', 'WATER'),
  ('WASA Rawalpindi', 'WATER'),
  ('Other', 'WATER'),
  ('PTCL', 'INTERNET'),
  ('StormFiber', 'INTERNET'),
  ('Nayatel', 'INTERNET'),
  ('Wateen', 'INTERNET'),
  ('Other', 'INTERNET'),
  ('Jazz', 'MOBILE'),
  ('Zong', 'MOBILE'),
  ('Telenor', 'MOBILE'),
  ('Ufone', 'MOBILE'),
  ('Other', 'MOBILE'),
  ('Other', 'OTHER')
) AS v(name, utility_type);
