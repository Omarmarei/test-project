# Lablo IPTV: relay leg 595 opening prompt (written 2026-12-14 by leg 594)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit (local only) → `6e213e04` (96l's tick, local) → `0369a975` (PR #46's merge, `origin/main`). Tree clean.
- Leg 594 merged four PRs: #43 (96i), #44 (96j), #45 (96k), #46 (96l). All four are ticked, with progress rows and live checks. No parked patches are left: `96i.patch` … `96l.patch` in the run folder are spent.
- RELAY.md was archived from 412 KB to 324 KB (94's and 96's finished parts are in `docs/relay-archive/step-9{4,6}-finished-parts.md`). `archive_parts.py` now appends on a second run.

## Next
1. **96m, "Your TVs" and what One covers** (T8, T7): `grep -n "96m\." <wt>/RELAY.md`. Spec: `<wt>/docs/design/ux-pass.md` T7 :334, T8 :347, and "The build order" :30. It isn't split or built yet. Split it into session-sized parts in RELAY.md first (as 96i-96l were: parts, each part's files, its tests and its e2e), then build. It changes the server: `verify:web` and `verify:admin`, and lablo.net deploys on merge.
2. Then 96n, 96o … in order (RELAY.md under step 96). 96o is `[waits for Omar: question 4]`: build the recommended option.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Gotchas from leg 594 (the rest are in memory)
- main.js tizen is at **480.9/500 KB (96%)** after 96l. Watch every build line from 96m on. If one goes over, move code to a lazy file (memory `iptv-lazy-file-shared-modules.md`).
- Production's `/buy` answers 404 (the sale model is `off`). Live-check phone words by grepping the deployed `/_next/static/immutable/chunks/*.js` of `/p`, `/h` and `/`.
- The live telemetry check: `POST https://lablo.net/v1/telemetry` with `platform` `tizen` or `webos` (`browser` is a `bad_request`) and a random 22-character base64url `installId`.

## Omar's press-these-keys (desktop `pnpm dev`)
- 96j tour: `/?locale=en-US&country=US&tour=on`, finish setup, OK on a channel, Back → "Welcome to Lablo (1 of 3)"; Right + OK → card 2 (My teams); Back ends it.
- 96k: Settings › Licence opens on a teal "Buy a licence", with "Check now" just before "Close"; Buy shows "Choose one to pay on this TV." under the offers.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open. Legs 592-594 shipped the recommended options; tips are "per TV" (96i).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net checks the new pages).
- Native reviews (step 46) in ar/fr/es: leg 590's list, the 96c-96h words, plus `tips.*`, `prayerOffer.*`, `prayerRamadan.*`, `welcome.*`, `done.tips*` (96i-96j), `buy.promise` and the 96k/96l licence words.
- For review (shipped in 96l): on a TV that already has a seat, "Type your Lablo code" opens the link screen first, so it takes a second press.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
