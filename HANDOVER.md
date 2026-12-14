# Lablo IPTV: relay leg 600 opening prompt (written 2026-12-14 by leg 599)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = leg 599's handover commit → `dadc8505` (96n1, W4) → `286badcd` (96m ticked) → `572122a2` (merge of origin/main) → `a964b448` (PR #47's merge on main). The commits after `a964b448` are local, not pushed. Working tree clean.

## Done in leg 599
- PR #47 (96m: T8 + T7) merged by the watcher; live check ok (Vercel success, `/v1/health` ok, an unknown TV's seats POST 401). 96m ticked.
- 96n1 (W4) committed: Back over a playing picture hides the bar first; "Info bar stays" 5/10/30 s. Details and checks: `grep -n "96n1\." <wt>/RELAY.md`.

## Next
1. **96n2** (W3, icon names, Edit takes Stream info): `RELAY.md` line ~1342 (`grep -n "96n2\." <wt>/RELAY.md`). Spec `docs/design/ux-pass.md` W3 :437; Claude's defaults :86-87.
2. **96n3** (W5, the sleep timer): `grep -n "96n3\." <wt>/RELAY.md`; spec W5 :468.
3. **96n4** (checks + one PR, TV only): its line now also lists the e2e specs 96n1 could not finish (`text-fit`, `themes`, `viewer-prefs`). Each part is committed on the branch as it lands (no PR open).
4. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 599 learned (beyond memory)
- Only the `*-media.spec.ts` specs reach `data-state="playing"`; `pnpm e2e`'s placeholder streams never play, so player rules that depend on a picture (W4) show up only under `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media`. Its `backHidesBar(page, remote)` helper is the way to leave a playing player.
- player-media's "steps a refused minute back (66f)" fails locally on the base code too; CI passes it (memory `iptv-66f-local-fail`).
- A 14-spec e2e batch in the background (8 workers) was stopped by Claude Code's low-memory reaping; run touched specs a few at a time, in the foreground.

## Omar's press-these-keys (96n1)
- `pnpm mock:media` once, then `pnpm mock` and `pnpm dev` (placeholder streams never play, so the bar never hides by itself without the media). Settings › Player › "Info bar stays" (10th row): OK → 10 seconds → 30 seconds. Open a channel: the bar stays about 30 s. Back hides the bar, the picture plays on; Back again leaves to the list. On "Connecting…" one Back leaves.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the 96c-96m words; 96n1's `playerSettings.infoBar`, `.infoBarHint`, `.infoBarFor`, the reworded `settings.playerHint` and Help › keys' Back line.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
