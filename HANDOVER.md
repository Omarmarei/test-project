# Lablo IPTV: relay leg 640 opening prompt (leg 639, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #59 (96y) is open and armed at `c730d916`** (`--min-checks 20 --private-after --deploy-status --health-url`). The repo is public until the watcher merges it. State: `relay.py pr --run iptv-20261101-214120`.
- The handover commits after `c730d916` are local only. Push nothing until #59 is merged.
- **96y2 is done** (S6 proved against the real API, 63 mutants killed, TV builds in budget: main.js 491.5 of 500 KB on Tizen). **96y3's papers are done** (ADR-016 §A, architecture.md, the lawyer's list in Lablo-docs, pushed). The worktree is clean.

## Next, in order
1. **When #59's notice says merged:** bring the worktree up to date (`origin/main`), then the live check:
   - `https://lablo.net/v1/health` answers;
   - `https://lablo.net/terms` says "has no free trial until you allow it on the TV", and `/privacy` says "With your consent, Lablo uses" (no "at first start" there); look at `?lang=ar` too.
   - Then tick 96y3 and 96y in RELAY.md. The TV side ships with a store build, so nothing else is live.
   - **If it failed:** read the failed job's log, fix, scan, flip public, push, arm again.
2. **96z** (V5, K1, K2): nothing edited yet. It can be built, uncommitted, while #59's CI runs.
3. Step 98, the security audit, after 96z is merged and live.

## 96z: read only these
- `docs/design/ux-pass.md` lines 218-238 (K1, K2) and 584-594 (V5); `test/store-listings.test.ts`; the store-copy part of the four `docs/store/listing-*.md`; `docs/store/screenshots.md` lines 12-21. V6 is done already (96c).
- **V5's keys today:** `live.recent` (en.ts:261, ar.ts:340, fr.ts:255, es.ts:265), `search.filterLive` (en 337, ar 401, fr 317, es 334), `guides.title` (en 431, ar 844, fr 394, es 420), `settings.guides` (en-settings.ts:187, ar 542, fr 704, es 743). The new tests go into `catalogs.test.ts`' "the words of the UX pass" (line 77).
- **V5's pins to change:** `backup-start.test.ts` 532-559, `search-screen.test.ts` 199 and 204, `e2e/search.spec.ts` 40 and 51, `e2e/guides.spec.ts` 65 and 75, `e2e/backup-logins.spec.ts` 162 and its other language. Code comments that say "Recently watched" can stay.
- **K1 and K2, found while reading:**
  - The English and Arabic listings still say "viewers" and "a kids viewer"; the app says "profile" since G1, and the French and Spanish listings already do. Change those two.
  - "What's new" keeps its "(first release)" heading while `WHATS_NEW` is empty; its quote is free text.
  - "adult-looking" has a twin in each language's "Private and safe" paragraph.
  - Recount the lengths quoted in `listing-en.md`, "Phase 2's features and the length".
- Then: text-fit (the rail and the search filters, ar and fr, Larger text), mutants, the PR (`--min-checks 20`).

## For Omar
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (Lablo-docs `omar-checklist.md` §3, "The consent in plain words"): the texts, and four questions. A TV release is refused until they are answered. Question 1 is still his too, so "Not now (no free trial)" is on the button.
- His older items: `git show bf94c12b:HANDOVER.md`.
