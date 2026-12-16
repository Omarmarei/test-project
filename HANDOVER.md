# Lablo IPTV: relay leg 650 opening prompt (leg 649, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #64 (98d4) is merged** (`fc359706`); lablo.net's health answers 200, the repo is private. No PR is open. Its merge changed nothing on relay.lablo.net (deployed by hand).
- **98d4's second part is committed, not pushed:** `79d169a9`, then this handover's commit. Nothing is uncommitted. What it does: RELAY.md line 1355 on; why: F20 to F22 in the audit file.
- **Green with it:** lint, typecheck, the unit suite (23,542), `test:relay`, `load:relay`, 14 mutants (2 on workerd).
- **relay.lablo.net still runs the version from 2026-12-09** (`c77467bc`, the one to roll back to). **Don't deploy it before the second PR is merged.**
- Lablo-docs is pushed and clean.

## Next, in order
1. **The second PR:** scan (`origin/relay/iptv-20261101-214120..HEAD`), push, flip public alone, `gh pr create` (the form of the run folder's `pr-98d4.md`), arm with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **The push starts an automatic security review in the session:** read its points against the code before the relay's deploy. It was right three times in leg 649.
3. **After that merge, the relay's deploy** (98d3, 98d4): `pnpm --dir apps/relay exec wrangler deploy` (login and dry run checked in leg 649; no migration; no word needed). Note the version id.
4. **Its live check:** `node "<run folder>/live-relay.mts" https://relay.lablo.net` (passed on local workerd; every line must say ok). "ended already, by the edge" after the text is fine too. Then one line in runbook relay.md "Checked on Cloudflare", tick 98d3 and 98d4 in RELAY.md, log them, and in `Lablo-docs/security/audit-2026-12.md` set both rows of "The parts" to live and F14 to F22 to fixed.
5. **98d2's last look:** after 06:00 UTC, `stored` in `JobRun('daily').counts` on production (read-only). Tick 98d when 98d1 to 98d4 are done.
6. **98b, trial resets:** the list is the audit file's "98b. Trials" (line 105 on), each doubt's detail in `map-2026-12/tv.md` from its "Doubts" (line 412) and `licence.md` doubts 2, 12 and 16. One leg for the runs, one for the fixes.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Gotchas of this leg
- `wrangler dev` may not start while the unit suite runs: run the relay's tests after it, not beside it.
- `load:relay` failed once because its 75 joins crossed the clock's minute (the local limiter counts by it); the test now waits for the next minute.
- `room.ts` `end` may run from three places at once (the alarm, a telling, a late frame): anything that restarts the object goes through `cut`.

## For Omar
- **Waiting in `omar-checklist.md` §2:** Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay (with the clicks); the relay's plan, Free or Workers Paid (a or b; its numbers were corrected in leg 649: about 300 homes an hour each, not 25); the database's plan (a or b); one look in the website's Vercel log.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
