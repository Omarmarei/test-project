# Lablo IPTV: relay leg 301 opening prompt (written by leg 300, 2026-12-04)

You are leg 301 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-299** did every step up to 79b2b's code. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 300 (this one):**
  - **79b2b merged:** PR #329 as `5c8a07c` (CI 10/10 first run, ~20 min); ticked in `02f5e04`. The repo is PRIVATE again.
  - **Samsung smoke (5th leg) skipped:** the PC on home Wi-Fi (192.168.1.x), the TV silent at 10.50.231.x. Next smoke leg: 305.
  - **79b3 refined and split** (`aca7491`, RELAY 79b3 "Refined in leg 300"): **79b3a** the listener in the app (no UI), **79b3b** what the TV shows (the mark in remote.js, Settings' "Connected now", en/ar e2e, text-fit).
  - **79b3a built, committed green, NOT merged** (`0386e62`; mid-step stop at the context check, `27ccc87` writes it under 79b3a in RELAY):
    - data's client.ts: `createHelperListenerClient` and the listener's types.
    - engine.ts: `HelperListenerSession` and `helperListener()`; `relay()` and it share a private `relayWorker(make, end, stop)` (the worker's death = `ended`/`stopped` with `failed`; `close` posts `close`/`stopListening`, the worker ends `RELAY_CLOSE_GRACE_MS` later).
    - `apps/tv/src/lazy/helper-link.ts`: `createHelperLink` (start after the paint and after each "Allow"; a start or removal during a pending `listen` waits for it; `none`/`failed`/`stopped`/a failed call end the listener; `connected` signal; every helper request acked `refused` until 79d), `linkedHelpers` (Settings' removal → `changed()`), and `remoteLang` (moved here from companion.ts).
    - companion's optional `trusted` (called only when the worker answers `trusted`), passed by remote-file.ts; main wires the link (module level), `helperLink.start()` in `startWith`'s `afterPaint`, `trusted: () => helperLink.start()`, Settings' `helpers: linkedHelpers(dataEngine(), helperLink)`.
    - The Node helper phone moved to `e2e/helper-phone.ts` (used by `test/helper-listener.relay.test.ts` and the spec).
    - e2e `e2e/phone-remote-api.spec.ts:1539` "the helper listener (step 79b3a)" (English).
- **Next: finish 79b3a** (mutation, docs, the PR routine, the tick). Then 79b3b if the leg is still light.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md**: grep `79b3a. The listener in the app` (about line 3565) and read to `79b3b`'s line: the step and its "Mid-step stop (leg 300)" (what's built, what's left). The "Refined in leg 300" block just above it (about lines 3559-3564) only if you start 79b3b.
2. **Code for the mutation list:** `apps/tv/src/lazy/helper-link.ts` (whole, ~150 lines); engine.ts (grep `relayWorker`, `helperListener(`); companion.ts (grep `options.trusted`); main.tsx (grep `helperLink`). Template: `artifacts/mutate79b2b.py` (gitignored, in the worktree).
3. **Memory:** `mutation-script-windows`, `iptv-repo-public-lablo` and `gh-pr-checks-watch-race` (the PR routine), `iptv-ci-media-ffmpeg-apt` (flakes), `iptv-relay-workerd-gotchas` (its leg-300 line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` clean apart from gitignored files;
   - `log --oneline -6` shows this handover's commit, `27ccc87`, `0386e62`, `aca7491`, `02f5e04`, `5c8a07c`;
   - origin/main is `5c8a07c`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Mutation** (`artifacts/mutate79b3a.py`, from mutate79b2b.py). Write the mutant list first. Groups:
   - **helper-link** (`apps/tv/src/lazy/helper-link.test.ts`): the `relay === ''` guard, `session !== null → changed()`, the `again` hold (both branches), `found === 'listening'`, `if (more) changed()` and `listen(opened)` again, `end`'s guard and its clear, `kept` false → end, rejections → end, the `helperRequest` ack's `re`, `helperLeft`'s filter, `remoteLang`'s slice/lower-case/fallback, `linkedHelpers`' `if (gone)`.
   - **engine** (`apps/tv/src/data/engine-relay.test.ts`): `relayWorker`'s `name !== end`, the `over` guards, the posted `stop`, the grace timer, `helperListener`'s method names.
   - **companion** (`companion.test.ts`): `result === 'trusted'`.
   - **main wiring** by the e2e at `file:line` with `--workers=2`: drop `helperLink.start()` from `afterPaint` (the reload step fails), drop `trusted:` (the first knock fails), drop `linkedHelpers` (no bye). The e2e takes ~32 s plus server start.
   - A comment-only control per group; read each kill at its intended assertion.
3. **Docs:** ADR-017 "Built in step 79b3a" (grep `Built in step 79b2b` in `docs/adr/` for the place) and its status line; architecture.md "Built in step 79b3a" after "Built in step 79b2b" (about line 3664); engine.ts's header worker list (about line 60) names the listener's instance; RELAY 79b3a's done line replaces "Mid-step stop".
4. **The PR routine** (memory iptv-repo-public-lablo): secrets scan on `5c8a07c..HEAD`; flip public with the exact command **alone**; wait ~25 s; push `relay/iptv-20261101-214120`; `gh pr create --base main --head relay/iptv-20261101-214120 --title "Step 79b3a: the TV listens for its helper phones" --body-file artifacts/pr-79b3a.md` (write it; end it with the session's attribution lines); confirm 10 checks after ~20 s; bounded polls; merge on green (`--merge`); flip private at once (exact command alone); fetch and `merge --ff-only origin/main`.
5. **Tick 79b3a** in RELAY (PR #, merge commit, CI line), progress-log row 301, commit (scoped `git add RELAY.md`).
6. **If still light: 79b3b** (RELAY's "79b3b. What the TV shows"); stop at the context check.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, `27ccc87` (79b3a mid-step note), `0386e62` (79b3a code), `aca7491` (79b3 refined), `02f5e04` (79b2b tick), `5c8a07c` (origin/main, PR #329's merge);
  - `origin/relay/iptv-20261101-214120` is at `f9ff6a1` (leg 299's push); no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next` (leg 298; no web change since);
  - `dist/`: built this leg **before** `remoteLang` moved (rebuild with `pnpm build:tv` before any dist-based check);
  - `artifacts/`: `pr-79b2b.md`, `build-tv-300.log`, `test-relay-300.log`, `e2e-79b3a-{1,2,3,4}.log` (1-3 are the failing runs before the language fix), `typecheck-300.log`, `lint-300.log`, `test-300.log`, `playwright-web-results/`; legs 298-299's files (`mutate79b2b.py` and its outputs).
- **Nothing is running.**

## Verified vs not
- **Verified in leg 300 (79b3a, the content of `0386e62`):**
  - full `pnpm test` 496 files (14,451 passed, 14 skipped), `pnpm typecheck`, `pnpm lint`, rights-names 6/6;
  - `pnpm test:relay` 21/21 with the shared helper phone;
  - e2e `phone-remote-api.spec.ts:1539` 1/1 (Allow → knock 202, taken, a key acked `refused`; a reload listens again; Remove → `bye`, then knock 404);
  - sizes (`pnpm build:tv`): main.js Tizen 495.4 of 500 KB (+1.4), webOS 483.3; relay.worker.js 124.8 of 150 (unchanged).
- **Not verified:** mutation; CI; `verify:engines` (main.js changed; CI's engines job runs it); the other e2e specs (only CI's full run will show whether the new launch-time relay worker disturbs them); Arabic (79b3b).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (300):**
- **The TV's `<html lang>` is `en-US`** after onboarding with `locale=en-US`. Every relay call must pass `remoteLang(...)` (now in `apps/tv/src/lazy/helper-link.ts`): the worker's `checkRelayLang` throws on a full tag. Units with `'en'` passed; the e2e caught it (all knocks 404). Saved in memory iptv-relay-workerd-gotchas.
- **Code main imports can't live under `apps/tv/src/remote/`:** remote.js holds that whole folder (tools/build/src/lazy-files.ts). Main-side code goes in `apps/tv/src/lazy/`. remote.js may import main's modules (companion.ts imports `remoteLang` from the link).
- **Every TV launch now starts a relay worker after the paint** (`listen` → `none` → ended within ~1 s; it opens and closes the database, no socket). If another e2e on CI shows an IndexedDB `blocked`, a worker count or timing drift, suspect this first.
- **The e2e's knocks poll** (`expect.poll`, intervals 500/1000/2000/3000 ms, 20 s): the listener sits a moment after the paint or the "Allow"; a knock before that is 404. The phone opens rooms from `2001:db8:79b3:<0x100+SEED>::2` (4 rooms a run); the TV's room opens from `...::1`.
- **The leg's debug technique:** `page.on('console')` plus `page.on('worker', w => w.on('console', ...))` in the spec shows worker logs; remove them before committing (done).

**From leg 299:** test:relay's rooms live 8 s (`TEST_TTL_MS`), room cap 6 per address; helper tests use 192.0.2.120-127; wait for the door's `{t: 'door'}` before knocking. Reading a mutation kill: `sed -e 's/\x1b\[[0-9;]*m//g' artifacts/<out>/<group>-<name>.txt | grep "FAIL .*>"`. For 79b3: `stopped` comes alone (no `helperLeft` per session); `stop()` and `listen` say nothing; `helpersChanged()` answers false once nothing listens.

**From leg 298:** `sameHash` compares over its first argument's length; tweetnacl throws a plain `Error` on a wrong-sized key. The pad-key latency race is a standing `web` flake (`e2e/phone-remote-api.spec.ts:230`).

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`; legs 286-299: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`, `7c31a5c`, `da374d4`, `6decfb7`, `f9ff6a1`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **A Bash `cd` moves the leg's cwd** (leg 300 did it once by mistake). Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:** a value the TV and the phone share lives in `@lablo/protocol/relay-frames` (or `/relay`); a TV file imports only types from relay-frames. apps/web's tests may not import packages/data (IndexedDB tests go in root `test/`).
- **e2e:web:** `pnpm build:web` first after a web change; local relay specs with `--workers=2`, by `file:line`; every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`. The TV in e2e:web is Vite dev on port 5393 (live sources, no rebuild needed).
- **Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs. Run the full `pnpm test` before a step's first commit.
- **CI:** caps web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes; a slow `playwright install` caps a shard (`gh run rerun <run> --failed`); the XX:59 trap (text-fit, reminders-page); a failed job's log: `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`; a `gh pr checks` poll can return nothing once (loop on empty too).
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree; `git -C "<wt>"` and absolute paths; scoped `git add`, check `git diff --cached --name-only`, run the rights-names test after `git add`; commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, addresses (only TEST-NET and 2001:db8::) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, or Cloudflare's API, or deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (next: 305), only when the TV answers by itself; mute Lablo after launch. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.** Still waiting: §2's 79b calls (a TV with a helper stays connected to the relay while Lablo is open; up to 3 helpers at once; no question on the TV when a helper connects, "‹name› is connected" shows), the 79a calls and 78y3/78y1/78x4/78x3/78x2's; §3's privacy line for 79b; 50 live rooms per address (§5); 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
