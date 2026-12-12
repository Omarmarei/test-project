-- CreateTable
CREATE TABLE "AdminPasskey" (
    "id" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL,
    "transports" TEXT[],
    "backedUp" BOOLEAN NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "AdminPasskey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminTotp" (
    "id" TEXT NOT NULL,
    "sealedSecret" BYTEA NOT NULL,
    "lastStep" INTEGER,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "AdminTotp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminRecovery" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "AdminRecovery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminSession" (
    "tokenHash" TEXT NOT NULL,
    "factor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stepUpAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "AdminSetup" (
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSetup_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "AdminChallenge" (
    "challenge" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "sealed" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminChallenge_pkey" PRIMARY KEY ("challenge")
);

-- CreateTable
CREATE TABLE "AdminAudit" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "outcome" TEXT NOT NULL,
    "startId" BIGINT,
    "sessionHash" TEXT,

    CONSTRAINT "AdminAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminFailure" (
    "id" BIGSERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminFailure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminLock" (
    "kind" TEXT NOT NULL,
    "failuresInRow" INTEGER NOT NULL DEFAULT 0,
    "lockedAt" TIMESTAMP(3),

    CONSTRAINT "AdminLock_pkey" PRIMARY KEY ("kind")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminRecovery_codeHash_key" ON "AdminRecovery"("codeHash");

-- CreateIndex
CREATE INDEX "AdminAudit_at_idx" ON "AdminAudit"("at");

-- CreateIndex
CREATE INDEX "AdminAudit_action_at_idx" ON "AdminAudit"("action", "at");

-- CreateIndex
CREATE INDEX "AdminFailure_kind_at_idx" ON "AdminFailure"("kind", "at");

-- Written by hand (RELAY step 94a2, docs/design/admin-panel.md "Audit"): Prisma's drift check sees
-- neither triggers nor roles, so apps/admin/test/database.admin.test.ts holds them against Postgres.

-- The audit log is append-only: a row is never changed or removed, not even by the owner's login.
-- The owner could still disable or drop the trigger, which is why the panel never logs in as the
-- owner (below): the trigger is the second guard.
CREATE FUNCTION "AdminAudit_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AdminAudit is append-only: % refused', TG_OP;
END
$$;

CREATE TRIGGER "AdminAudit_no_change" BEFORE UPDATE OR DELETE ON "AdminAudit" FOR EACH ROW EXECUTE FUNCTION "AdminAudit_append_only"();
CREATE TRIGGER "AdminAudit_no_truncate" BEFORE TRUNCATE ON "AdminAudit" FOR EACH STATEMENT EXECUTE FUNCTION "AdminAudit_append_only"();

-- The panel's login, `lablo_admin_app`: it owns nothing, so it can't alter, disable or drop
-- anything, and holds only these grants. It is made with no login: Omar gives it one by hand
-- (psql's `\password`, docs/runbooks/admin.md). A role belongs to the whole server, and a local or
-- CI server holds several test databases, so one that already exists is kept.
DO $$
BEGIN
  CREATE ROLE lablo_admin_app NOLOGIN;
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

-- This database by its own name: it differs between production, the tests and the e2e.
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO lablo_admin_app', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO lablo_admin_app;
-- Factors and sessions: enrolled, used, removed.
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminPasskey", "AdminTotp", "AdminRecovery", "AdminSession" TO lablo_admin_app;
-- The setup token: only `pnpm admin:setup` (the owner) writes one; /setup reads and deletes it.
GRANT SELECT, DELETE ON "AdminSetup" TO lablo_admin_app;
-- WebAuthn challenges: handed out, then taken back once (never changed).
GRANT SELECT, INSERT, DELETE ON "AdminChallenge" TO lablo_admin_app;
-- The audit log: added to and read, nothing else.
GRANT SELECT, INSERT ON "AdminAudit" TO lablo_admin_app;
GRANT USAGE ON SEQUENCE "AdminAudit_id_seq" TO lablo_admin_app;
-- The login limits: failures are added and pruned, the lock set and cleared.
GRANT SELECT, INSERT, DELETE ON "AdminFailure" TO lablo_admin_app;
GRANT USAGE ON SEQUENCE "AdminFailure_id_seq" TO lablo_admin_app;
GRANT SELECT, INSERT, UPDATE ON "AdminLock" TO lablo_admin_app;
