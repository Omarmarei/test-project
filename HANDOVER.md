# Lablo IPTV: relay leg 491 opening prompt (written 2026-12-12 by leg 490)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** PRs #20 and #21 (94a) are merged. Main was merged into the branch after #21 (`0dd08d43`).
- The branch is pushed up to `75262fb5` (leg 490's progress row), plus this handover's commit.
- `git -C "<wt>" status` is clean apart from these gitignored paths:
  - `artifacts/`
  - `apps/admin/.next`
  - `apps/admin/.env`
  - `src/generated`
  - `dist/`
- Docker Desktop and `lablo-web-postgres-1` were up at 16:40.

## What leg 490 did (don't redo)
- **Split 94b into 94b1-94b4** in RELAY.md. Grep `94b's parts`: about lines 3815-3905.
  - "Rules for every part":
    - the row preview: `preview` and `do`, with the counts checked;
    - the audit before and after the change;
    - never an email or a code in the audit;
    - one column-grant migration for `lablo_admin`;
    - optional mail and R2 env;
    - outbound requests only through apps/web's senders.
  - `plan-reviewer` found 10 gaps. All are folded in as **Review** lines.
  - 94d's line now carries the reissue re-seal. 94f's line now carries the retention proof and the VAT export.
- **94b1 started:** the TV ID in `@lablo/protocol` (`packages/protocol/src/tv-id.ts` + 9 tests, `1927d2c1`):
  - `tvIdLabel(tvIdHash)` gives `9S6-MQ4-VYR`;
  - `parseTvId` reads one as typed;
  - `tvIdHashStarts` gives the 8 hash starts, so the search is `left("tvIdHash", 8) IN (…)`.

## Your step: finish 94b1
Read RELAY.md from `94b's parts` to the end of `94b1.` (about 70 lines; grep `\*\*94b1\.`). It ends with a "**Left, in order:**" list:
1. **`test:admin`'s main database and the `lablo_admin` login.**
   - Read `apps/admin/test/global-setup.admin.ts` (41 lines), `apps/admin/test/admin-db.ts`, and `apps/admin/e2e/global-setup.ts:27-42` (the LOGIN flip for `lablo_admin_app`).
   - Read `apps/web/test/admin-role.web.test.ts:76-93`.
2. **`mainDb(url)` in `apps/web/admin/index.ts`, and `apps/web/admin/desk.ts`** (the sorter and the reads).
   - The CLI's lookups are in `apps/web/admin/licence-admin.ts` (192 lines). The CLI reads the Lablo code at `licence-cli.ts:525-540` (`readBackupCode`, `deriveHouseholdKey`, `householdKeys`).
   - What counts now: `apps/web/src/server/licence.ts:289` (`codeCover`) and `:328` (`countingLicence`). Removals: `:703` (`seatRemovalsAt`).
3. **The search box** (a client component; never a `?q=`), then the `/household/[id]`, `/tv/[tvIdHash]` and `/order/[id]` pages.
   - Neighbours to copy: `apps/admin/src/server/guarded.ts` (`requirePageSession`, `guardedAction`), `apps/admin/src/app/security/page.tsx`, `apps/admin/src/ui/SecurityForm.tsx`, `ui/words.ts`.
4. **The e2e and its seed**, then the done-when checks: `pnpm verify:admin`, plus `test:web` if apps/web's tests change.

94b is one PR for the whole group, opened at the end of 94b4. Until then, commit each green part to the branch.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security` → step up → Add a passkey.
- **New with 94b (ask at 94b4):** the optional admin env in Vercel `lablo-admin`.
  - Mail: `LABLO_MAIL_SECRET`, the Resend key, `LABLO_MAIL_FROM` and `LABLO_SITE_ORIGIN`.
  - The R2 keys.
- **Not checked by the review:** a legal retention rule against erasing a household's licences. It can go in the lawyer brief.
- Other open items:
  - `LABLO_WEB_PRICES`;
  - the lawyer brief;
  - the Arabic `$US 24.99` display;
  - the Samsung follow-up ticket;
  - step 42's 8 h LG soak;
  - native reviews of fr/es;
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid and Neon Launch.
- The config expires 2027-06-07.
- No secret rotation is pending.
- Legs: cap 700. Leg 491 is next.

## Gotchas from leg 490 not yet elsewhere
- RELAY.md is 935 KB and the archiver moves no steps (its finished steps sit under open parents): only progress rows move. Run it as start step 5 says; it's quick.
