# Lablo IPTV: relay leg 576 opening prompt (written 2026-12-14 by leg 575)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `e5f1b036` (96i3 partial, parked as WIP) → `e87d610d` (leg 574's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96h` each over the one before, the cumulative `96ab` … `96abcdefgh`, `96i.patch` / `96abcdefghi.patch` (green, 96i1 + 96i2), and **the 96i3 WIP: `96i-wip3.patch` (49 files over `96abcdefgh.patch`) and `96abcdefghi-wip3.patch` (all, 296 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/575/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96i3
- `git -C <wt> apply` the run folder's **`96abcdefghi-wip3.patch`** (not the old `96abcdefghi.patch`).
- Read 96i3's "Leg 575" note in RELAY (`grep -n "96i3\. " <wt>/RELAY.md`, about line 1342, the note right under it): what is built, and **"Left, in order"** (1)–(6). Do those in order:
  1. `e2e/parental-login.spec.ts:145`: answer `tip-kids-after-pin` after the rail's new PIN.
  2. `e2e/tv-bundle.spec.ts:234` (tizen + webos): `live` never appears after onboarding's Enter (:286–288). The TV bundles use our keyboard by default; read the trace under `artifacts/playwright-results/tv-bundle-the-tizen-bundle-c3e9d…/`. It may be the new code (main's `screenKeyboard.subscribe` in `showLive`, parental's `lockState` read) or a flake: re-run it alone after `pnpm build:tv` first.
  3. Run `text-fit`, `themes`, `licence-add-tv` (chromium).
  4. e2e:web phone specs (Docker is up: `pnpm web:db`, `pnpm web:stand-ins`, then `pnpm exec playwright test -c playwright.web.config.ts <files>`). Each phone taken shows `tip-helper-after-remote` when the remote screen closes. Answer it where a test goes on, and pin "Show me" → `helpers/` once in `phone-remote-api`.
  5. Mutants: the list is in the note; write it into `artifacts/576/mutants.py` first.
  6. Re-park, tick 96i3, then the progress-log row.
- main.js is at **476.6 KB of 500 KB** (tizen). Words go in tips.js.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, 96g (96g5 may follow after its merge), 96h, then 96i. The per-PR musts are under each step in RELAY:
   - 96b: fix `e2e/live-preview-scale.spec.ts:142`.
   - 96g: the e2e:web specs, 96g2's mutants and `verify:web`.
   - 96h: engines and `backup-api`.
   - 96i: `backup-api`, plus the whole `pnpm e2e` for `reminders`/`text-fit`.
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV", one household list).
- Native reviews (step 46), all in ar/fr/es:
  - 96g1: `done.pinNote`, `done.setPin`.
  - 96g2: `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours`.
  - 96g3: `loading.guideCount`, `loading.slow`.
  - 96h1: `licence.chip`, `licence.chipPass`.
  - 96h2: `trialWarn.*` ×4.
  - 96i2: `tips.showMe`, `tips.later`, `tips.follow.*`.
  - 96i3: `tips.{keyboard,kids,sleep,helper}.*`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 575's notes
- The helper tip shows when the screen the phone was taken on closes, not at the connection itself, so it never takes the phone's next key. The keyboard tip shows once the second keyboard closes and stays closed. The kids tip is quiet for "Set as kids" (viewers' own pad). All three are design choices written in RELAY's note; say them in 96i's PR.
