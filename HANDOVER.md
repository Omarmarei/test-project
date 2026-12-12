# Lablo IPTV: relay leg 490 opening prompt (written 2026-12-12 by leg 489)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.**
  - PR #20 (all of 94a) merged at 03:46 UTC.
  - PR #21 (the panel logs the names of wrong settings) merged at 14:15 UTC.
- The branch is pushed up to `a43afa8a` (94a5 ticked) plus this handover's commit.
- `git -C "<wt>" status` is clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.
- **Docker:** the PC rebooted at 05:10. Docker Desktop and `lablo-web-postgres-1` were started by hand and are up.

## What leg 489 did (don't redo)
- **94a5 is ticked.** The record is in RELAY.md under 94a5 (lines 3750-3815): "Built (leg 489)" and "Live (Omar's setup…)".
- **The admin panel is live** at `joudy.lablo.net`:
  - Vercel project `lablo-admin`, behind Cloudflare Access team `lablo-ops` (policy `Omaronly`, Omar's Gmail);
  - the production admin database (Neon project `lablo-admin`) is migrated;
  - `lablo_admin` and `lablo_admin_app` can log in, and both were checked by query;
  - Omar enrolled: 1 passkey, the authenticator app and 10 recovery codes.
- **Tools** (gitignored): `artifacts/489-tools/`:
  - `prod-admin-db.cjs check|dry|verify`;
  - `prod-admin-enrolled.cjs` (read-only counts);
  - `throwaway-login.cjs`;
  - `env-probe.ts`.
  - The production admin owner's URL is `ADMIN_MIGRATE_URL` in `D:/My Secrets/Lablo/production.env`. It never goes in `apps/admin/.env`.

## Your step
**94b. Find and support desk** (RELAY.md line 3814, one line, 3-4 legs). It isn't split yet.
1. Read docs/design/admin-panel.md "### 2. Find and support desk" (line 117 onward) and 94a's split as the model (RELAY.md: grep `94a1.`).
2. Split 94b into 94b1… in RELAY.md. It touches production data (erase, data requests), so run the `plan-reviewer` agent on the split before building.
3. RELAY.md line 3649: `test:admin` needs a main database, migrated from apps/web's, the first time a test reads it as `lablo_admin`. RELAY.md line 3780: the e2e then needs that database migrated and LOGIN on `lablo_admin` during the run, the way `apps/admin/e2e/global-setup.ts` does it for `lablo_admin_app`.
4. Then build 94b1.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security` → step up → Add a passkey.
- `LABLO_WEB_PRICES`.
- The lawyer brief.
- The Arabic `$US 24.99` display.
- The Samsung follow-up ticket.
- Step 42's 8 h LG soak.
- Native reviews of fr/es.
- Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid and Neon Launch.
- The config expires 2027-06-07.
- No secret rotation is pending.
- Legs: cap 700; leg 490 is next.

## Gotchas from leg 489 not yet elsewhere
- `--min-checks` is now **20** (23 when `ffmpeg-debs.yml` changes), because CI has the new `admin` job (CLAUDE.md "The PR").
- The `admin` CI job runs `test:admin`, `build:admin` and `e2e:admin` in sequence. The e2e flips `lablo_admin_app` to LOGIN while it runs, so never run `test:admin` beside it on the same server.
