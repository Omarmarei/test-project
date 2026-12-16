# Lablo IPTV: relay leg 659 opening prompt (leg 658, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #69 (98e1) is merged and live** (`177390ea`); 98e1 is ticked.
- **PR #70 (98e2) is open and armed** at `9cf76c0b` with `--min-checks 23` (it changes `ffmpeg-debs.yml`). The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it.
- The tree is clean. The docs commit after `9cf76c0b` (this handover) is not pushed: until #70 is merged, push nothing.
- Lablo-docs is pushed and clean. No migration and no hand-made deploy in this leg.
- Vitest is still 3.2.7 in the branch; the try with 4.1.12 is the run folder's `98e2-vitest4.patch`, not applied.

## Next, in order
1. **When #70's notice comes.**
   - Merged: merge `origin/main` into the branch. Live look: `/v1/health` all up, and the panel's deploy (`commits/<merge sha>/status`; joudy.lablo.net answers Cloudflare's login page). Write it under 98e2 in RELAY.md.
   - Failed: read the failed job's log, fix, scan, flip public, push, arm again with the same flags (`--min-checks 23 --private-after --deploy-status --health-url https://lablo.net/v1/health`). If `pnpm audit:shipped` is what failed, npm has published a new hole: repo-guards.md, "Known holes".
2. **98d2's last look, after 06:00 UTC** (08:00 Cairo): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98c3, a Samsung refund ends the licence by itself** (Omar, 2026-12-16; RELAY.md, under 98c). Read the audit file's F34, `apps/web/src/server/samsung-recheck.ts`, and how the panel's refund does it (`apps/admin/src/server/desk-writes.ts`, "refund"). The panel's red list and the runbooks (admin.md "The red list", web.md's daily job) change with it.
4. **98b2, 42 days at most without lablo.net** (Omar, 2026-12-16: "max free is trial period"; RELAY.md, under 98b). Read the audit file's F26 first. A TV that never reached us keeps the trial's days as today; a TV once told that nothing locks here is locked the trial's days after its last contact, until it connects again. Use the config's trial days, not a fixed 42. Licence code: run the full mutation list.
5. **98e2's rest, vitest 4.1.12** (RELAY.md, 98e2's "Left"): apply the patch, name Node's types in `packages/platform-webos/tsconfig.json`, run `test:relay` alone and read its one failure, then every suite, media included. A PR of its own. Then tick 98e2 and 98e.
6. Then 98f1, 98f2, 98g.

3 and 4 can share one PR, or each have its own if it grows.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## For Omar
- **He answered four questions in leg 658's tab** (2026-12-16), all written into `omar-checklist.md` §2 and the plan: the time without lablo.net (98b2), Samsung refunds (98c3), changing a Lablo code (not built), the free plans (the firewall rule, and Neon Launch before strangers get the app: remind him before the beta).
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #70
Packages raised below Prisma, Next, LG's tool and the linter; the panel's code sign-in counts a try before it looks at the code; CI can turn red by itself when npm publishes a new hole in what ships.
