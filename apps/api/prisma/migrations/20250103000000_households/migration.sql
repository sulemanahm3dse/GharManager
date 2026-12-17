-- M003: households, members, invitations, audit, idempotency

CREATE TABLE "households" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'PKR',
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
  "auto_copy_budget" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "purge_after" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "households_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_households_currency_pkr" CHECK ("currency" = 'PKR')
);

ALTER TABLE "households"
  ADD CONSTRAINT "households_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "household_members" (
  "id" UUID NOT NULL,
  "household_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role" "MemberRole" NOT NULL,
  "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
  "display_name" TEXT,
  "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removed_at" TIMESTAMPTZ(6),
  "removed_by_member_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "household_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "household_members_household_id_user_id_key" ON "household_members"("household_id", "user_id");
CREATE UNIQUE INDEX "household_members_household_id_id_key" ON "household_members"("household_id", "id");
CREATE INDEX "household_members_user_id_idx" ON "household_members"("user_id");
CREATE INDEX "ix_household_members_active_user" ON "household_members"("user_id") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "uq_household_one_active_owner"
  ON "household_members"("household_id")
  WHERE "role" = 'OWNER' AND "status" = 'ACTIVE';

ALTER TABLE "household_members"
  ADD CONSTRAINT "household_members_household_id_fkey"
  FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "household_members"
  ADD CONSTRAINT "household_members_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "invitations" (
  "id" UUID NOT NULL,
  "household_id" UUID NOT NULL,
  "invited_by_member_id" UUID NOT NULL,
  "role" "MemberRole" NOT NULL,
  "email" CITEXT,
  "token_hash" TEXT NOT NULL,
  "max_uses" SMALLINT NOT NULL DEFAULT 1,
  "use_count" SMALLINT NOT NULL DEFAULT 0,
  "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "last_accepted_by_user_id" UUID,
  "last_accepted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_invitations_role_not_owner" CHECK ("role" <> 'OWNER'),
  CONSTRAINT "ck_invitations_max_uses" CHECK ("max_uses" >= 1 AND "max_uses" <= 10),
  CONSTRAINT "ck_invitations_use_count" CHECK ("use_count" >= 0 AND "use_count" <= "max_uses")
);

CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");
CREATE INDEX "invitations_household_id_status_idx" ON "invitations"("household_id", "status");

ALTER TABLE "invitations"
  ADD CONSTRAINT "invitations_household_id_fkey"
  FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invitations"
  ADD CONSTRAINT "invitations_invited_by_member_fkey"
  FOREIGN KEY ("household_id", "invited_by_member_id")
  REFERENCES "household_members"("household_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invitations"
  ADD CONSTRAINT "invitations_last_accepted_by_user_id_fkey"
  FOREIGN KEY ("last_accepted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL,
  "household_id" UUID,
  "actor_user_id" UUID,
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" UUID,
  "before" JSONB,
  "after" JSONB,
  "request_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_logs_household_id_created_at_idx" ON "audit_logs"("household_id", "created_at" DESC);
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_household_id_fkey"
  FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "idempotency_keys" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "household_id" UUID,
  "route" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "request_hash" TEXT NOT NULL,
  "status" "IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "response_code" SMALLINT,
  "response_body" JSONB,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "idempotency_keys_user_id_route_key_key" ON "idempotency_keys"("user_id", "route", "key");

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "idempotency_keys_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "idempotency_keys_household_id_fkey"
  FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
