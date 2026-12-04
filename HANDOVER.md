# Lablo IPTV: relay leg 299 opening prompt (written by leg 298, 2026-12-04)

You are leg 299 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-297** did every step up to 79b1 (the relay's door). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 298 (this one): 79b2 refined and split; 79b2a built and merged** (PR #328 as `3f3cfd4`).
  - **The refinement** (RELAY 79b2 "Refined in leg 298", no call for Omar):
    - the listener runs in the relay worker's bundle, as its own long-lived instance (main starts it in 79b3). The remote's per-opening worker and its 1 s close grace stay as they are;
    - th never leaves crypto's session object.
  - **79b2a built:**
    - crypto: `RelayPhoneSession.helperProof(helperSecretKey)` (HMAC-SHA256 under X25519(helper secret, T) over "lablo.helper.proof" ‖ th) and `RelayTvSession.checkHelper(helperPublicKey, proof)`, constant time, false for a wrong length or a low-order key;
    - crypto: `relayDoorKey(helperSecretKey)` (HKDF-SHA256, no salt, info "lablo.helper.door", 16 bytes), whose name is `relayDoorName`'s;
    - shared vectors: a new `relayHelper` section, made by hand in `make-vectors.ts` with Node;
    - protocol: the hello gains the optional `helper {key, proof}`, and `trusted` gains the required `door` (16 bytes);
    - data: the worker's `trust()` answers the door's name from the kept record's secret;
    - the phone: its record gains `door`.
  - Mutation `artifacts/mutate79b2a.py`: 27/27 (crypto 16, protocol 5, data 3, phone 3).
  - Docs: ADR-017 "Built in step 79b2a", architecture.md. RELAY tick `7536297`.
- **Next: step 79b2b, "The listener"** (RELAY.md line 3554). It is one big leg, possibly two: plan a mid-step stop.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3545-3555:** 79b2, its "Refined in leg 298", 79b2a's tick, 79b2b and 79b3.
2. **ADR-017** (`docs/adr/ADR-017-realtime-relay.md`):
   - lines 273-295: how a helper reaches the TV, and what 79b1 and 79b2a built;
   - "The TV's client" (line 65 on), only the parts you reuse: reconnecting, the heartbeat, pacing.
3. **The code 79b2b builds on, by grep, not whole:**
   - `packages/data/src/relay-service.ts` (891 lines): `RelayService` line 298; `connect` 489, `lost` 548, `ping` 581, `receive` 607, `accept` 628, `first` 759, `relayHandlers` 877. Its retry table, connect limit, heartbeat and pacing are what the door socket and each helper session need;
   - `relay.worker.ts` (35 lines), which serves `relayHandlers` and will also serve the listener's calls;
   - `helper-record.ts` (148 lines): `readHelpers`, the record `{tv: {pk, sk}, phones: [{id, key, name, added}]}`;
   - `apps/relay/src/door.ts` (152 lines): the door's notices `{t:'door'}` and `{t:'knock', room}`, its 4001 and 4400;
   - protocol's `relayDoorNoticeSchema` (`packages/protocol/src/relay.ts` line 129).
4. **The tests to model on:**
   - `packages/data/src/relay-service.test.ts` (1607 lines; grep its fakes: `setup`, `seated`, the `Phone` class at about line 205 and its `start` with `startRelaySession(tvKey, pair, reveal)`);
   - `test/relay-client.relay.test.ts` (test:relay against `wrangler dev`);
   - `apps/relay/test/relay.relay.test.ts` (the door's three tests, on 192.0.2.97 and .98).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -4` shows this handover's commit, `7536297`, `3f3cfd4`, `759c0f0`;
   - origin/main is `3f3cfd4`; this handover and `7536297` aren't pushed;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 79b2b** (data's `helper-listener.ts`), tests first, red on the old code. Decide early, by size, whether `RelayService` gains a `join(base, room, keys, lang)` (no POST) plus a helper mode, or the listener runs its own small session code. Reuse wins if the change to `RelayService` stays readable.
   - The hello's check: a `helper` key on a **fresh** read of the record (`readHelpers`) and `session.tv.checkHelper(fromBase64Url(key), fromBase64Url(proof))` true. Then take the session at once and tell main the phone's id and name; otherwise ack `refused` and leave the room.
   - Name the events apart from the remote's (e.g. `helper`, `helperLeft`, `helperRequest`, `stopped`), even though the instances are separate.
   - Limits: `RELAY_HELPER_SESSIONS_MAX` = 3. A knock past it, or for a room already joined, is ignored.
   - A 4001 at the door means `stopped` (two TVs with one record), and so does a 4400. `stop()` byes every session.
3. **test:relay:** a Node helper phone opens a room, knocks, and the listener joins and takes it. Also cover: a removed phone refused; `helpersChanged` ending a session; the cap of 3. Use TEST-NET addresses of its own (not 192.0.2.97/.98, which the door tests use; not 127.0.0.1, whose opens `relay.relay.test.ts`'s last test uses up).
4. **Gates:** full `pnpm test` before the first commit, typecheck, lint, the relay worker's size (`pnpm build:tv`: 120.4 of 150 KB now), mutation (`artifacts/mutate79b2b.py`, modelled on `mutate79b2a.py`), ADR-017 "Built in step 79b2b". Then the PR routine.
5. **Samsung smoke:** leg 300 is the next try (every 5th leg), when the TV answers by itself.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `7536297` (79b2a tick), `3f3cfd4` (PR #328's merge, origin/main), `759c0f0` (79b2a);
  - no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next` (built this leg at `759c0f0`) and `dist/` (built this leg at `759c0f0`);
  - `artifacts/`: `mutate79b2a.py`, `mutate79b2a-out/`, `mutate79b2a-{crypto,proto,data,phone}.log`, `pr-79b2a.md`, `test-298.log`, `typecheck-298.log`, `lint-298.log`, `build-tv-298.log`, `build-web-298.log`, `e2e-vectors-298.log`, `e2e-web-298.log`, `engines-298.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 298:**
  - full `pnpm test` (494 files, 14,396 passed), `pnpm typecheck`, `pnpm lint`, rights-names 6/6;
  - `e2e/crypto-vectors.spec.ts`, and the four helper e2e in en and ar (6 passed);
  - `pnpm verify:engines` on Chromium 68: 13/13, the vectors page 516/516 in the page and its worker;
  - CI 10/10 on PR #328, merged.
- **Not verified:** nothing listens at the door yet (79b2b), the TV app doesn't start a listener (79b3), and the phone page doesn't knock (79c). Doors on Cloudflare itself wait for step 34.
- **Migrations and deploys:** none. The relay's migration `v3` goes with its first deploy at step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (298):**
- **`sameHash` in relay-session.ts compares over its first argument's length.** A MAC check must test the received value's length itself. tweetnacl's `scalarMult` throws a plain `Error` on a wrong-sized key, so check lengths first. Both are in memory iptv-crypto-gotchas.
- **The pad-key latency race is a standing flake of `web`** (`e2e/phone-remote-api.spec.ts:230`, `toBeGreaterThan`): `gh run rerun <run> --failed` once the run's other jobs finish (memory iptv-ci-media-ffmpeg-apt).
- **The Chromium 68 check of the vectors is `pnpm verify:engines`** (about 20 minutes, Docker; the vectors page runs last). Run `pnpm build:tv` first.
- **The vectors' cross-implementation rule:** `make-vectors.ts` computes every answer with Node (X25519 via `diffieHellman`, HMAC, HKDF, SHA-256), never through `@lablo/crypto`. Then `pnpm exec tsx packages/crypto/test/make-vectors.ts --write`. `vectors.test.ts` counts checks per section and lists, for each changed vector, the exact checks that must fail.

**From leg 297 (not in memory):**
- **A guard that can't fire is an equivalent mutant:** remove it before the run.
- **A strict decoder needs a test it alone fails** (a non-UTF-8 knock that is valid JSON once the stray byte reads as U+FFFD).
- **test:relay's opens:** `relay.relay.test.ts`'s last test uses up 127.0.0.1's opens; new relay tests open and join from TEST-NET addresses of their own.
- **The phone page will need the relay's https origin in `/r`'s `connect-src`** for the knock's `fetch` (79c; `relayCsp` names only the socket origin today).

**From leg 295 (not in memory):**
- **The controller test's frame reader:** a TV session opens each frame once (it refuses a replay), so cache what you read, as `helping()`'s `got` does.
- **Don't open `lablo-helper` from a test before the page made it**; `keptTvs` checks `indexedDB.databases()` first.
- **The e2e relay's rooms live 30 s.**

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-297: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`, `7c31a5c`, `da374d4`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:**
  - A value the TV and the phone share lives in `@lablo/protocol/relay-frames` (or `@lablo/protocol/relay`). A TV file imports only types from relay-frames (it imports zod) and pins its own copy by a unit test. The relay worker may import relay-frames' values.
  - apps/web's tests may not import packages/data: an IndexedDB test of a web module goes in root `test/`.
- **e2e:web:**
  - Run `pnpm build:web` before any `e2e:web` after a web source change.
  - Local relay specs run with `--workers=2`, by `file:line`.
  - Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.
- **Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs.
- **Run the full `pnpm test` before a step's first commit**, not only the step's files.
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: `gh run rerun <run> --failed`.
  - The XX:59 trap hits text-fit and reminders-page: rerun on a PR that doesn't touch the TV.
  - Known flakes: memory iptv-ci-media-ffmpeg-apt.
  - A failed job's log: `gh api repos/Omarmarei/Lablo/actions/jobs/<job>/logs`.
  - A `gh pr checks` poll can return nothing once (network): loop on an empty answer too.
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
  1. Run the secrets scan on `3f3cfd4..HEAD` (vectors.json's quoted hex is deterministic test data).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (next: 300), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.** Still waiting:
- §2: the 79b calls (a TV with a helper stays connected to the relay while Lablo is open; up to 3 helpers at once; no question on the TV when a helper connects, but "‹name› is connected" shows), the 79a calls and the 78y3/78y1/78x4/78x3/78x2 calls;
- §3's privacy line for 79b;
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
