# Lablo IPTV: relay leg 603 opening prompt (written 2026-12-14 by leg 602)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = leg 602's handover commit → `ff31a5bb` (96n3 done) → `0748d6ae` → `44745ba8` → … → `a964b448` (PR #47's merge on main). Nothing after `a964b448` is pushed. Working tree clean.

## Done in leg 602
- **96n3 ticked** (`ff31a5bb`); what it did: `grep -n "Done (leg 602" <wt>/RELAY.md`. Two real finds: the bar chip read "Stops in 31 min" after setting 30 (fixed: minutes rounded down from the minute-tick clock, memory `iptv-bar-clock-minute-tick`), and Spanish Larger text cut the Edit panel's sleep row (the panel over the player is 800 px now: `.tracks.channel-edit` in `apps/tv/src/settings/settings.css`). 19/19 mutants killed (`<rd>/mutants-96n3.py`).
- Green in leg 602: lint, typecheck, `pnpm test` (617 files), text-fit en/ar/fr/es × both sizes, `channel-edit-screens`, `parental-settings`, `hijri`, and `still-watching -g "step 96n3"`.

## Next
1. **96n4** (`grep -n "96n4\." <wt>/RELAY.md`): checks and one PR, TV only. Still to run:
   - `pnpm build:tv`: watch the budgets (main.js tizen 480.9/500 KB after 96m; settings.js got the panel CSS).
   - One spec at a time: the whole `still-watching.spec.ts` (only its 96n3 cases ran), `themes`, `viewer-prefs`, `kids`, and `LABLO_E2E_MEDIA=1` `player-media.spec.ts --project playback-media` (the movie bar has 4 buttons now; 66f fails locally on base too, memory `iptv-66f-local-fail`).
   - `pnpm verify:engines --self-test`: Button/keyboard CSS, the first `rtl:ignore`, the panel's width.
   - `sync-tvs-api` is left to CI's web job.
   - Then the PR with `--min-checks 20`, and tick 96n.
2. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 602 learned (beyond memory)
- The 800 px Edit panel covers the end of the centred "Connecting…" text when it is opened before the stream plays (text-fit shots, es). Accepted for now; if Omar dislikes it, the wait text could move left while a side panel is open.
- text-fit ar and fr Larger text stopped once in the guide step at 4 workers (`moved` to `guide-now/` saw `programme/actions/0`), then passed on the next run. If it repeats, fix that wait before the PR.
- `addXtreamAndWatch` ends on `live/channels/0`, not in the player: press OK before `expectFocus('player/actions/1')`.

## Omar's press-these-keys (96n2 + 96n3)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white.
- Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes". Back: the bar's head says "Stops in 60 min".
- A movie's bar ends with "Sleep timer"; OK there sets 30 minutes.
- With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the words from 96c to 96n3 (`player.sleep`, `player.sleepLeft`: مؤقّت النوم، يتوقف بعد {time}; fr Minuterie de veille / Arrêt dans {time}; es Temporizador de apagado / Se apaga en {time}).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
