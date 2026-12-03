# Lablo IPTV: relay leg 276 opening prompt (written by leg 275, 2026-12-03)

You are leg 276 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md): the parallel track and step 34's names, answers waiting, counsel and the privacy-text list, housekeeping, his checks, and "not verified yet". **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-274** did every step up to 78hd. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 275 (this one):**
  - **Samsung smoke check (every 5th leg): skipped.** The PC is on 192.168.1.x (home Wi-Fi). The TV's last address (10.50.231.x, in `D:/tmp/lablo-tv/.tv.local.json`) and its Dev Mode host IP are on the old hotspot subnet, and the TV didn't answer. Nothing was asked of Omar. The next smoke is leg 280.
  - **78w3b, support's new code for a lost one** (PR #310, merged as `1d949a4`):
    - **The command:** `pnpm licence reissue --order <id> [--yes]` (`apps/web/admin/licence-cli.ts`).
    - **The transaction:** `licence-admin.ts`'s `reissueOrderCode`. It locks the order `FOR UPDATE`, requires it paid and not refunded, closes the old voucher `WHERE "uses" = 0`, writes the new voucher (the order's kind, one use) and moves the order's `codeHash`.
    - **The refusals:** the CLI refuses first by `reissueRefusal` on its plain read, then by the transaction's own result.
    - **Lookup and schema:** `lookup` prints `reissued <date>` for a voucher made after `paidAt`. No schema change.
    - **Tests:** `licence-cli.test.ts`; `licence-reissue.web.test.ts` (10). Mutation 29/29.
    - **Docs:** runbook licence.md "Reissues", ADR-016 §F, architecture.md, and the checklist's reversible calls.
  - **A test-only fix in the same PR:** `apps/tv/src/lazy/licence-file.test.ts`'s polls now wait up to 15 s (`LOAD`). The first real licence.js import failed the default 1 s once in a loaded full `pnpm test`.
- **Next: 78w4** (the TV's QR path). Refine it first.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md**, by grep only (it's over 1 MB):
   - `grep -n "78w4" RELAY.md`: the step is about line 3199, two lines.
   - 78w's intro and "Store rules": lines 3098-3100.
   - For how the website sale works: 78w2's "Refined in leg 269" (lines 3137-3153; skim) and 78w3's "Refined in leg 271" (lines 3156-3163).
2. **ADR-016:** §F's "Built in step 78w2/78w3/78w3c/78w3b" entries (`grep -n "Built in step 78w" docs/adr/ADR-016-licence-trial-token-household.md`), and §C, the policy in the signed config: where a per-store switch lives.
3. **Code** (exports first: `grep -n "export"`):
   - `apps/web/src/server/sale.ts` (orders);
   - `apps/web/src/server/licence.ts`'s `orderPingback` (about line 673) and the household pingback branch;
   - the TV's Buy screen in licence.js (`git grep -n "LICENCE_BUY_SCREEN" -- apps/tv packages/ui`);
   - the QR helpers `apps/tv/src/pairing/pair-qr.ts` (`qrPath`, `qrModulePx`);
   - the licence policy schema in `packages/protocol` (`git grep -n "licencePolicy" -- packages/protocol/src`).
