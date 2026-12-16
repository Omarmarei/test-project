# Lablo IPTV: relay leg 670 opening prompt (leg 669, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

**Omar said "lg is on" at about 12:05 Cairo. Go to the TV first; it may go off at any time.**

## State
- PR #76 (99a, 99b) is merged (`8febf00e`), its deploy good, health 200, the repo private. 99a is ticked. No PR is open. The branch holds `main` and is pushed; the tree is clean.
- **The LG answered at 12:07:** OLED55A1PVA, port 9922 open (both addresses are in the memory note on the LG); `com.lablo.iptv` installed, no lab. The mock isn't running.
- **The package is ready, no build needed:** `dist/packages/com.lablo.iptv_1.1.0_all.ipk` (11:58) is from the same code as `main`. It is not on the TV yet.

## Next, in order
1. **99c on the LG.** Read `docs/runbooks/tv-session.md` (60 lines) and follow it: is it there, install over the old app, inspector, **mute**, then the five checks under "1. 99c". Pass: `refused: 0`. A row in `docs/spikes/results.md` (a new "From the LG TV (2026-12-16, leg 670)" section; the last LG one is lines 329–335), then a line under 99c in `RELAY.md` (line 1448). Don't tick 99c: the Samsung's half stays open.
   - Refused something: the fix is in `tools/build/src/content-policy.ts` with its test and a seeded failure, then a PR as usual.
2. **The LG's leftovers,** the runbook's part 3:
   - the store country: `docs/spikes/results.md` lines 384–389 have the exact luna call. If it answers, adding it to `packages/platform-webos` is a small code step (Tizen's is `tizenServiceCountry`); if it is refused, write that down and close it;
   - the licence pages: `Lablo-docs/omar-checklist.md` §6 (from line 437; take only the entries about a TV).
3. **Step 42's 8 h soak on the LG** only if the TV stays on into the evening: `RELAY.md` line 562, results.md lines 329–335 (why the last one was lost), `artifacts/434-tools`.
4. Then everything left needs the Samsung, both TVs at once, or Omar: end as needs-you. Ask him to say "Samsung is on" or "both are on" when they are.

**RELAY.md, this file, commits, PR titles, test names and docs say nothing about what the audit found:** say what the code now does.

## Omar's answers of 2026-12-16 (written into the plan and `omar-checklist.md` §2)
- The relay may use his TVs again, whenever he says one is on.
- Cloudflare Workers Paid: "after publishing to stores". Remind him when a store has published the app (RELAY step 47), not before.
- The backup code's screen keeps its warning; no extra question.

## For Omar, still open (nothing waits on these)
- **Vercel's firewall rule, about 3 minutes:** part 1 of `Lablo-docs/security/report-2026-12.md`. He was asked on 2026-12-16 and hasn't said it is published. When he does, check that lablo.net and joudy.lablo.net still answer.
- **Before the beta:** remind him of Neon Launch (he said yes).
- **`omar-checklist.md` §2:** Cloudflare's one rule; one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item).
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- His older items: `git show bf94c12b:HANDOVER.md`.
