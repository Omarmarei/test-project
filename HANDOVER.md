# Lablo IPTV: relay leg 669 opening prompt (leg 668, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #76 (99a and 99b) is open and armed** at `a61b3a24` with 20 checks. At 11:56 Cairo: 8 passed, 11 running, none failed. The watcher merges it on green and makes the repo private. It is public until then.
- The tree is clean. The commits after `a61b3a24` are docs and local only: **push nothing until the PR is merged.** No migration, no server change.
- Leg 668 (docs only): `docs/runbooks/tv-session.md` (the open TV checks in one order, 99c first), the finished parents 68, 82, 83, 94, 94a and 95 ticked, a fresh signed Samsung package in `dist/packages/Lablo.wgt` from the PR's code, and the question about the TVs in `omar-checklist.md` §2.

## Next, in order
1. **The PR's notice** (`RELAY pr --run iptv-20261101-214120` shows the state).
   - Merged: merge `origin/main` into the branch. The live check is small, because nothing on lablo.net changes: the watcher's health answer, and the repo private again (`gh repo view Omarmarei/test-project --json visibility`). Tick 99a in `RELAY.md` (line 1438); 99 stays open for 99c. Log it, commit, push.
   - Failed: the likeliest is `engines` (look for `content policy:` in its log) or `e2e/content-policy.spec.ts` by timing.
   - Still pending: there is no other work to fill the time with, so don't look for some.
2. **End the leg as needs-you.** Nothing is left that needs neither Omar nor a TV (checked in legs 667 and 668). Give him, in this order:
   1. "May the relay use your TVs again?" (a) yes: "LG is on", "Samsung is on" or "both are on" (recommended); (b) not yet.
   2. The report's two questions, below.
   3. Vercel's firewall steps, about 3 minutes: part 1 of `Lablo-docs/security/report-2026-12.md`.
3. **When he says a TV is on:** a fresh leg reads `docs/runbooks/tv-session.md` and starts with 99c.

**RELAY.md, this file, commits, PR titles, test names and docs say nothing about what the audit found:** say what the code now does.

## For Omar
- **The security audit is finished and everything it fixed is live on lablo.net** (the TV's part goes with the next TV package). Its report: `Lablo-docs/security/report-2026-12.md`, one page. It starts with Vercel's firewall steps, then Cloudflare's.
- **Two questions in it** (also `omar-checklist.md` §2); nothing waits on them:
  1. Cloudflare Workers Paid, US$5 a month: (a) before the beta, with Neon (recommended), (b) at the first sale.
  2. Should the TV ask "Did your own TV show this code?" when a backup code is typed: (a) no, keep the warning (recommended), (b) yes.
- **Before the beta:** remind him of Neon Launch (he said yes).
- **`omar-checklist.md` §2, still waiting:** one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item).
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The three riskiest changes in PR #76
- Both TV builds refuse whatever the policy doesn't name. Proved in desktop Chromium and Chromium 68; not on a real TV (99c).
- An LG build with a Paymentwall key gets a wider policy by itself, never tried against their real script (75b).
- Every walk of the old-engine harness has a new way to fail: a refusal.
