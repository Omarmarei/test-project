# Lablo IPTV: relay leg 293 opening prompt (written by leg 292, 2026-12-04)

You are leg 293 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-291** did every step up to 79a1's build. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 292 (this one): 79a1 done and merged** (PR #324, merge commit `d30be04`).
  - **Mutation** (`artifacts/mutate79a1.py`, the list written first): 103/103 in six groups, each kill read at the test it was written for. The list found 4 missing relay-service tests, added before the run (`03e54fe`); `splitHelpers`' dead early return went.
  - **Sizes:** the relay worker 114.4 → 119.7 KB of 150; no new core-js module.
  - **Docs:** ADR-017 "The family helper (step 79)" with "Built in step 79a1"; architecture.md §3.5 (`a84fab9`).
  - **Gates:** full `pnpm test` (489 files, 14,215 passed), lint, typecheck, rights-names 6/6; CI 10/10. The repo was flipped back to PRIVATE.
- **Next: 79a2, the TV's question and Settings › Trusted phones.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:**
   - 79a's "Refined in leg 291": grep `Refined in leg 291`, then read its flow (steps 4-6), "The TV's record" and "Settings › Trusted phones" (about 30 lines).
   - 79a2's own lines: grep `79a2. The TV's question` (about 6 lines).
2. **The companion** (`apps/tv/src/remote/companion.ts`):
   - `RemoteView` (lines 80-105) and the views' buttons;
   - `keys.free()` (line 178);
   - the request routing around line 330-355; the `trust` line is 350, `acked('refused')` until now.
3. **The data side you call:**
   - `RelaySession.trust(n, tv)` in `apps/tv/src/data/engine.ts` (grep `trust(n: number`). It returns `RelayTrustResult`: `trusted` | `full` | `failed` | `gone`.
   - `DataEngine.helpers()` / `forgetHelper(id)` (grep `withRelayWorker`).
   - A trust reaches main as the `request` event `{session, body: {k:'trust', n, name}}`, never with its key.
4. **Settings:**
   - `apps/tv/src/settings/settings-items.ts` lines 14-16: the new item `helpers` goes after `remote`;
   - `settings-state.ts` around lines 298 and 326: how `remote` is gated and opened;
   - `SettingsScreen.tsx` line 455: the row's words; line 37: `CHECK_SCREEN` from `pin-check.ts`;
   - the PIN-on-action model is 78y1's "Your TVs": grep `Built in step 78y1` in `docs/architecture.md`.
5. **Words:**
   - the question's words go in `apps/tv/src/i18n/en-remote.ts` (remote.js); the settings page's in en.ts/ar.ts;
   - memory iptv-i18n-on-demand says where each catalog's words live.
6. **e2e model:** `e2e/phone-remote-api.spec.ts`, a scripted phone over the relay with the real TV app. Memory iptv-ui-test-gotchas and iptv-text-fit-check apply.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `f35696b` (RELAY's tick) and `d30be04` (the merge).
   - origin/main is `d30be04`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 79a2 in RELAY** if a detail is open (the view's buttons and focus, where Settings' page lives, the budget plan), then build it:
   - **The companion's `trust` view:**
     - push the remote screen if it isn't on top;
     - answer `busy` when `keys.free()` says no;
     - the phone's keys and texts are `refused` while the question shows;
     - Allow → the PIN on a TV with one → `session.trust(n, platform)`;
     - Don't allow and Back → `answer({k:'ack', re:n, why:'refused'})`;
     - the phone leaving drops the question back to `paired`.
   - **Settings › Trusted phones:** the list, removal after a question, the empty text.
   - **en/ar words, and text-fit** for both screens.
   - **Tests:** units first, red on the old code; e2e en/ar with a scripted phone (allowed, refused, full, removed); mutation.
   - **Budgets:** settings.js is 186.7 of 200 KB, and main.js 493.3 of 500 on Tizen.
3. **The PR routine** (below), then tick 79a2. 79a3 (the phone page) follows in a fresh leg.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `f35696b` (79a1 ticked), on `d30be04` (origin/main, PR #324's merge);
  - pushed; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: this leg's `build:tv`, current at `03e54fe`;
  - `artifacts/`: `mutate79a1.py`, `mutate79a1-read.py`, `mutate79a1-out/`, `build-tv-292.log`, `test-292.log`, `lint-292.log`, `typecheck-292.log`, `pr-79a1.md`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 292:** mutation 103/103; full `pnpm test`, lint and typecheck green; `build:tv` within every budget; CI 10/10 on PR #324; merged.
- **Not verified:** `relay.worker.ts`'s `openDb` runs only in a built TV. 79a2's e2e is its first check (named, not run, in 79a1's mutation).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (292), saved in memory:**
- **mutation-script-windows, leg 292:**
  - the reader script names each kill's failing test;
  - `} catch {` → `} finally {` drops a catch with valid syntax;
  - for each `await` in a method, list what can change across it and test each.
- **iptv-repo-public-lablo, leg 292:** the secrets scan recipe. A hit already in main's history (`git log origin/main -S`) is no new exposure.
- **iptv-tv-bundle-polyfills, leg 292:** the sizes after 79a1, and the per-file probe with a base version.

**For 79a2 (not in memory):**
- **What "Allow" returns:**
  - `trusted`: the worker sent `trusted`.
  - `full`: it sent `ack full`.
  - `failed`: it sent `ack refused`.
  - `gone`: nothing was sent. Either the question was already answered, or the session ended. A session that ends during the write still keeps the phone.
  - The companion sends nothing itself after `trust()`: it only moves the view on.
- **A second Allow while one writes is `gone`:** the request leaves `pending` before the write.
- **At 8 phones** the worker acks `full` and main never hears the trust. A key already kept is asked about again (a new name).
- **Main can't answer with `trusted`:** `answer` refuses it. "Don't allow" is an `ack refused` through `answer`.
- **`helpers()`/`forgetHelper()` each start and end a relay worker of their own.** They reject without a worker (tests: `engine-relay.test.ts`).

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-291: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths and `git -C`.
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.** The relay's cap in tests: test:relay 6, load:relay 8.
- **vitest doesn't typecheck:** run the typecheck after a type change.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs (Vite reloads).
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
  1. Run the secrets scan on the new commits (`d30be04..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** only the Samsung smoke every 5th leg (next at 295), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
- §2: the 79a calls (keeping a phone as a family helper) and the 78y3/78y1/78x4/78x3/78x2 calls;
- 50 live rooms per address (§5);
- 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
