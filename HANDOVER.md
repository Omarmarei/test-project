# Lablo IPTV: relay leg 300 opening prompt (written by leg 299, 2026-12-04)

You are leg 300 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-298** did every step up to 79b2a (the helper's proof and the door key, PR #328 `3f3cfd4`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 299 (this one): 79b2b built, committed and green, NOT yet merged.** It stopped at the context check before the PR routine (a mid-step stop; RELAY 79b2b says so).
  - **Built** (`bb110c3`):
    - `RelayService` gains `join(base, room, keys, lang, check)` (a helper's room: no POST; the hello needs a confirmed reveal, a `helper` and `checkHelper` true, then `check` must find the key on a fresh record read; taken at once with a `helper` event; refused → the TV leaves the room, `ended` with the new reason `over`; the phone's bye ends the room too; a helper's `trust` refused; phase `proving` meanwhile) and `sit(base, doorKey)` (the door: `Room.keys` null, text frames are door notices, `knock` events, binary ignored).
    - data's new `helper-listener.ts`: `HelperListener` + `helperListenerHandlers` (`listen`, `helpersChanged`, `answerHelper`, `stopListening`; events `helper {id, phone, name, lang}`, `helperLeft {id}`, `helperRequest {id, body}`, `stopped {why}`). One door plus up to `RELAY_HELPER_SESSIONS_MAX` = 3 rooms; the record check re-reads when `helpersChanged` came meanwhile; a 4001/4400 at the door stops everything.
    - `relay.worker.ts` serves both handler sets from one options object.
    - Relay fakes moved to `packages/data/src/relay-test-support.ts`.
  - **Docs** (`d710cb1`): ADR-017 "Built in step 79b2b" and its status line, architecture.md's "Built in step 79b2b", RELAY 79b2b's notes ("Built in leg 299", "Mid-step stop", "For 79b3"), progress row 299. `test/relay-worker-bundle.test.ts` calls `listen` on the bundled worker.
- **Next: finish 79b2b (the PR routine, then the tick).** No code work is left. Then the Samsung smoke (leg 300 is the 5th), then refine 79b3 if the leg is still light.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md**: grep `79b2b. The listener` (about line 3554) and read to `79b3`'s line: the step, "Built in leg 299", "Mid-step stop", "For 79b3".
2. **Memory** `iptv-repo-public-lablo` and `gh-pr-checks-watch-race` (the PR routine), `iptv-ci-media-ffmpeg-apt` (the flakes), `iptv-samsung-tv` (the smoke).
3. **For refining 79b3 only** (after the merge, if light): `packages/data/src/helper-listener.ts`'s header (lines 1-30); architecture.md "Built in step 79b2b" (grep it); `apps/tv/src/data/engine.ts` (grep `relay(`, `RelaySession`, `startRelayWorker`); the 79a2 Settings page (grep `Trusted phones` in architecture.md for its files).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit, `d710cb1`, `bb110c3`, `6decfb7`;
   - origin/main is `3f3cfd4`; nothing of this leg is pushed;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The PR routine** (memory iptv-repo-public-lablo), body ready in `artifacts/pr-79b2b.md` (written this leg; add nothing but a line if the routine changes):
   1. Secrets scan on `3f3cfd4..HEAD`.
   2. Flip public with the exact command **alone** in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   3. Wait ~25 s, `git -C "<wt>" push origin relay/iptv-20261101-214120`, `gh pr create --base main --head relay/iptv-20261101-214120 --title "Step 79b2b: the TV's helper listener" --body-file artifacts/pr-79b2b.md`. ~20 s later confirm 10 checks.
   4. Poll in bounded foreground loops (≤ 9 min each). Merge on green: `gh pr merge N --merge`. A known flake (memory iptv-ci-media-ffmpeg-apt): `gh run rerun <run> --failed` once the run's other jobs finish.
   5. Flip private at once (exact command alone), wait ~20 s, `git -C "<wt>" fetch origin`, `git -C "<wt>" merge --ff-only origin/main`.
3. **Tick 79b2b** in RELAY: replace the "Mid-step stop" bullet with the done line (PR #, merge commit, CI 10/10 and any rerun), progress-log row 300, commit (scoped `git add RELAY.md`). The tick commit isn't pushed (it rides with the next PR, as `7536297` did).
4. **Samsung smoke** (leg 300 is the 5th leg): only when the TV answers by itself (memory iptv-samsung-tv, iptv-tv-autonomous-muted: never ask Omar to act at a TV; mute Lablo after launch). Not answering is fine: note it and go on.
5. **If still light: refine 79b3** (read-only planning: write "Refined in leg 300" under 79b3 in RELAY, split it if it is over two legs; 79b3 has main start the listener, the "‹name› is connected" mark, Settings' "Connected now", e2e en/ar with a Node helper phone over the real relay, text-fit at both sizes). Don't start building it past the context check.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `d710cb1` (79b2b docs), `bb110c3` (79b2b code), `6decfb7` (leg 298 handover), `7536297` (79b2a tick), `3f3cfd4` (origin/main);
  - no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `dist/` (built this leg at `bb110c3`); `apps/web/.next` (leg 298, `759c0f0`; no web change since);
  - `artifacts/`: `mutate79b2b.py`, `mutate79b2b-out/`, `mutate79b2b-{service-1,service-2,service-3,listener-1,listener-2,listener-3,worker}.log`, `pr-79b2b.md`, `test-299.log`, `test-relay-299.log`, `typecheck-299.log`, `lint-299.log`, `build-tv-299.log`; leg 298's files too.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 299 (at `bb110c3` + the bundle test):**
  - full `pnpm test` 495 files (14,438 passed, 14 skipped), `pnpm typecheck`, `pnpm lint`, rights-names 6/6;
  - `pnpm test:relay` 21/21 (the 4 new helper-listener tests under `wrangler dev`), `test/relay-worker.relay.test.ts` and `test/relay-worker-bundle.test.ts` after `pnpm build:tv`;
  - mutation 46/46, each kill read at its intended test;
  - sizes: relay.worker.js 124.8 of 150 KB (+4.4), main.js 494.0 (unchanged).
- **Not verified:** CI on the PR (not opened yet). `verify:engines` wasn't run (no TV-page or crypto change; the worker bundle passed its Chromium 68 stand-in realm). Nothing starts the listener in the app yet (79b3); the phone page doesn't knock yet (79c). Doors on Cloudflare itself wait for step 34.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (299):**
- **test:relay's rooms live 8 s** (`TEST_TTL_MS`) and its room cap is 6 per address: the helper tests use 192.0.2.120-127, at most 4 rooms per address. Wait for the door's `{t: 'door'}` before knocking (a knock before it is 404). Saved in memory iptv-relay-workerd-gotchas.
- **The relay fakes are shared** in `packages/data/src/relay-test-support.ts` (`FakeTimers`, `FakeSocket` with `seated()` and `knock(room)`); `relay-service.test.ts` imports them.
- **Reading a mutation kill:** the script's summary repr keeps ANSI codes; read each kill with `sed -e 's/\x1b\[[0-9;]*m//g' artifacts/mutate79b2b-out/<group>-<name>.txt | grep "FAIL .*>"`.
- **79b3 notes** (RELAY "For 79b3"): `@lablo/data` exports the listener from its index, not from `client.ts`; `stopped` comes alone (no `helperLeft` per session); `stop()` and `listen` say nothing; `helpersChanged()` answers false once nothing listens.

**From leg 298:** `sameHash` compares over its first argument's length; tweetnacl throws a plain `Error` on a wrong-sized key (memory iptv-crypto-gotchas). The pad-key latency race is a standing `web` flake (`e2e/phone-remote-api.spec.ts:230`). The vectors' rule: `make-vectors.ts` computes with Node, never `@lablo/crypto`.

**From leg 297 (not in memory):** a guard that can't fire is an equivalent mutant (remove it before the run); a strict decoder needs a test it alone fails; the phone page will need the relay's https origin in `/r`'s `connect-src` for the knock's `fetch` (79c).

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`; legs 286-298: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`, `7c31a5c`, `da374d4`, `6decfb7`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:** a value the TV and the phone share lives in `@lablo/protocol/relay-frames` (or `/relay`); a TV file imports only types from relay-frames. apps/web's tests may not import packages/data (IndexedDB tests go in root `test/`).
- **e2e:web:** `pnpm build:web` first after a web change; local relay specs with `--workers=2`, by `file:line`; every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.
- **Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs. Run the full `pnpm test` before a step's first commit.
- **CI:** caps web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes; a slow `playwright install` caps a shard (`gh run rerun <run> --failed`); the XX:59 trap (text-fit, reminders-page); a failed job's log: `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`; a `gh pr checks` poll can return nothing once (loop on empty too).
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree; `git -C "<wt>"` and absolute paths; scoped `git add`, check `git diff --cached --name-only`, run the rights-names test after `git add`; commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, addresses (only TEST-NET and 2001:db8::) or personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, or Cloudflare's API, or deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (this one, 300), when the TV answers by itself; mute Lablo after launch. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.** Still waiting: §2's 79b calls (a TV with a helper stays connected to the relay while Lablo is open; up to 3 helpers at once; no question on the TV when a helper connects, "‹name› is connected" shows), the 79a calls and 78y3/78y1/78x4/78x3/78x2's; §3's privacy line for 79b; 50 live rooms per address (§5); 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
