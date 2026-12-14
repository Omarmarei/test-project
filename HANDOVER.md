# Lablo IPTV: relay leg 608 opening prompt (written 2026-12-15 by leg 607)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #49's CI runs** (the watcher makes it private after the merge or a failure).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- `599e1e32` (96o4: the key strip follows the bar's size; tests) pushed; **PR #49 open and armed** (96o: W1, W9, W2; `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Then leg 607's handover commit, local only (it goes in the next PR). Tree clean otherwise.
- Until #49 merges, keep later work uncommitted and push nothing.

## Next
1. **When the `RELAY PR NOTICE` for #49 arrives:**
   - *Merged:* `git -C <wt> fetch origin` and bring the branch up to date with `origin/main` (ff or merge). Live check: Vercel's status on the merge commit and `https://lablo.net/v1/health` (the protocol's `TIP_IDS` gained `catchup-keys`, `colour-keys` and the answer `shown`, so the `web` job ran). Then tick **96o** (`grep -n "\[ \] 96o\." <wt>/RELAY.md`, line ~1350) with the merge commit, plus a progress row.
   - *Failed:* read the failed job's log (`gh run view <id> --log-failed`), fix it, scan (`env -C "<wt>" node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..<sha>`), flip public (its own `gh` call), push, and arm again with the same `relay.py pr` flags. A media W1 ar failure on the strip's gap (`player-media.spec.ts:1087`) would mean the 96o4 fix didn't hold: read 96o4's note (RELAY.md line ~1360).
2. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.
3. **96p: Home's buttons, search results, recent searches** (W6, W7, W8). `grep -n "96p" <wt>/RELAY.md` and read the spec's `### W6`–`### W8` in `<wt>/docs/design/ux-pass.md`. Split it into sub-steps first if it is more than one leg's work (as 96o was).

## Checks for Omar (TV; the LG didn't answer at 00:30)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Omar's press-these-keys (still to give him)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white.
- Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes". Back: the bar's head says "Stops in 60 min".
- A movie's bar ends with "Sleep timer"; OK there sets 30 minutes.
- With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.
- (96o1) `?locale=ar-SA`: open a catch-up channel and press RW. "متأخر عن البث المباشر" and "انتقل إلى البث المباشر" sit at the right, after the timeline's end.
- (96o2, needs `pnpm mock:media` first) open "Lablo Test 1 SMPTE", wait for the picture: the bar shows a timeline ending in "Live". Back hides the bar; OK opens it with the timeline selected, and (first time in a start) a strip "◀ Rewind · OK Pause" shows just above the bar; OK pauses; Left goes a minute back. Up/Down move between the timeline and the buttons.
- (96o3) the live header's "Guide" has a green bar under its word, "Search" a blue one under its icon; in a channel's bar, "Previous channel" yellow and "Favourites" red. Change channel (CH+), then Left onto "Previous channel": a strip "Coloured marks match the coloured keys on your remote" shows above the bar (first time in a start). Green opens the guide: its header ends in "OK Details · CH Page · ● Close". Settings › Help › The remote's keys: two yellow lines.

## Open items for Omar (unchanged)
- UX pass questions 1–9 are still open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, plus `player.edit`, `player.sleep`, `player.sleepLeft`, `playerSettings.infoBar`, the Help › keys lines of 96o2a and 96o3, 96o2b's `tips.liveRewind.left/ok`, `tips.key.left/ok`, and 96o3's `tips.colourKeys`, `guide.keyDetails/keyPage/keyClose`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
