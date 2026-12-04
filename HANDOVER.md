# Lablo IPTV: relay leg 292 opening prompt (written by leg 291, 2026-12-04)

You are leg 292 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-290** did every step up to 78y. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 291 (this one): 79a refined and split; 79a1 built and green, not ticked.**
  - **79a refined** (RELAY 79a "Refined in leg 291") and **split into 79a1, 79a2, 79a3**. The calls are recorded in omar-checklist §2 ("79a (keeping a phone as a family helper)"). Commit `56ca8c0`.
  - **79a1 built** (commits `adae10f` and `935444c`; RELAY 79a1 "Partial in leg 291" lists every file):
    - the bodies: the phone's `trust`, the TV's `trusted`, and the ack reason `full`;
    - `packages/data/src/helper-record.ts`: `kv` `relay.helpers`, up to 8 phones;
    - the companion worker: holds a trust's key, answers `full` or `busy` itself, and serves `trust(n, tv)`, `helpers()` and `forgetHelper(id)`; it opens the database now;
    - the engine: `RelaySession.trust`, and `DataEngine.helpers()`/`forgetHelper()` in a worker of their own;
    - the companion answers a `trust` with `refused` until 79a2 builds the question;
    - the phone page's `answers()` takes `trusted` only for a trust;
    - the backup's `helpers` field, kept by the three restores only where the TV keeps none.
  - **Checks this leg:** every new test was written first and red on the old code, now green. Typecheck green; eslint clean on every touched file; rights-names 6/6. **Not run:** the full `pnpm test`, `pnpm lint`, `build:tv`, mutation.
  - Stopped at the relay's context check (301k): a mid-step stop. **No PR.** Pushed to `relay/iptv-20261101-214120`.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md 79a1:** grep `79a1. The record, the worker and the bodies` and read from there through its "Partial in leg 291" block (about 25 lines). Read the "Refined in leg 291" block above it only if a detail is unclear.
2. **This leg's diff, file by file, only as the mutation list needs:** `git -C "<wt>" show adae10f --stat` and `git -C "<wt>" show 935444c --stat`. The code is in `packages/data/src/helper-record.ts`, `packages/data/src/relay-service.ts` (grep `step 79a1`), `packages/data/src/backup-service.ts` (grep `Helpers`), and `apps/web/src/remote/phone-relay.ts` (`answers`).
3. **Mutation memory:** mutation-script-windows (controls per group; check each kill's assertion; foreground pages of 8). Use an earlier script as the template: `ls artifacts/mutate78y3.py` (or the newest `artifacts/mutate*.py`).
4. **Docs to extend:** ADR-017 (`docs/adr/ADR-017-realtime-relay.md`; grep `Built in step 78y3` for the section style) and `docs/architecture.md` §3.5 (grep `^### 3.5`, then its last "Sizes" line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, then `a74b903`, `935444c`, `adae10f` and `56ca8c0`. origin/main is still `8f96bd8`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Finish 79a1** in the order its "Left" list gives:
   1. **Mutation:** `artifacts/mutate79a1.py`, the list written first, with controls per group.
   2. **`pnpm build:tv`:** the relay worker's size (114.4 of 150 KB before; it now carries `openDatabase`), the backup worker's, and a per-file core-js probe of `helper-record.ts` (memory iptv-tv-bundle-polyfills).
   3. **Docs:** ADR-017 "Built in step 79a1", architecture.md §3.5.
   4. **Gates:** the full `pnpm test`, `pnpm lint`.
   5. **The PR routine** (below), then tick 79a1 with the merge.
3. **Then 79a2** (the TV's question and Settings › Trusted phones) in a fresh leg, unless 79a1 finished light.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `a74b903` (RELAY's partial note), `935444c` (the backup), `adae10f` (bodies, record, worker, engine), `56ca8c0` (the refinement), `a6c3f6e` (leg 290's handover), on `8f96bd8` (origin/main);
  - pushed; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`, `dist/` (leg 288's `build:tv`: stale now);
  - `artifacts/`: `typecheck-291.log`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 291:** the new and touched test files pass:
  - relay-frames, helper-record, relay-service (147 tests across those three);
  - companion, phone-relay, phone-relay-tv and engine-relay (164 with them);
  - backup-service and backup-service-sync (217).
  - Typecheck green; eslint clean on the touched files; rights-names 6/6.
- **Not run:** the full `pnpm test`, `pnpm lint`, `build:tv` (worker sizes), mutation, CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (291), saved in memory:**
- **iptv-data-layer-test-gotchas, leg 291:**
  - an event emitted after an IndexedDB read needs ~20 `setTimeout(0)` rounds in a test, because a fresh fake factory migrates over several tasks;
  - a new `kv` record + backup field follows the household's touch list.
- **iptv-zod-protocol-gotchas, leg 291:**
  - a new TV answer kind needs its own line in phone-relay's `answers()`, or it settles the wrong request (it fell through to `lineup`);
  - a worker-only answer (one that carries a key) leaves `RelayAnswer`'s type and is refused by `answer()`.

**Not in memory (this step only):**
- `helper-record.ts` imports only `@lablo/crypto`'s `fromBase64Url`, never `relay-frames`, so the backup worker stays zod-free. `HELPER_NAME_MAX` is copied, and helper-record.test pins it to `RELAY_HELPER_NAME_MAX`.
- It avoids `Number.isInteger` (core-js) and uses a literal 2^53-1. Confirm with the per-file probe.
- `RelayService.trust` drops the request from `pending` before the write. A session that ends during the write still keeps the phone on the TV, but no answer reaches the phone (a test pins this). 79a2's UI must expect `gone` after "Allow".

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-290: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd** (it did again this leg). Use absolute paths and `git -C`.
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.** The relay's cap in tests: test:relay 6, load:relay 8.
- **vitest doesn't typecheck:** run the typecheck after a type change.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.**
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: read the job's steps, then `gh run rerun <run> --failed`. A third cap in one PR is a needs-you.
  - Known flakes: memory iptv-ci-media-ffmpeg-apt. text-fit lands on XX:59 if e2e 2/2 starts at XX:40-45.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` binary (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.** Never call Cloudflare's API or deploy anything.
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`8f96bd8..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks (the TV, the web page and data are touched).
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** only the Samsung smoke every 5th leg (next at 295), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** §2's "79a (keeping a phone as a family helper)" calls:
- the six digits on both pairing paths, with only the TV's remote answering;
- the PIN on "Allow";
- 8 phones, named by the phone;
- the helpers in the backup even with logins off;
- the helpers kept out of the profile.

Still waiting: 50 live rooms per address (§5), the 78y3/78y1/78x4/78x3/78x2 calls (§2), 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
