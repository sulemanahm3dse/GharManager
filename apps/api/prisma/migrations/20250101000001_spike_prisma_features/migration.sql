-- Phase 0 spike: prove composite FKs, partial unique indexes, and SKIP LOCKED patterns.
-- Temporary tables only; real domain tables arrive in M002+.

CREATE TABLE IF NOT EXISTS "_spike_parents" (
  "id" UUID PRIMARY KEY,
  "household_id" UUID NOT NULL,
  "name" TEXT NOT NULL
);

CREATE UNIQUE INDEX "uq_spike_parents_household_id"
  ON "_spike_parents" ("household_id", "id");

CREATE TABLE IF NOT EXISTS "_spike_children" (
  "id" UUID PRIMARY KEY,
  "household_id" UUID NOT NULL,
  "parent_id" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE "_spike_children"
  ADD CONSTRAINT "fk_spike_children_parent_household"
  FOREIGN KEY ("household_id", "parent_id")
  REFERENCES "_spike_parents" ("household_id", "id");

CREATE UNIQUE INDEX "uq_spike_children_active_label"
  ON "_spike_children" ("household_id", "label")
  WHERE "active" = TRUE;

CREATE TABLE IF NOT EXISTS "_spike_jobs" (
  "id" UUID PRIMARY KEY,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "locked_at" TIMESTAMPTZ,
  "payload" TEXT NOT NULL
);

CREATE INDEX "ix_spike_jobs_pending" ON "_spike_jobs" ("status") WHERE "status" = 'PENDING';

-- Example claim pattern (documented for Phase 3 jobs):
-- SELECT id FROM _spike_jobs WHERE status = 'PENDING'
--   ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 10;
