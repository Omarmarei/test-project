# Lablo IPTV: relay leg 610 opening prompt (written 2026-12-15 by leg 609)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: **private**, no PR open.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- PR #49 (96o) **merged** by the watcher (`6b9efea5`); live check done (Vercel success on the merge commit, health ok); 96o ticked.
- Local commits, **not pushed** (they go out with 96p's PR at 96p4): `3a197d11` (leg 608 handover), `4076a237` (merge of origin/main), `5785cd3d` 96p1 (W6, Home's header buttons), `ff615819` 96p2 (W7, search tiles: number, programme on now, `keepEnd`), then this handover's commit. Clean tree.

## Next
1. **94f6's live check, after 2026-12-15 06:00 UTC (08:00 Cairo):** a read-only query should show `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f. Before 06:00 UTC, skip it and do 2.
2. **96p3 (W8, recent searches):** `grep -n "96p3" <wt>/RELAY.md`; spec `### W8` in `<wt>/docs/design/ux-pass.md` lines 501–511 (a per-viewer profile field: the new-field touch list in memory, legs 195/209; "backup and sync per open question 4": read that question in ux-pass.md's questions section, legs build option (a) while it's open). **Sizes:** main.js Tizen is at **489.8 of 500 KB** and Search is in main.js; the query worker was at 149.4 of 150 KB (96p2 didn't touch it). Measure early.
3. **96p4:** lint, typecheck, `pnpm test`, `build:tv`, touched e2e one spec at a time (home, search, channel-edits, text-fit, hero shots, backup-api), then the mutants: `python -X utf8 -I <rd>/mutants-96p.py "<wt>" "<log dir>"` (M1–M19 for 96p1, M20–M36 for 96p2, all checked to apply once; add 96p3's before any run), then the PR (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p1) `pnpm mock` + `pnpm dev`: header › Home; UP from the first shelf: the live header's buttons with "Live TV" where "Home" was. RIGHT to the gear, OK: Settings; Back: Home, on the gear. DOWN: the first shelf. Green on Home: the guide. In Arabic the buttons run from the right.
- (96p2) header › Search, "All", type `lablo test`: the channel tiles show their numbers in the corner (the two "Lablo Test 1 SMPTE" are 1 and 12) and the programme on now under the name; Settings › Larger text: "Lablo Sports T… HD" keeps its HD.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar (unchanged)
- UX pass questions 1–9 open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 607's list (96p1 and 96p2 added no words).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Gotchas found this leg (not yet elsewhere)
- 96p2 took two choices away from the spec on purpose (the number from `Live.placeOf`, not the query worker; `keepEnd` keeps only tags `/^[A-Z0-9+]{1,4}$/`): see 96p2's note in RELAY.md before changing either.
- Help › keys in en-XA fits with no row to spare (leg 608): 96r must not add a row there without making room. W6's "Back from Movies opened on Home returns to Home" line went to 96r.
