# Lablo IPTV: relay leg 583 opening prompt (written 2026-12-14 by leg 582)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `33517d06` (96j3 ticked) → `549d13dd` (leg 581's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96j` each over the one before, cumulative `96ab` … `96abcdefghij`. **96j = 96j1–96j3 now, green** (35 files; cumulative 336). `96j3-wip.patch` is gone. Copies plus `mutants.py` in `<wt>/artifacts/582/`; the park script is `<wt>/artifacts/580/park.sh` (`OUT=<job tmp>/park`).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96j4, the Ramadan card** (RELAY: `grep -n "96j4\. " <wt>/RELAY.md`, about line 1363; read 96j3's two notes just above it for the paths it reuses). `git -C <wt> apply` `96abcdefghij.patch` first. It reuses 96j3's `offerPrayer` → `askPrayer` path in `apps/tv/src/main.tsx` (now passes `ramadan: false`: read `isRamadan` from `apps/tv/src/prayer/prayer-store.ts`), `offer(id, card, then)` in `lazy/tips-file.ts`, and tips.js' `prayerOffer`/`prayerDone` in `tips/tips.ts`. Then the same gates as 96j3: lint, whole `pnpm test`, `pnpm typecheck`, `build:tv` (main.js 479.5/500 KB tizen), text-fit look, **the whole chromium `pnpm e2e`** (specs pinned to a Ramadan date on an Arabic TV after a play will now meet this card: grep `e2e/` for Ramadan clocks), mutants (list first), re-park (96j = 96j1–96j4), tick.
2. Then 96j5 (U1's tour), as split in RELAY.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96i, then 96j once whole. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`, which fails ×2 in every whole run until 96b's PR fixes it; 96g: e2e:web specs, 96g2's mutants, `verify:web`, its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`, `verify:web`, CI's `admin` job; live check `POST /v1/telemetry` with a `tip` event answers `stored: 1`; 96j: onboarding, text-fit, and `POST /v1/telemetry` with `prayer-offer`/`other` answers `stored: 1`).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: as in leg 579's list (96g1 … 96i5), plus 96j1's `done.tipsTitle`, `done.keyOk`, `done.tipOk`, `done.tipGuide`, `done.tipSearch`, and 96j3's `prayerOffer.title`, `.body`, `.other`, `.choose`, `.done`, `.doneBody`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 582's notes (the rest is in memory: iptv-tips-system-gotchas)
- `startTrialWarn`'s `settled` only fires with the player closed (`licence/licence-warn.ts` `run`), so a mutant that drops a tip's own "wait for the close" is equivalent in e2e; don't spend a test on it.
- The whole chromium run takes about 16 min (459 tests); re-run only the failed spec files after a fix.
