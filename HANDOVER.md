# Lablo IPTV: relay leg 653 opening prompt (leg 652, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #66 (98b1) is open and armed** at `a66779ab`; the repo is public until the watcher merges it. When this leg ended, 11 checks had passed, 2 were skipped, 6 were running and none had failed. `RELAY pr --run iptv-20261101-214120` shows where it is.
- **Docs commits on top, not pushed** (two handovers, the plan). Push nothing before the merge. If the PR fails, its fix goes on top of them.
- **98c1's code is in the worktree, uncommitted on purpose** (17 files under `apps/web` and `packages/protocol`; copy: the run folder's `98c1.patch`, taken before RELAY.md changed). Nothing has been run on it: no typecheck, no lint, no test. If PR #66 needs a fix, commit that alone with a scoped `git add`.
- Lablo-docs is pushed and clean. Nothing was deployed or migrated in this leg.

## Next, in order
1. **PR #66's merge notice:** bring the worktree up to date with main. It is TV code, so the live check is `https://lablo.net/v1/health` alone. Tick 98b1 in RELAY.md (line ~1340), log it, and set F23 to F25 in `Lablo-docs/security/audit-2026-12.md` to fixed (the headings say "fix written (98b1, leg 651)"; row 98b of "The parts" too).
   - If `engines` fails: the changed checks are `backup.codeUpload` and `backup.restoreCode` in `packages/data/src/check-backup.ts` (`codeProfile`).
2. **Finish 98c1** (RELAY.md, under "98c1. Codes and seats"; the reasons are F27 to F29 in the audit file). Read `git diff` first. Then:
   - **Minutes to hours** (`LOST_LINK_HOURS` 24, `lostLinkHours`, `{hours}`, the page's `hours` prop): `packages/protocol/src/legal.test.ts` 302, 324, 476, 488; `apps/web/test/legal-page.test.ts` 10, 115-117; `lost-code.test.ts` 8, 38-40, 68, 96; `lost-pages.test.ts` 7, 36-37, 147, 191-203; the title at `lost-code.web.test.ts:430`. Set `LEGAL_UPDATED` (`legal-common.ts:32`) to the day. The comment at `apps/web/prisma/schema.prisma:640` still says 60 minutes (the client is generated, not tracked).
   - **New, lost code:** the link's life is at least `BUYER_MAIL_LIMITS.lostMail`'s window; beside `lost-code.web.test.ts:369`, an ask 9 hours after the third mails nothing and the third mail's link still makes the code.
   - **New, test purchases** (beside `licence-paymentwall.web.test.ts:577-604`): with `production: true` a test purchase answers OK and writes nothing, for a household and for an order; with `testUntil` today it counts; the day after it doesn't; a live purchase and a test refund are taken as before. Unit tests of `testPaymentsOpen` in `paymentwall.test.ts` (unset, not a day, over, the last moment, 14 and 15 days ahead). `site-env.test.ts` needs the name in web.md's table, after the Paymentwall keys' row (line ~333).
   - **New, the signed widget text** (beside `paymentwall.test.ts:322`): its sorted text starts with `ag_external_id=`, after which `REVENUE_PAYMENT` can't sort, and holds no product id after `goodsid=` for any address `normalEmail` lets through; a control with capitals shows the check bites.
   - **The watch:** `apps/admin/test/watch.admin.test.ts` `seed()` (139-226) needs a licence for each flagged household and TV and for the under-threshold ones; seat `TV_FAIL` in a household that holds one, and give `TV_HOP` its own, so both ways are covered. New test: all refunded, or ended, leaves only `used-code` and `batch-burst`; counting again brings all nine back. Also seeds at `apps/web/test/daily-pushes.web.test.ts` 147-156, 170 and 240, and `apps/admin/e2e/desk-seed.ts:135-143` (then look at the walk's totals). `home.admin.test.ts`'s `TV_B` holds one already.
   - **Docs:** web.md (item 8 at ~285, the env table, "A test pingback" at ~1396), ADR-016:256, ADR-019:59, architecture.md 2479 and 3014, licence.md:122, admin-panel.md:158, `words.ts:472`'s help, `.env.example:24`, and a case in licence.md's "What support does" for a household whose Lablo code went to somebody else: block the TV, or a new voucher and a refund of the old licence.
   - Then the mutants, `verify:web` and `verify:admin`'s touched parts, the secrets scan and its own PR (it touches `packages/protocol`, so the TV's legal text too).
3. **98d2's last look, after 06:00 UTC:** `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md` 1715-1785 says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
4. **98c2, prices and refunds:** its list is in the audit file (grep `### 98c2`). 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **New, `omar-checklist.md` §2:** should an owner be able to change their Lablo code (a, b or c)? Nothing waits for it.
- **`omar-checklist.md` §2, first item:** how long a TV may run without reaching lablo.net, two questions, answer like "1a 2a". 98b2 waits for it.
- **Also waiting there:** Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered. (98c1 changes one sentence of the privacy text: the lost-code link's time.)
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #66
1. A TV that never reached our server counts its trial by running time too, and its first start can move to an earlier day its clock reads.
2. Any time before 1 December 2026 reads as a clock that isn't set (`LICENCE_EPOCH_MS`).
3. After "Allow", a typed backup code is no longer kept on the TV; its next backup goes under the TV's own ID.
