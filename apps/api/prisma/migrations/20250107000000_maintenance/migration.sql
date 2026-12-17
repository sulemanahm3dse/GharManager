-- M010 maintenance
CREATE TABLE "maintenance_tasks" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "due_date" DATE NOT NULL,
    "estimated_cost" DECIMAL(14,2),
    "status" "MaintenanceTaskStatus" NOT NULL DEFAULT 'PENDING',
    "recurrence_unit" "RecurrenceUnit",
    "recurrence_every" SMALLINT,
    "recurrence_basis" "RecurrenceBasis",
    "recurrence_anchor_day" SMALLINT,
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "maintenance_tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_tasks_estimated_nonneg" CHECK ("estimated_cost" IS NULL OR "estimated_cost" >= 0),
    CONSTRAINT "maintenance_tasks_recurrence_pair" CHECK (
      ("recurrence_unit" IS NULL AND "recurrence_every" IS NULL AND "recurrence_basis" IS NULL)
      OR ("recurrence_unit" IS NOT NULL AND "recurrence_every" IS NOT NULL AND "recurrence_basis" IS NOT NULL)
    )
);

CREATE INDEX "maintenance_tasks_household_id_status_due_date_idx" ON "maintenance_tasks"("household_id", "status", "due_date");

CREATE TABLE "maintenance_completions" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "maintenance_task_id" UUID NOT NULL,
    "completed_on" DATE NOT NULL,
    "actual_cost" DECIMAL(14,2),
    "expense_id" UUID,
    "notes" TEXT,
    "previous_due_date" DATE NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_member_id" UUID,
    "void_reason" TEXT,
    "completed_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "maintenance_completions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_completions_actual_nonneg" CHECK ("actual_cost" IS NULL OR "actual_cost" >= 0),
    CONSTRAINT "maintenance_completions_void_consistency" CHECK (("status" = 'VOID') = ("voided_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "maintenance_completions_expense_id_key" ON "maintenance_completions"("expense_id");
CREATE INDEX "maintenance_completions_maintenance_task_id_completed_on_idx" ON "maintenance_completions"("maintenance_task_id", "completed_on");

ALTER TABLE "maintenance_tasks" ADD CONSTRAINT "maintenance_tasks_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_tasks" ADD CONSTRAINT "maintenance_tasks_created_by_member_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "maintenance_completions" ADD CONSTRAINT "maintenance_completions_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_completions" ADD CONSTRAINT "maintenance_completions_task_fkey" FOREIGN KEY ("maintenance_task_id") REFERENCES "maintenance_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_completions" ADD CONSTRAINT "maintenance_completions_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_completions" ADD CONSTRAINT "maintenance_completions_completed_by_fkey" FOREIGN KEY ("household_id", "completed_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_completions" ADD CONSTRAINT "maintenance_completions_voided_by_fkey" FOREIGN KEY ("household_id", "voided_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
