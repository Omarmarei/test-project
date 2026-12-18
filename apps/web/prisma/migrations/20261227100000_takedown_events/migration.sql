-- The takedown register's hours and the reason for a block (legal Task 13). Only additions: new
-- columns with defaults or NULL, a new table, new CHECKs that every existing row passes, and grants.

-- A notice may name a host, a Lablo code or a seller (`about`); it comes from a notice, an official
-- order or our own finding (`source`, a finding with its facts); an address marked as known to
-- infringe is never offered for a lift (`known`). A notice about a code names the code's household
-- by its ID (a Lablo code itself is never stored: the desk derives the ID in the browser); a notice
-- about a seller names the seller. Either is in `named` and may name no host; such a notice blocks no address, so its action is `none` or
-- `pending`. `pending` is a notice not decided yet: its decision is a `decided` event.
ALTER TABLE "Takedown" ALTER COLUMN "host" DROP NOT NULL,
ADD COLUMN "about" TEXT NOT NULL DEFAULT 'host',
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'notice',
ADD COLUMN "facts" TEXT,
ADD COLUMN "known" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "named" TEXT;

-- Written by hand: the drift check doesn't see a CHECK, so database.web.test.ts holds a refusal
-- test for each.
ALTER TABLE "Takedown" DROP CONSTRAINT "Takedown_action",
ADD CONSTRAINT "Takedown_action" CHECK ("action" IN ('blocklist', 'kill', 'none', 'pending')),
ADD CONSTRAINT "Takedown_about" CHECK ("about" IN ('host', 'code', 'seller') AND ("about" = 'host') = ("named" IS NULL) AND ("about" <> 'host' OR "host" IS NOT NULL) AND ("host" IS NOT NULL OR "action" IN ('none', 'pending'))),
ADD CONSTRAINT "Takedown_named" CHECK ("named" IS NULL OR (char_length("named") <= 200 AND btrim("named") <> '' AND "named" !~ '[[:cntrl:]]' AND ("about" <> 'code' OR "named" ~ '^[A-Za-z0-9_-]{43}$'))),
ADD CONSTRAINT "Takedown_source" CHECK ("source" IN ('notice', 'order', 'finding')),
ADD CONSTRAINT "Takedown_facts" CHECK (("source" <> 'finding' OR "facts" IS NOT NULL) AND ("facts" IS NULL OR (char_length("facts") <= 1000 AND btrim("facts") <> '')));

-- What happens to a notice later, one row each: the hour it came (`received`), the decision with
-- who made it and, for `none`, why (`decided`), the hour its block took effect (`live`), an
-- objection passed on (`objection`), a block lifted, with why (`removed`). Rows are never changed or
-- deleted. Notices recorded before this table have no events: the page says "before the hours were
-- kept".
CREATE TABLE "TakedownEvent" (
    "id" TEXT NOT NULL,
    "takedownId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "by" TEXT NOT NULL,
    "reason" TEXT,
    "action" TEXT,
    "ruleId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TakedownEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TakedownEvent_takedownId_idx" ON "TakedownEvent"("takedownId");

ALTER TABLE "TakedownEvent" ADD CONSTRAINT "TakedownEvent_takedownId_fkey" FOREIGN KEY ("takedownId") REFERENCES "Takedown"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TakedownEvent" ADD CONSTRAINT "TakedownEvent_id" CHECK ("id" ~ '^e[0-9a-f]{32}$'),
ADD CONSTRAINT "TakedownEvent_kind" CHECK ("kind" IN ('received', 'decided', 'live', 'objection', 'removed')),
ADD CONSTRAINT "TakedownEvent_at" CHECK ("at" >= TIMESTAMPTZ '2026-01-01 00:00:00+00'),
ADD CONSTRAINT "TakedownEvent_by" CHECK (char_length("by") <= 80 AND btrim("by") <> '' AND "by" !~ '[[:cntrl:]]'),
ADD CONSTRAINT "TakedownEvent_reason" CHECK (("reason" IS NULL OR (char_length("reason") <= 500 AND btrim("reason") <> '')) AND ("kind" NOT IN ('objection', 'removed') OR "reason" IS NOT NULL) AND ("kind" <> 'decided' OR "action" <> 'none' OR "reason" IS NOT NULL)),
ADD CONSTRAINT "TakedownEvent_action" CHECK (("kind" = 'decided') = ("action" IS NOT NULL) AND ("action" IS NULL OR "action" IN ('blocklist', 'kill', 'none'))),
ADD CONSTRAINT "TakedownEvent_rule" CHECK (("action" IS NOT DISTINCT FROM 'kill') = ("ruleId" IS NOT NULL) AND ("ruleId" IS NULL OR "ruleId" ~ '^[a-z0-9-]{1,40}$'));

-- Why the panel blocked a TV or froze a household: the closed list of the terms (article 19.2):
-- an official order or a law, a notice or our clear knowledge, security, or misuse. Set only while
-- the block or the freeze is (NULL for those made before this column: the TV shows no reason).
ALTER TABLE "Trial" ADD COLUMN "blockedWhy" TEXT;
ALTER TABLE "Household" ADD COLUMN "frozenWhy" TEXT;
ALTER TABLE "Trial" ADD CONSTRAINT "Trial_blockedWhy" CHECK (("blockedWhy" IS NULL OR "blockedWhy" IN ('order', 'notice', 'security', 'misuse')) AND ("blockedWhy" IS NULL OR "blockedAt" IS NOT NULL));
ALTER TABLE "Household" ADD CONSTRAINT "Household_frozenWhy" CHECK (("frozenWhy" IS NULL OR "frozenWhy" IN ('order', 'notice', 'security', 'misuse')) AND ("frozenWhy" IS NULL OR "frozenAt" IS NOT NULL));

-- The panel writes as `lablo_admin` (admin-role.web.test.ts holds each grant): every column of a
-- create (Prisma 7 writes each defaulted one), no UPDATE and no DELETE on the register; the reason
-- beside the block and the freeze it already writes.
GRANT INSERT ("about", "source", "facts", "known", "named") ON "Takedown" TO lablo_admin;
GRANT INSERT ("id", "takedownId", "kind", "at", "by", "reason", "action", "ruleId", "createdAt") ON "TakedownEvent" TO lablo_admin;
GRANT UPDATE ("blockedWhy") ON "Trial" TO lablo_admin;
GRANT UPDATE ("frozenWhy") ON "Household" TO lablo_admin;
