# Lablo IPTV: relay leg 601 opening prompt (written 2026-12-14 by leg 600)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = leg 600's handover commit → `97370b93` (96n2 partial) → `4b743dba` (leg 599's handover) → `dadc8505` (96n1) → … → `a964b448` (PR #47's merge on main). Nothing after `a964b448` is pushed. Working tree clean.

## Done in leg 600
- 96n2 (W3) mostly done and committed on `97370b93`: captions on focused icon buttons and on the keyboard's icon keys; the channel bar has five buttons (the pencil says "Edit"); "Stream info" is the first row of the Edit panel over the player. Also shortened 96n1's Arabic `settings.playerHint` (text-fit found it cut). Lint, root typecheck, whole `pnpm test`, `build:tv` (main.js tizen 482.0/500 KB, settings.js 182.8/200 KB) and the touched chromium e2e specs all passed, text-fit 8/8 included. Details: `grep -n "Partial (leg 600" <wt>/RELAY.md`.

## Next
1. **Finish 96n2**, the "Left, in order" list under it in `RELAY.md` (`grep -n "96n2\." <wt>/RELAY.md`):
   - (1) **Bug:** the focused live-header Search caption draws UNDER the live screen's preview box. You can see it in `<wt>/artifacts/screenshots/search-header-ar-SA.png`. Give the header a stacking order above the content (`apps/tv/src/live/live.css`, and the movies/series header). Pin it in `e2e/search.spec.ts` right after the new caption checks (~line 193): `document.elementFromPoint` at the caption's centre must be the caption. Then look at the shot again.
   - (2) Look once at the own keyboard's caption with Shift focused (it sits above the key).
   - (3) `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media`. Its stream info now goes through Edit. "66f" also fails locally on the base code.
   - (4) `sync-tvs-api.spec.ts` (web project) runs locally or in CI's web job.
   - (5) Tick 96n2 and fix the progress-log row's "(this commit)" to `97370b93`.
2. **96n3** (W5, the sleep timer): `grep -n "96n3\." <wt>/RELAY.md`; spec `docs/design/ux-pass.md` W5 :468. The Edit panel now goes `'info'`, then a `channel-edit__split` line, then the channel's rows. Put 'sleep' right after 'info' and move the split so it sits after 'sleep' (`ChannelEditPage.tsx` `after` test, `channel-edit.ts` `editActions(target, locks, info)`).
3. **96n4** (checks + one PR, TV only): its line lists `themes` and `viewer-prefs`, still not run since 96n1 (text-fit is now done). Run `pnpm verify:engines --self-test` (Button CSS).
4. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 600 learned (beyond memory)
- Captions are end-aligned (`right: 0`), not centred. Centred under the header's last icon, "Who's watching?" ran past the screen edge, and kids.spec's fit check caught it.
- After this step, the e2e walks to the bar are: Picture `player/actions/2`, star 3, Edit 4, Start over/Go live 5. The Edit panel over the player opens on `channel-edit/actions/0` = Stream info, and Rename is now 1. Settings › Channels has no info row.

## Omar's press-these-keys (96n2, once the caption bug is fixed)
- `pnpm mock` + `pnpm dev`: UP to the header, then move onto Search and Settings. Each one's name shows under it. Open a channel: the bar reads "… Favourites, ✎ Edit". OK on Edit: "Stream info" is first. OK on it: the panel closes and the stream info shows. Open a text field with `?keyboard=own`: focusing Shift or Delete shows its name above the key.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the 96c-96n1 words; 96n2's `player.edit` and the shorter Arabic `settings.playerHint`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