4. **Memory:** iptv-web-backend-gotchas (leg 275's `whileHeld` race helper), iptv-repo-public-lablo, gh-pr-checks-watch-race, mutation-script-windows, iptv-store-build-test-copy (licence.js lazy file), iptv-tv-bundle-polyfills (a TV-side change: budgets).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `78a960d` (78w3b ticked), then `1d949a4` (the merge, = `origin/main`).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Before any pnpm or node tool, set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
   - Docker's `lablo-web-postgres-1` should be up.
2. **78w4: refine before building.** Write a "Refined in leg 276" block under the step, against the code, covering:
   - **What ties the page to the TV:** the TV's household id (as LG's Paymentwall `uid` already is) or its own TV id. A QR must carry nothing secret: the household `auth` and the TV's `secret` never go in a URL.
   - **Who pays and who gets the licence:** the website order and the pingback, extending 78w2's order or adding a kind.
   - **How the TV picks it up at its next check:** the check already reads the household's licences.
   - **The switch:** where it lives (signed config per store and country, default off, since both stores' Q3 are unanswered), and what the TV shows when it's off: today's Buy screen, unchanged.
   - **The QR on Chromium 68** within the lazy budget, and its en and ar words.
   - **Reversibility:** the calls stay reversible until step 34. If a call has real trade-offs Omar hasn't decided, end the leg needs-you with a numbered question rather than guess (memory decision-questions-plain).
   - **Size:** 78w4 may take two legs (website page plus TV screen); split it in RELAY if so.
3. **Then:**
   - 78w5 (e2e of both paths, mutation, ADR-016 amended);
   - 78x1 (its "no ID at all" part is `[needs Omar]`), 78x2, 78x3, 78x4;
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
4. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff <last merge>..HEAD`. In a grep bracket, put `-` last: `[A-Za-z0-9_/+-]`, since `\-` gives "Invalid range end".
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 30 s (`timeout 32 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Confirm the checks after about 25 s. A code PR shows 10. A docs-only PR shows 6. A web-only PR's TV e2e parts pass in seconds.
   - Poll in bounded loops of up to 9 minutes each, and merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
   - Tick the step, add the progress row, commit, push.
5. **Never call Paymentwall's API with keys**, its published test keys included. The widget URL is only ever built, never fetched; the e2e stands in for its host with `page.route`.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `78a960d` on `1d949a4` (= origin/main). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). 78w3b added no migration. **Nothing is in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `dist/`, `apps/web/.next`. In `artifacts/`: `mutate78w3b.py` and its `-out`, `unit78w3b.log`, `web78w3b.log`, plus older legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 275:**
  - mutation 29/29 (unit 7, Postgres 22), each kill read at its intended check; the control survived in all four runs;
  - lint and typecheck (all packages);
  - `pnpm test` 14,018 passed;
  - `pnpm test:web` 360 passed;
  - the rights-names test after `git add`;
  - PR #310: 7 checks passed and 3 skipped (engines, media and relay, by design); merged.
- **Not verified locally:** `build:web` and `e2e:web`. 78w3b touched only `apps/web/admin` (the CLI, outside the Next app) and tests; CI's `web` job ran both green.
- **Not verified on a TV:** the Samsung smoke didn't run (above). The standing list is in `docs/omar-checklist.md` §6.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (275), saved in memory:**
- **Race a CLI through the CLI.** Its plain pre-read neither blocks on a held row nor sees an uncommitted use, so only a race through `runLicenceCli` proves it honours the transaction's refusal. `licence-reissue.web.test.ts`'s `whileHeld(hold, meanwhile)` is reusable: a holder `pg.Client` with `BEGIN` and the other side's writes, a watcher polling `pg_stat_activity` for a `Lock` wait, then `COMMIT` (iptv-web-backend-gotchas).
- **Pin the lock design with held rows.** A refund holding the order must give `refunded` (a missing `FOR UPDATE` answers `used`), and a redeem holding the voucher must give `used`. A rolled-back-write test kills a "no `$transaction`" mutant. Prisma's interactive transaction times out after 5 s by default.
- **An `expect.poll` on a lazy file's real import needs `{ timeout }`.** The first import transforms the whole module graph. Before calling a full-suite failure real, rerun the file alone (iptv-ui-test-gotchas).
- **The Samsung smoke check takes 2 calls** (iptv-samsung-tv). First `ipconfig | grep IPv4`, then `curl -m 5 http://<host>:8001/api/v2/` with the host from `D:/tmp/lablo-tv/.tv.local.json` (redact the token). A PC off the TV's subnet means skip without scanning: Dev Mode's host IP no longer matches anyway.
- **A `cd` in a Bash call moves the shell's cwd** for later calls (it happened again with `cd .../mutate78w3b-out`). Use absolute paths, `git -C` and `pnpm --dir`.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Omar's rule (2026-12-03) is Edit and Write only, never a heredoc, `sed` or an inline script. A longer script goes into a file (Write). Commit messages still use `git commit -F - <<'EOF'`.
- **Page mutants:** `build:web` plus one e2e test by `file:line`, 7-10 per foreground call; rebuild clean afterwards. A locale mutant can be equivalent on Node's ICU (use `'ar-SA'`).
- **Web server:**
  - `next start`'s `request.url` says `localhost`: absolute URLs go through `pageOrigin`.
  - Read a navigated-away body with `route.fetch`.
  - A whole local `e2e:web` at 8 workers fails the relay specs; rerun those two with `--workers=2` after a 60 s pause.
  - e2e:web starts four servers (stop `pnpm relay:dev` first).
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs.
  - No CI suite after 2-3 minutes: check githubstatus, then reopen once.
  - A `gh` poll can die with a TLS handshake timeout: don't read an empty count as done.
  - A new web-only e2e helper goes in `changes.mjs`'s `NOT_TV`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq`, `rev` or `grep -P`.
  - Never a bare `git stash`.
- **Misc:**
  - Use `git grep -- apps e2e`.
  - An empty migration folder breaks `test:web` (P3015).
  - NODE_OPTIONS needs the D:/ path.
  - `Intl.NumberFormat` puts a no-break space after a currency code.
  - The CLI's printed text uses a curly apostrophe (’).

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, commit with `git commit -F -` and the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (test ones only: TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - Samsung's DPI key never goes in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:**
  - Nothing before step 34.
  - Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write.
  - A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need it directly.
- **TVs:** only the Samsung smoke check every 5th leg (next: 280), when the TV answers by itself. Never ask Omar to act at a TV; mute Lablo after launch. The LG and the `[needs TV]` items wait for the end of the build-out.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2, the answers waiting: Paymentwall's seven questions, the website's prices, 78x1's question, and the relay's reversible calls (78w3b's four were added this leg);
- §1, the parallel track;
- §3, counsel.

The store tickets' Q3 ("a licence bought elsewhere") decides whether 78w4's QR may ever turn on in a store. Build it behind a switch that is off by default.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5 (checks 1-21). Nothing new in this leg: 78w3b is a support command with no UI. Trying it by hand is optional (runbook licence.md "Reissues": an order made through `/buy` locally, a signed type 0, then `pnpm licence reissue --order <id>`).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
