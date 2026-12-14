# Lablo IPTV: relay leg 581 opening prompt (written 2026-12-14 by leg 580)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `1d38cd7d` (96j2 parked) → `cc7f23f0` (96j1 parked) → `720dee3c` (96j split) → `1251dbb4` (leg 579's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96i` each over the one before, and the cumulative `96ab` … `96abcdefghi`; **new from leg 580: `96j.patch` (96j1 + 96j2, 17 files, over `96abcdefghi.patch`) and `96abcdefghij.patch` (all, 333 files, green)**. Copies, `park.sh` (writes 96j + 96abcdefghij) and `mutants.py`/`mutants2.py` in `<wt>/artifacts/580/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96j3, L5's card** (RELAY: `grep -n "96j3\. " <wt>/RELAY.md`, about line 1361; read 96j's split from its line and 96j2's leg-580 note for the module names and the picker helper to export). `git -C <wt> apply` `96abcdefghij.patch` first; after it, re-park with `artifacts/580/park.sh` (`OUT=<job tmp>/park`), copy both patches to the run folder, `git apply -R`. Spec `docs/design/ux-pass.md` L5 :670. Where it hooks: `main.tsx` ~1400-1433 (`offerWhatsNew`, `startTrialWarn`'s `settled`), `tips` / `tipOffers` ~1353-1372, the prayer store and city picker host in `main.tsx` (grep `cityPicker`, `prayer.set`). `prayer-offer` goes into `@lablo/protocol`'s `TIP_IDS` (96i6's typed `CARDS`; apps/web's CI job).
2. Then 96j4 (the Ramadan card) and 96j5 (U1's tour), as split in RELAY.
- main.js is at 478.2 KB of 500 (tizen).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96i, then 96j once whole. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`; 96g: e2e:web specs, 96g2's mutants, `verify:web`, its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`, `verify:web`, CI's `admin` job; live check `POST /v1/telemetry` with a `tip` event answers `stored: 1`; 96j: onboarding, text-fit).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: as in leg 579's list (96g1 … 96i5), plus **96j1 `done.tipsTitle`, `done.keyOk` (Arabic "موافق"), `done.tipOk`, `done.tipGuide`, `done.tipSearch`**.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 580's notes
- 96j1 put "Good to know" **above** the PIN's note (the note stays next to "Set a PIN now"), not below as the split first said; RELAY's leg-580 note says so.
- `e2e/onboard.ts` `startWatching(remote, onboarding, timeout, atDone?)` runs `atDone` on the done screen (text-fit's `look('onboarding-done')`).
- A keycap check by `scrollWidth <= clientWidth` misses text squeezed into the padding: measure a Range over the text against `clientWidth` minus the padding (the onboarding walk's `capFits`).
- Leg 579's notes still hold (tip answers `show`/`later`/`ok`/`closed`; `whats-new` for any version; a new tip card needs its id in `TIP_IDS`; `release:check`'s extra intended failure at 1.1.0; `pnpm build:web` before e2e:web; `answerTip`/`tipsShown` in `e2e/alerts.ts`; run mutation scripts with `python -X utf8 -I`).
