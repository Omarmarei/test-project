# Lablo IPTV: relay leg 612 opening prompt (written 2026-12-15 by leg 611)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: **public only while PR #50's CI runs**; the watcher makes it private after.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree. **PR #50 is open and armed at `9e316da3`** (step 96p: W6, W7, W8; `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). No migration, no server change.
- One local commit after it, **not pushed**: this handover's. Until #50 merges, later work stays uncommitted and nothing is pushed.

## Next
1. **PR #50's notice** (`relay.py pr --run iptv-20261101-214120` shows the state).
   - **Merged:** `git -C <wt> fetch origin`, merge `origin/main` into the branch, check the repo is private and `https://lablo.net/v1/health` is 200, then tick 96p4 and 96p in `<wt>/RELAY.md` (line 1370; 96p is its parent) with a log row. The TV app has no deploy stage before the store submission: say so.
   - **Failed:** read the failed job's log, fix, scan (`env -C <wt> node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`), flip public in its own call, push, arm again with the same flags.
2. **96q** (`RELAY.md` line 1372): L6, Home's "Get more from Lablo" shelf, and L7, "Follow" on a programme's details. Spec: `<wt>/docs/design/ux-pass.md` lines 683-707, and line 92 (L6's default: the Prayer times tile only on Arabic or Gulf TVs). First check with `git log` that none of it exists, then split it into parts in the plan as 96p was. **Budgets are tight:** main.js (Tizen) 491.5 of 500 KB, the query worker 153,328 of 153,600 bytes (272 left). Plan for a lazy file, or for no query-worker code, before building.

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p1) `pnpm mock` + `pnpm dev`: header › Home; UP from the first shelf: the live header's buttons, with "Live TV" where "Home" was. RIGHT to the gear, OK: Settings; Back: Home, on the gear. DOWN: the first shelf. Green on Home: the guide. In Arabic the buttons run from the right.
- (96p2) header › Search, "All", type `lablo test`: the channel tiles show their numbers in the corner (the two "Lablo Test 1 SMPTE" are 1 and 12) and the programme on now under the name. Settings › Larger text: "Lablo Sports T… HD" keeps its HD.
- (96p3) Search, type `lablo`, open a tile, Back until the live screen, open Search again: "Recent searches" lists `lablo`; OK on it searches it. Empty the field: the list is back; its last row clears it.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a). W8 follows the spec's default (ux-pass.md:88): searches stay on this TV, per profile, never backed up or synced.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL` is set on the site's Vercel project (seen in the daily run's `counts.env`); whether the admin project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, plus `search.recent` and `search.recentClear` (ar: "عمليات البحث الأخيرة", "مسح عمليات البحث الأخيرة").
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96p3 (recent searches) finished and committed; 94f6's live check passed on production (daily run ok at 06:07 UTC), so **94f is done**; 96p4's checks, the Chromium 68 self-test and 58 mutants are green.
- The 3 riskiest changes in PR #50: `viewers.ts` reads and writes the optional lists in one loop (every viewer switch uses it); `backupDoc` leaves the recent searches out of what is sent; Home has a new focus zone above its shelves.
- The background security review of `c4ef3f45` did not complete (HTTP 429; `C:/Users/Omarm/.claude/security/log.txt`).
- This leg's gotchas are in memory ("Leg 611" in the data-layer, parser-test, old-engine-walk and UI-test notes).
