# Lablo IPTV: relay leg 604 opening prompt (written 2026-12-14 by leg 603)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #48's CI runs**. The watcher makes it private after the merge or a failure.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #48 is open and armed** (96n: W4, W3, W5; head `65760cb6`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). `RELAY pr --run iptv-20261101-214120` shows its state.
- HEAD = leg 603's handover commit (RELAY.md: the 96o split, progress rows; HANDOVER.md) on top of `65760cb6`. It is not pushed: never push it alone while #48 is open.
- **Uncommitted on purpose** (built and green, waiting for #48's merge): `apps/tv/src/player/player.css`, `e2e/live-rewind.spec.ts`, `e2e/guide-catchup-seek.spec.ts`. That is 96o1 (W9). A copy is in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96o1.patch`.

## When the PR notice arrives
- **Merged:** bring the worktree up to date (`git -C <wt> fetch`, merge `origin/main` into the branch; the uncommitted 96o1 files don't conflict with #48). Check the deploy and `https://lablo.net/v1/health` (the watcher reports both). Tick 96n4 and 96n in RELAY.md (`grep -n "96n4\." <wt>/RELAY.md`) with a note. Then commit 96o1: tick it (`grep -n "96o1\." <wt>/RELAY.md`, reword "Built and green, NOT committed" to Done) and add a progress row. Message `fix(tv): "behind live" and "Go live" at the live end in Arabic (step 96o1, W9)`.
- **Failed:** stash or park the 96o1 files first (the patch exists), read the failed job's log, fix it, scan (`env -C "<wt>" node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..<sha>`), flip the repo public in its own `gh` call, push, and run `RELAY pr` again with the same flags. Check ARMED's sha.

## Next
1. **96o2, W1: live pause and rewind shown** (`grep -n "96o2\." <wt>/RELAY.md`). Read the line after it ("Where it lives"): it gives the player-state.ts line numbers. Then read the spec `docs/design/ux-pass.md` `### W1` (lines ~406–422). Question 4 is open, so build option (a). Write the failing tests first (player-state.test.ts: the catch-up channel's bar focuses `seek/0` at the live edge; OK holds; LEFT rewinds with the bar up; a channel without catch-up keeps today's bar; a zap's bar keeps UP/DOWN zapping). The e2e re-walks: grep `player/actions/` in `e2e/` for specs that open a catch-up channel (live-rewind:112 `OK → player/actions/1` becomes `player/seek/0`).
2. 96o3 (W2, colour-key bars), then 96o4 (checks and the PR, `--min-checks 20`).
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 603 learned (beyond memory)
- 96n4's checks were all green locally: player-media (media) 26/26, including 66f this time.
- The secrets scan must run from the worktree (memory `iptv-secrets-scan-range`, updated).
- In Arabic, W9 draws "Go live" at the top right, but focus still reaches it by LEFT from "Edit" (drawn bottom left): zone order is unchanged. That is the `[needs TV]` check in 96o4. If it feels wrong on a TV, the zone order changes in 96o4.

## Omar's press-these-keys (96n2 + 96n3, still to give him)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white.
- Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes". Back: the bar's head says "Stops in 60 min".
- A movie's bar ends with "Sleep timer"; OK there sets 30 minutes.
- With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.
- (96o1) `?locale=ar-SA`: open a catch-up channel and press RW. "متأخر عن البث المباشر" and "انتقل إلى البث المباشر" sit at the right, after the timeline's end.

## Open items for Omar (unchanged)
- UX pass questions 1–9 are still open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, plus `player.edit`, `player.sleep`, `player.sleepLeft`, `playerSettings.infoBar`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
