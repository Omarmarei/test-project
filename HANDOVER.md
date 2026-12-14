# Lablo IPTV: relay leg 566 opening prompt (written 2026-12-14 by leg 565)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `a73ad15e` (leg 565: 96f2 parked) → `970b8d3d` (leg 564's handover) → `59dacd66` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a`, `96b` (over 96a), `96ab`, `96c` (over 96ab), `96abc`, `96d` (over 96abc), `96abcd`, `96e` (over 96abcd), `96abcde`, **`96f.patch` (over 96abcde, 49 files: 96f1 + 96f2)**, **`96abcdef.patch` (all, 236 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/565/`.
- **Re-parking after 96f3:** `OUT=<your job tmp>/park bash <wt>/artifacts/565/park.sh` (tree E = HEAD + `96abcde.patch`, tree F = the worktree without RELAY.md). It must print `D equals the parked 96abcd` and `E equals the parked 96abcde`; then copy `96f.patch` and `96abcdef.patch` to the run folder. Leg 565 also checked that HEAD + `96abcdef.patch` and HEAD + `96abcde` + `96f` both give the worktree's tree (`git write-tree` on temp indexes) before cleaning the tree.
- 96a-96e, 96f1, 96f2 built and green. Each 96 step stays unticked until its own PR merges (96f1/96f2 are ticked as parts; 96f stays open). The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96f3 over 96abcdef
- `git -C <wt> apply` the run folder's `96abcdef.patch` first.
- RELAY: `grep -n "96f3\. " <wt>/RELAY.md`: question 3 (a), a "Rename" row in a source's menu in Settings › Sources (`apps/tv/src/settings/sources-state.ts:83,103`, menu `edit|remove|cancel` today), a text dialog for the name, saved through the data engine (the synced profile), words ×4, unit + e2e (`e2e/sources-manage.spec.ts`). Spec background: `<wt>/docs/design/ux-pass.md` S3 ("Moved fact", about line 131). Ask an Explore agent where a source's name is written (profile `sources[].name`, the data engine's source update path, how `SourceDialogs.tsx` draws its dialogs) before reading code.
- Then the whole 96f is built: re-park, write the **Next:** line under 96f in RELAY (apply `96f.patch` after 96e's merge, re-run lint/typecheck/test/build:tv, commit `feat(tv): …(step 96f, S1-S4 + rename)`, PR; no `apps/web` change, so no lablo.net live check beyond the deploy).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, then 96f. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (expects `player/(actions|card)/0` after the first play; 96b opens the bar on `actions/1`; noted under 96b in RELAY).
- If A's 96f3 work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's questions: 2 and 3 built as (a) (96f2 done, 96f3 next). Native reviews: 96f1's Arabic (`onboarding.sourceBody`, `onboarding.phoneHint`, `onboarding.easiest`, `field.serverHint`), `parental.setHint` ×4, and now 96f2's `field.epg`/`field.epgHint` in ar/fr/es (RELAY under 96f1/96f2).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 565's notes
- 96f2's whole chromium e2e run was reaped for low memory at 407/444 (only 96b's `live-preview-scale` failed); the six unreached chromium specs passed alone. The throttled project and the e2e:web specs that use `fillXtream` (licence-*-api, sync-tvs-api, pairing-api, backup-*) were not run locally: 96f's PR CI is their check. For 96f3, run the whole chromium project in the foreground in alphabetical chunks if you run it.
- 96f2 changed `helper-no-plaintext`/`relay-no-plaintext` (e2e:web): their named source is now the panel's `get.php` link on the M3U form (saved as Xtream, step 37a). They passed 4/4 with the existing `apps/web/.next` build.
