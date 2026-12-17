-- M009 groceries
CREATE TABLE "shopping_lists" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ShoppingListStatus" NOT NULL DEFAULT 'OPEN',
    "planned_for" DATE,
    "completed_at" TIMESTAMPTZ(6),
    "expense_id" UUID,
    "created_by_member_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "shopping_lists_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shopping_lists_expense_id_key" ON "shopping_lists"("expense_id");
CREATE INDEX "shopping_lists_household_id_status_idx" ON "shopping_lists"("household_id", "status");

CREATE TABLE "shopping_list_items" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "shopping_list_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "unit" TEXT,
    "estimated_price" DECIMAL(14,2),
    "actual_price" DECIMAL(14,2),
    "is_purchased" BOOLEAN NOT NULL DEFAULT false,
    "purchased_at" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "shopping_list_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shopping_list_items_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "shopping_list_items_estimated_nonneg" CHECK ("estimated_price" IS NULL OR "estimated_price" >= 0),
    CONSTRAINT "shopping_list_items_actual_nonneg" CHECK ("actual_price" IS NULL OR "actual_price" >= 0)
);

CREATE INDEX "shopping_list_items_shopping_list_id_sort_order_idx" ON "shopping_list_items"("shopping_list_id", "sort_order");
CREATE INDEX "shopping_list_items_household_id_normalized_name_idx" ON "shopping_list_items"("household_id", "normalized_name");

ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_created_by_member_fkey" FOREIGN KEY ("household_id", "created_by_member_id") REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_shopping_list_id_fkey" FOREIGN KEY ("shopping_list_id") REFERENCES "shopping_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
