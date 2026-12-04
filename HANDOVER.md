# Lablo IPTV: relay leg 298 opening prompt (written by leg 297, 2026-12-04)

You are leg 298 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-296** did every step up to 79a (enrolment of a family helper). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 297 (this one): 79b refined and split; 79b1 built and merged** (PR #327 as `7aa843a`).
  - **The design** (RELAY 79b "Refined in leg 297"): no standing room per TV (a room's phone seat is first-come for the room's life, so one helper or a removed phone could shut the others out). Instead the TV holds one socket on a **door** of the relay while Lablo is open and it has a helper. A helper's phone opens an ordinary room, takes its phone seat and **knocks** with the room's id; the relay passes it to the TV, which joins the room's `tv` seat. The phone's hello proves its helper key (HMAC over the transcript under X25519(phone helper secret, TV helper key)).
  - **79b1 built:** `apps/relay/src/door.ts` (the `Door` object: a self-certifying name = first 16 bytes of sha256("lablo.relay.door" ‖ 16-byte door key), no storage, a knock bucket of 10 then one per 5 s), `http.ts`'s `GET /v1/doors/<door>?key=` and `POST /v1/doors/<door>/knock`, `wrangler.json`'s `DOORS` and migration `v3`, crypto's `relayDoorName`, protocol's `relayKnockSchema`, `relayDoorNoticeSchema` (`{t:'door'}`, `{t:'knock', room}`), `RELAY_KNOCK_MAX_BYTES`.
  - Mutation `artifacts/mutate79b1.py`: 40/40 (unit 38, relay 2).
  - Docs: ADR-017 "How a helper reaches the TV" and "Built in step 79b1"; runbook relay.md; omar-checklist §2 (79b's calls) and §3 (the privacy line).
  - RELAY tick `486447c`.
- **Next: step 79b2, "The TV's listener"** (RELAY.md line 3545). Refine it first; it likely needs two legs (see next steps).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3528-3547:** 79b, its "Refined in leg 297", and 79b1-79b3.
2. **ADR-017** (`docs/adr/ADR-017-realtime-relay.md`):
   - lines 273-284 (how a helper reaches the TV; built in 79b1);
   - "The session" lines 34-51 (the handshake, th, the number) and "The TV's client" lines 65-75 (RelayService: open, sessions, reconnect, heartbeat), only as needed.
3. **The code 79b2 builds on, by grep, not whole:**
   - `packages/data/src/relay-service.ts` (888 lines: grep `export`, `open(`, `trust(`, the reconnect and ping code); `relay.worker.ts` (35 lines); `helper-record.ts` (148 lines: the TV's helper key pair `tv: {pk, sk}` and `phones`);
   - `packages/crypto/src/relay-session.ts` (308 lines: `startRelaySession`, `acceptRelaySession`, where th is made);
   - `packages/protocol/src/relay-frames.ts` lines 188 (the phone's `hello`) and 256 (`trusted`);
   - the phone's store `apps/web/src/remote/helper-store.ts` (its record gains `door`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `486447c`, `7aa843a`, `0d69d6e`.
   - origin/main is `7aa843a`; this handover and `486447c` aren't pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 79b2** in RELAY.md ("Refined in leg 298"). It is probably two legs. A split that fits:
   - **79b2a, the keys and bodies:**
     - crypto's helper proof, with shared vectors (`packages/crypto/test/vectors.json`, made by `make-vectors.ts` with Node, checked on Chromium 68);
     - the TV's door key = HKDF-SHA256(helper secret key, info "lablo.helper.door", 16 bytes);
     - the phone's `hello` gains the helper key and proof (optional fields);
     - `trusted` gains `door` (bytes16), and the worker's `trust(n)` answers it;
     - the phone store's record gains `door`.
   - **79b2b, the listener in data:**
     - the door socket with RelayService's reconnect, pacing and heartbeat;
     - a knock joins that room's `tv` seat with T = the helper key pair and a new seat key;
     - at most 3 helper sessions at once; knocks past that are ignored;
     - the proof is checked against a fresh read of the record, and the session is taken at once;
     - a removal's re-read ends that phone's session with a bye; no phone left closes the door;
     - a 4001 on the door stops listening (two TVs with one record).
   - Settle in the refinement:
     - whether the listener lives in the companion worker (`relay.worker.ts`) or a second long-lived worker (memory: the relay worker is 119.7 of its 150 KB);
     - how a session's th reaches the proof check (crypto's API).
3. **If refining finds a real trade-off** for Omar, add it to omar-checklist §2 and end the leg as needs-you with a numbered question. Otherwise build 79b2a: tests first (red on the old code), then the code. Run the full `pnpm test` before the first commit.
4. **Samsung smoke:** leg 300 is the next try (every 5th leg), when the TV answers by itself.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `486447c` (79b1 tick), `7aa843a` (PR #327's merge, origin/main), `0d69d6e` (refinement and docs), `a5507f2` (the door);
  - no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next` (unchanged this leg), `dist/` (built at `a0e5aae`; no TV change since);
  - `artifacts/`: `mutate79b1.py`, `mutate79b1-out/`, `mutate79b1-unit.log`, `mutate79b1-relay.log`, `pr-79b1.md`, `test-297.log`, `test-relay-297.log`, `typecheck-297.log`, `lint-297.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 297:**
  - full `pnpm test` (494 files, 14,373 passed), `pnpm typecheck`, `pnpm lint`, rights-names 6/6;
  - `pnpm test:relay` 17/17, with the door's three tests under `wrangler dev`;
  - the relay's dry-run bundle lists `env.DOORS (Door)`;
  - CI 10/10 on PR #327, merged.
- **Not verified:** nothing uses the door yet (79b2 is the TV, 79c the phone page); doors on Cloudflare itself wait for step 34.
- **Migrations and deploys:** none. The relay's migration `v3` goes with its first deploy at step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (297):**
- **The XX:59 trap has a second victim** (in memory iptv-text-fit-check): `e2e/reminders-page.spec.ts:90` failed at 08:59:57 UTC beside text-fit's "the focus should be guide/grid/0". On a PR that doesn't touch the TV, that's the trap: `gh run rerun <run> --failed`.
- **A guard that can't fire is an equivalent mutant:** remove it before the run. In door.ts that was a name shape check (only a well-formed name can equal the key's), a `gone` set (a socket the door closes is CLOSING at once) and a method check on a path only the worker reaches.
- **A strict decoder needs a test it alone fails:** a non-UTF-8 knock that is valid JSON once the stray byte reads as U+FFFD (`{"room":…,"x":"<0xff>"}`).
- **test:relay's opens:** `relay.relay.test.ts`'s last test uses up 127.0.0.1's opens. New relay tests open and join from TEST-NET addresses of their own (the door's use 192.0.2.97 and .98).
- **The phone page will need the relay's https origin in `/r`'s `connect-src`** for the knock's `fetch` (79c; `relayCsp` names only the socket origin today).

**From leg 295 (not in memory):**
- **The controller test's frame reader:** a TV session opens each frame once (it refuses a replay), so cache what you read, as `helping()`'s `got` does.
- **`page.goto` to a new `/r#…` hash** is a same-document navigation; the page's `hashchange` reloads it.
- **Don't open `lablo-helper` from a test before the page made it** (an open without a version makes it with no store); `keptTvs` checks `indexedDB.databases()` first.
- **The e2e relay's rooms live 30 s.**

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-296: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`, `7c31a5c`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:**
  - A value the TV and the phone share lives in `@lablo/protocol/relay-frames` (or `@lablo/protocol/relay`). A TV file imports only types from relay-frames (it imports zod) and pins its own copy by a unit test.
  - apps/web's tests may not import packages/data: an IndexedDB test of a web module goes in root `test/`.
- **e2e:web:**
  - Run `pnpm build:web` before any `e2e:web` after a web source change.
  - Local relay specs run with `--workers=2`, by `file:line`.
  - Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs.
- **Run the full `pnpm test` before a step's first commit**, not only the step's files.
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: `gh run rerun <run> --failed`.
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
  1. Run the secrets scan on `7aa843a..HEAD`.
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (next: 300), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** §2's "79b" calls (the TV with a helper stays connected to the relay while Lablo is open, so the relay could tell when it is on and from which addresses its helpers connect; up to 3 helpers at once; no question on the TV when a helper connects, but "‹name› is connected" shows) and §3's privacy line. Still waiting:
- §2: the 79a calls and the 78y3/78y1/78x4/78x3/78x2 calls;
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
