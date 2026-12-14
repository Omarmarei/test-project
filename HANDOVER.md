# Lablo IPTV: relay leg 605 opening prompt (written 2026-12-14 by leg 604)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- PR #48 (96n) merged by the watcher (7e6c395d), merged into the branch (bf4eb3a1); Vercel success, `/v1/health` ok. 96n4 and 96n are ticked.
- Local commits, **not pushed** (they go in 96o's PR at 96o4): `a005453f` 96o1 (W9), `4f38aa02` 96o2a (W1's live seek bar), then leg 604's handover commit. Tree clean.

## Next
1. **96o2b: W1's tip** (`grep -n "96o2b" <wt>/RELAY.md`: the line says what it touches). Read `docs/design/ux-pass.md` lines 410–413 (the tip bullet) and `apps/tv/src/tips/tips.ts` 86–101 (the cards) and `TipStrip.tsx`. The new tip's id goes into `packages/protocol`'s telemetry buckets: grep `keyboard-phone` to find each place an id is listed (the `web` CI job may then run). Offer it the first time the live seek bar shows (`player.liveSeek` in `apps/tv/src/player/player-state.ts`). Then tick 96o2.
2. 96o3 (W2, colour-key bars), then 96o4: checks and the PR (`--min-checks 20`). For 96o4's W1 mutants (write the list first): `liveSeekProgramme`'s conditions (picture state, `target === playing`, `holding`, `archive`), `openOnLiveSeek` in OK/INFO/RIGHT, `onLiveSeek` OK → `pauseLive` and LEFT → `rewindLive`, `liveKeys` in UP/DOWN, `hideInfo`'s focus move, `seekBar(false)` keeping the zone, the zap's `liveKeys = false`. **`backToLive`'s `liveKeys = true` has no unit test yet**: add one (on the timeline, LEFT, then FF back to now before the keys rest: focus stays `seek/0`, UP doesn't zap) or count that mutant as not killed. The W1 e2e is in `player-media.spec.ts` (media, `LABLO_E2E_MEDIA=1 … --project=playback-media`); the whole media spec was 28/28 locally (8.2 min).
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 604 learned (beyond memory)
- W1 uses its own option `liveProgramme` (main.tsx wires it to `heldProgramme`'s function), not `heldProgramme`: 66d/66e's unit tests pin every `heldProgramme` call (`t.asked`), and the bar asks once a second.
- The Help › keys lines name the channel badge's word ("Replay" / «إعادة» / Revoir / Repetir); French has NBSP before ":".

## Omar's press-these-keys (still to give him)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white.
- Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes". Back: the bar's head says "Stops in 60 min".
- A movie's bar ends with "Sleep timer"; OK there sets 30 minutes.
- With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.
- (96o1) `?locale=ar-SA`: open a catch-up channel and press RW. "متأخر عن البث المباشر" and "انتقل إلى البث المباشر" sit at the right, after the timeline's end.
- (96o2, needs `pnpm mock:media` first so the stream plays) open "Lablo Test 1 SMPTE", wait for the picture: the bar shows a timeline ending in "Live". Back hides the bar; OK opens it with the timeline selected; OK pauses ("Paused"); or Left goes a minute back. Up/Down move between the timeline and the buttons; after a channel change Up/Down change channels.

## Open items for Omar (unchanged)
- UX pass questions 1–9 are still open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, plus `player.edit`, `player.sleep`, `player.sleepLeft`, `playerSettings.infoBar`, and the two new Help › keys lines (96o2a).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
