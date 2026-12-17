-- M004/M005/M006: Core finance

CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "system_key" TEXT,
    "color" TEXT,
    "icon" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payment_methods" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "PaymentMethodType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "entity_type" "AttachmentEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploaded_by_member_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "payment_method_id" UUID,
    "paid_by_member_id" UUID,
    "created_by_member_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "expense_date" DATE NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "source_type" "ExpenseSource" NOT NULL DEFAULT 'MANUAL',
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_member_id" UUID,
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expenses_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "expenses_void_consistency" CHECK (("status" = 'VOID') = ("voided_at" IS NOT NULL))
);

CREATE TABLE "recurring_expenses" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "payment_method_id" UUID,
    "paid_by_member_id" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "frequency" "RecurrenceFrequency" NOT NULL,
    "interval_count" SMALLINT NOT NULL DEFAULT 1,
    "day_of_month" SMALLINT,
    "weekday" SMALLINT,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "auto_confirm" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecurringExpenseStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recurring_expenses_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "recurring_expenses_interval" CHECK ("interval_count" BETWEEN 1 AND 12)
);

CREATE TABLE "recurring_occurrences" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "recurring_expense_id" UUID NOT NULL,
    "scheduled_date" DATE NOT NULL,
    "planned_amount" DECIMAL(14,2) NOT NULL,
    "status" "RecurringOccurrenceStatus" NOT NULL DEFAULT 'PLANNED',
    "expense_id" UUID,
    "resolved_by_member_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recurring_occurrences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recurring_occurrences_confirm_consistency" CHECK (("status" = 'CONFIRMED') = ("expense_id" IS NOT NULL))
);

CREATE TABLE "budgets" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "budgets_total_nonneg" CHECK ("total_amount" >= 0),
    CONSTRAINT "budgets_month_first" CHECK (date_part('day', "month") = 1)
);

CREATE TABLE "budget_categories" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "limit_amount" DECIMAL(14,2) NOT NULL,
    "rollover_enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "budget_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "budget_categories_limit_nonneg" CHECK ("limit_amount" >= 0)
);

-- Uniques
CREATE UNIQUE INDEX "expense_categories_household_id_id_key" ON "expense_categories"("household_id", "id");
CREATE UNIQUE INDEX "expense_categories_name_active" ON "expense_categories"("household_id", lower("name")) WHERE "archived_at" IS NULL;

CREATE UNIQUE INDEX "payment_methods_household_id_id_key" ON "payment_methods"("household_id", "id");
CREATE UNIQUE INDEX "payment_methods_name_active" ON "payment_methods"("household_id", lower("name")) WHERE "archived_at" IS NULL;

CREATE UNIQUE INDEX "attachments_storage_key_key" ON "attachments"("storage_key");
CREATE INDEX "attachments_entity_idx" ON "attachments"("household_id", "entity_type", "entity_id");

CREATE UNIQUE INDEX "expenses_household_id_id_key" ON "expenses"("household_id", "id");
CREATE INDEX "expenses_date_active_idx" ON "expenses"("household_id", "expense_date" DESC) WHERE "status" = 'ACTIVE';
CREATE INDEX "expenses_category_date_idx" ON "expenses"("household_id", "category_id", "expense_date") WHERE "status" = 'ACTIVE';
CREATE INDEX "expenses_payer_date_idx" ON "expenses"("household_id", "paid_by_member_id", "expense_date");
CREATE INDEX "expenses_description_trgm_idx" ON "expenses" USING GIN ("description" gin_trgm_ops);

CREATE UNIQUE INDEX "recurring_expenses_household_id_id_key" ON "recurring_expenses"("household_id", "id");

CREATE UNIQUE INDEX "recurring_occurrences_expense_id_key" ON "recurring_occurrences"("expense_id");
CREATE UNIQUE INDEX "recurring_occurrences_rule_date_key" ON "recurring_occurrences"("recurring_expense_id", "scheduled_date");
CREATE INDEX "recurring_occurrences_status_date_idx" ON "recurring_occurrences"("household_id", "status", "scheduled_date");

CREATE UNIQUE INDEX "budgets_household_id_month_key" ON "budgets"("household_id", "month");
CREATE UNIQUE INDEX "budgets_household_id_id_key" ON "budgets"("household_id", "id");

CREATE UNIQUE INDEX "budget_categories_budget_id_category_id_key" ON "budget_categories"("budget_id", "category_id");

-- FKs
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploader_fkey" FOREIGN KEY ("household_id", "uploaded_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_fkey" FOREIGN KEY ("household_id", "category_id") REFERENCES "expense_categories"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_payment_method_fkey" FOREIGN KEY ("household_id", "payment_method_id") REFERENCES "payment_methods"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_paid_by_fkey" FOREIGN KEY ("household_id", "paid_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_voided_by_fkey" FOREIGN KEY ("household_id", "voided_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_fkey" FOREIGN KEY ("household_id", "category_id") REFERENCES "expense_categories"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_payment_method_fkey" FOREIGN KEY ("household_id", "payment_method_id") REFERENCES "payment_methods"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_created_by_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_paid_by_fkey" FOREIGN KEY ("household_id", "paid_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_rule_fkey" FOREIGN KEY ("household_id", "recurring_expense_id") REFERENCES "recurring_expenses"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_expense_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_resolved_by_fkey" FOREIGN KEY ("household_id", "resolved_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "budgets" ADD CONSTRAINT "budgets_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_created_by_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "budget_categories" ADD CONSTRAINT "budget_categories_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "budget_categories" ADD CONSTRAINT "budget_categories_budget_fkey" FOREIGN KEY ("household_id", "budget_id") REFERENCES "budgets"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "budget_categories" ADD CONSTRAINT "budget_categories_category_fkey" FOREIGN KEY ("household_id", "category_id") REFERENCES "expense_categories"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
