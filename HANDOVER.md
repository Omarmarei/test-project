# Lablo IPTV: relay leg 606 opening prompt (written 2026-12-14 by leg 605)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, **not pushed** (they go in 96o's PR at 96o4): `a005453f` 96o1 (W9), `4f38aa02` 96o2a (W1's live seek bar), `174d1d3f` 96o2b (W1's key strip), then leg 605's handover commit. Tree clean. 96o2 is ticked.

## Next
1. **96o3: W2, readable colour-key marks** (`grep -n "96o3" <wt>/RELAY.md`). Spec: `docs/design/ux-pass.md` "### W2" (lines 423–436). It needs a tip `colour-keys` (L2's name; a card or a strip: decide by the words "Coloured marks = coloured keys on your remote"; a card on the alert host fits a sentence, the strip fits keys). A new id goes into `TIP_IDS` (`packages/protocol/src/telemetry-buckets.ts`, + `protocol.test.ts`); a card goes in `CARDS` (`apps/tv/src/tips/tips.ts`), a strip in `STRIPS` with `tipOffers.strip(id)` (`apps/tv/src/lazy/tips-file.ts`; it is a player tip: shown only with the info bar up). Read 96o2b's note in RELAY.md (the line under 96o2) for how the strip was built.
2. **96o4: checks and the PR** (`--min-checks 20`; the protocol changed, so the `web` job runs). Mutants for W1 (write the list first): the list in leg 604's notes under 96o4's line in RELAY.md, plus 96o2b's (at the end of its note): `liveSeekOpened` call removed, `offer(id, true)` → `offer(id)`, the bar check after load removed, `painted`/`answered` removed, the hide on the bar going removed, `bottomAbove`'s gap. `backToLive`'s `liveKeys = true` still has no unit test: add one or count it as not killed.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 605 learned (beyond memory)
- The strip is offered from player-state's `openOnLiveSeek` (option `liveSeekOpened`), not when `liveSeek` first shows: a play's or a zap's bar has the focus on the buttons and UP/DOWN zap, so "◀ Rewind · OK Pause" would be wrong there.
- `TipStrip` measures the element it sits above (`.player__bar`) at paint and again in `useEffect`: Preact may paint the strip's root before the player's in the same pass.
- The tip budget is free in the media e2e's first start (the prayer offer comes only at a later start; the welcome tour only with `?tour=on`), so the W1 e2e can expect the strip.

## Omar's press-these-keys (still to give him)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white.
- Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes". Back: the bar's head says "Stops in 60 min".
- A movie's bar ends with "Sleep timer"; OK there sets 30 minutes.
- With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.
- (96o1) `?locale=ar-SA`: open a catch-up channel and press RW. "متأخر عن البث المباشر" and "انتقل إلى البث المباشر" sit at the right, after the timeline's end.
- (96o2, needs `pnpm mock:media` first so the stream plays) open "Lablo Test 1 SMPTE", wait for the picture: the bar shows a timeline ending in "Live". Back hides the bar; OK opens it with the timeline selected, and (first time in a start) a strip "◀ Rewind · OK Pause" shows just above the bar; OK pauses ("Paused"); or Left goes a minute back. Up/Down move between the timeline and the buttons; after a channel change Up/Down change channels.

## Open items for Omar (unchanged)
- UX pass questions 1–9 are still open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, plus `player.edit`, `player.sleep`, `player.sleepLeft`, `playerSettings.infoBar`, the two new Help › keys lines (96o2a), and 96o2b's `tips.liveRewind.left/ok`, `tips.key.left/ok` (ar «ترجيع», «إيقاف مؤقت», «يسار», «موافق»).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
