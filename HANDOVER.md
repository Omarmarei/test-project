# Lablo IPTV: relay leg 602 opening prompt (written 2026-12-14 by leg 601)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = leg 601's handover commit → `44745ba8` (96n3 partial) → `2ba7556c` (96n2 done) → `0f577f4a` → … → `a964b448` (PR #47's merge on main). Nothing after `a964b448` is pushed. Working tree clean.

## Done in leg 601
- **96n2 ticked** (`2ba7556c`). The "dimmed" header caption was a colour bug, not stacking: `.is-focused` turns `--color-text` dark. New theme colour `--color-text-page` for both captions. The own keyboard's caption sat off its key in Arabic, because the dir=ltr keyboard in a dir=rtl page matched both rtlcss rules. It is now `/* rtl:ignore */` on a ringed `--color-bg` plate. player-media 26/26 green locally (66f too). `sync-tvs-api` is left to CI's web job.
- **96n3 partial** (`44745ba8`): the whole unit layer of the sleep timer. Lint, typecheck and `pnpm test` (617 files) are green; no e2e has run. What was built: `grep -n "Partial (leg 601" <wt>/RELAY.md`.

## Next
1. **Finish 96n3**: the "Left, in order" list under it (`grep -n "96n3\." <wt>/RELAY.md`):
   - (1) a player-state test for the movie's "Sleep timer" button (`MOVIE_SLEEP_ACTION` 3: OK → 30 min, the bar stays). Copy the movie suite near `player-state.test.ts:3838`.
   - (2) e2e: a movie's bar now has 4 buttons. Grep `e2e/` for movie/series bar counts and walks and fix the pins. In the Edit panel over the player, Stream info is `actions/0`, Sleep is 1 and Rename is 2. `channel-edit-screens.spec.ts:156` (split on rename) still holds. Add a new `still-watching.spec.ts` case (Edit → DOWN → OK → `player-sleep` shows, then a fast clock to the prompt) in en and ar.
   - (3) text-fit: the bar head in ar Larger text with the Ramadan countdown + `player-sleep`, the Edit panel's sleep row, and the movie bar with 4 buttons. Look at the shots.
   - (4) mutants: write the list first (it is in the plan note), then `<rd>/mutants-96n1.py` as the model.
   - (5) tick 96n3.
2. **96n4** (checks + one PR, TV only): run `themes`, `viewer-prefs`, text-fit and the touched e2e one spec at a time. Then `pnpm verify:engines --self-test` (Button/keyboard CSS changed, and the first `rtl:ignore`), the PR with `--min-checks 20`, and tick 96n.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 601 learned (beyond memory)
- The bar chip says "Stops in 42 min" (the words of Ramadan's countdown beside it), not the spec's "Sleep 0:42". French puts a no-break space before "min": tests compare after `split(String.fromCharCode(160)).join(' ')`.
- `EditPanelView` reads `editor.sleepTimer()`. That is a method, not a signal; the view follows it because it reads `ends.sleep.timer.value` while it draws. A stub editor in tests needs `sleepTimer`.

## Omar's press-these-keys (96n2 + 96n3, once 96n3 is finished)
- `pnpm mock` + `pnpm dev`: press UP to the header and move onto Search, then Settings. Each one's name shows under it in white. Open a channel and press OK on "Edit": "Stream info", then "Sleep timer Off", then a line. OK on Sleep timer twice reads "60 minutes", and the bar's head says "Stops in 60 min". A movie's bar ends with "Sleep timer". With `?keyboard=own`, open a text field and focus Shift: "Shift" shows centred above it, also in Arabic.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the words from 96c to 96n2; 96n3's `player.sleep` مؤقّت النوم and `player.sleepLeft` يتوقف بعد {time} (fr Minuterie de veille / Arrêt dans {time}; es Temporizador de apagado / Se apaga en {time}).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
