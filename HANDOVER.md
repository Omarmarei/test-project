# Lablo IPTV: relay leg 607 opening prompt (written 2026-12-14 by leg 606)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, **not pushed** (they all go in 96o's PR at 96o4): `a005453f` 96o1 (W9), `4f38aa02` 96o2a, `174d1d3f` 96o2b (W1), `e2ae9854` 96o3 (W2), then leg 606's handover commit. Tree clean. 96o1–96o3 ticked.

## Next
1. **96o4: checks and the PR** (`grep -n "96o4" <wt>/RELAY.md`; read 96o2's notes and 96o3's note, the lines just above it). Already green locally after 96o3: lint, typecheck, whole `pnpm test`, `build:tv` (main.js 487.0 KB Tizen), `colour-keys.spec.ts`, `text-fit-detector.spec.ts`. Still to run, one spec at a time: live-rewind, guide-catchup-seek, live-start-over, favourites, channel-edit-screens, player-media (media; `pnpm mock:media` first), tips.spec (96o3 adds a strip when the focus lands on a marked bar button: check no tips test changes), guide.spec and guide-density (96o3's key line in the guide header), text-fit ar/fr with Larger text (the guide header's key line, the live header's Guide padding change in `live.css`), then `verify:engines --self-test` (Button and row CSS changed). Mutants (write the list first): W1's (leg 604's list under 96o4's line, plus 96o2b's at the end of its note), and 96o3's: `markFocused`'s `info.peek()` check removed, the dim-previous check removed, the `info` effect removed, `ACTION_KEYS.favourite` dropped, the Button bar's `bottom`/`left` back to the corner. `backToLive`'s `liveKeys = true` has no unit test: add one or count it as not killed. The PR: `--min-checks 20` (the protocol changed: the `web` job runs).
2. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 606 decided (beyond the plan's note)
- The guide's key line sits at the end of the header's details line, not under the grid (14 px left there; `GUIDE_VISIBLE` and its pins untouched).
- The `colour-keys` tip is a key strip above the info bar, offered when the focus rests on "Previous channel" (only when it works) or "Favourites" with the bar up; a play's first bar (focus on the second button) never offers it, so W1's `catchup-keys` keeps the media e2e's first start.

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
