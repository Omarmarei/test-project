# Lablo IPTV: relay leg 662 opening prompt (leg 661, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #73 (vitest 4) is merged** (`55359793`), the repo is private again, lablo.net's health is all up. **Vercel posted no deploy for that merge** (its check suite stayed `queued`, no commit status after 15 minutes). Production runs `455a073a`'s build; #73 changes nothing that ships.
- **98d is ticked:** 98d2's last look passed.
- **98f1 is built and green, not pushed:** `a26a9c83` (code and tests) and `379600fd` (plan) sit on the branch on top of `origin/main`. Checked: lint, typecheck, the unit suite (23,643), `build:tv`. No PR is open, so pushing is free.
- The tree is clean. Lablo-docs is pushed and clean. No migration and no hand-made deploy in this leg.

## Next, in order
1. **Look at Vercel first:** `gh api repos/Omarmarei/test-project/commits/55359793/status` (use the full sha) and `.../check-suites`. If it is still `queued`, go on: 98f1's merge deploys both apps. If that merge gets no deploy either, end the leg as needs-you: there is no Vercel login on this PC, so Omar has to look at the project's Deployments page.
2. **98f1, what is left** (RELAY.md line 1411 on, "Left, in order"):
   - The mutation list, written before the run: `artifacts/mutate98f1.py` (copy the shape of `artifacts/mutate98e2.py`). The code: `packages/data/src/download-limits.ts`, `gunzip.ts` (`inSteps`), `gunzip-sync.ts`, `sync-run.ts` (`openSlot`, `sealDoc`), `ingest.ts` and `epg-ingest.ts` (grep `limits`), `epg-sources.ts` (`slice`); `packages/core/src/xmltv.ts` (`parseXmlAttributes`, `MAX_ID`, `MAX_TIME`, `MAX_ICON`), `text.ts` (`trimEndOf`), `m3u.ts` (`MAX_PLAYLIST_GUIDES`), `epg-match.ts` (`again`, `MAX_DECLARED`, `MAX_CHANNEL_NAMES`), `epg-guide.ts` (`ownProgramme`), `xtream.ts` (`MAX_CATEGORIES`). Leave out mutants that would loop for ever in `parseXmlAttributes`.
   - `pnpm bench` on the guide and gzip cases, at `e2db11be` and now: the new reader and the 32 KB steps must not slow a 300 MB guide.
   - The e2e specs that refresh sources and guides, and `pnpm test:media`.
   - The docs: architecture.md §1.4 and §1.5, ADR-018 if it names a section's size.
   - The PR: scan, flip public, create, arm with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. A path-filtered run reports skipped jobs too.
3. **When it is merged:** merge `origin/main`, look at both Vercel deploys and `/v1/health`, change "built, not merged" to "live" for F41 to F44 in the audit file, tick 98f1.
4. Then 98f2 (`Lablo-docs/security/audit-2026-12.md` lines 139-140, and `map-2026-12/tv.md` doubts 8, 12 and 15), then 98g.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## For Omar
- **Nothing new to decide.**
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in 98f1 (for the PR's three lines)
- A download now ends by itself: 3 minutes of silence, 20 minutes of waiting in all, 512 MB, 1,000,000 items. A very slow line with a very large guide fails where it once finished.
- A guide's tags are read by new code instead of a pattern (compared with the pattern on random texts and on every character).
- A playlist's guides past the 20th are no longer read, and a synced section over 8 MB of JSON is neither opened nor sealed.
