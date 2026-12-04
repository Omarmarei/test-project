# Lablo IPTV: relay leg 297 opening prompt (written by leg 296, 2026-12-04)

You are leg 297 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-295** did every step up to 79a3's e2e. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 296 (this one): 79a3 finished and merged; 79a ticked** (79a1-79a3, PRs #324-#326).
  - The real-TV e2e's short 4.4 s run is real: it reads the TV's own alert (title with the phone's name, message with the phone's digits). The comparable "typed code" test takes 5.0 s.
  - Mutation `artifacts/mutate79a3.py`: **87/87** in five groups (store 22, controller 26, phone-relay 4, state 19, page 16).
  - Writing the list removed unreachable guards in `helper-store.ts` and `remote.ts`, and added five test cases (`06b03e9`).
  - Docs: ADR-017 "Built in step 79a3", architecture.md §3.5.
  - PR #326 merged as `b962a31` after all 10 checks. `e2e 2/2` first hit the XX:59 text-fit trap and was green on `rerun --failed`.
  - RELAY tick `8ef1869`; omar-checklist §2's 79a item now says "built" (this handover's commit).
- **Next: step 79b, "The TV listens"** (RELAY.md, `grep -n "79b. \*\*The TV listens" RELAY.md`). It is unrefined: refine it first.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **Step 79 in RELAY.md:**
   - lines 3377-3388 (79's "Refine first against" pointers, incl. the relay's room limits);
   - 79a's "Refined in leg 291" from line 3389, only the flow items about 79b (grep `79b` in lines 3389-3423);
   - 79b-79f at lines 3528-3541.
2. **PLAN-2 §6.4** (`docs/PLAN-2.md` lines 292-304).
3. **ADR-017 "The family helper"** (`docs/adr/ADR-017-realtime-relay.md` lines 247-273): the design, and what 79a1-79a3 built.
4. **The code 79b builds on, by grep, not whole:**
   - TV: `apps/tv/src/remote/companion.ts` (header, `createCompanion`) and `packages/data/src/relay-service.ts` (`helpers`, the TV's helper key pair);
   - relay: `apps/relay/src/` (rooms, `limits.ts`) and `packages/protocol/src/relay.ts:22-24` (`RELAY_ROOM_TTL_MS`, `RELAY_ROOM_IDLE_MS`);
   - phone: `apps/web/src/remote/helper-store.ts` (the record holds `tvKey`, 79b's room key) and `phone-relay.ts`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `8ef1869`, `b962a31`, `06b03e9`.
   - origin/main is `b962a31`. The branch is pushed up to `06b03e9`; this handover and `8ef1869` aren't pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 79b** in RELAY.md ("Refined in leg 297"), and split it into sub-steps of about one leg each if it needs more. Settle at least:
   - how the TV and a helper find the same room without the server learning more than it does now (the room from the TV's helper key?);
   - how the room lives within the relay's limits: 12 h at most, closes 10 minutes after everyone left, 50 live rooms per address;
   - the handshake that proves the phone's secret at each connection (ADR-017: "79b's handshake proves the secret at every connection");
   - a removed phone refused, and its session ended if it is connected (RELAY 79a, "What removal does");
   - "Helper connected" on the TV, and where it shows.
3. **If refining finds a real trade-off** for Omar (for example, the server learning when a TV is on): add it to omar-checklist §2 and end the leg as needs-you, with a numbered question.
4. **Otherwise, build the first sub-step:** tests first (red on the old code), then the code. Run the full `pnpm test` before the first commit.
5. **Samsung smoke:** not this leg. The next try is leg 300 (every 5th leg; 295 and 296 skipped it: the PC was on home Wi-Fi).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `8ef1869` (RELAY tick), `b962a31` (PR #326's merge, origin/main), `06b03e9` (mutation changes, docs), `ac3806c`;
  - no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: rebuilt clean after the mutation run (`artifacts/build-web-296.log`);
  - `dist/`: built at `a0e5aae`, still valid (no TV change since but a comment);
  - `artifacts/`: `mutate79a3.py` and `mutate79a3-out/`, `pr-79a3.md`, `test-296.log`, `lint-296.log`, `typecheck-296.log`, `e2e-296.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 296:**
  - full `pnpm test` (492 files), `pnpm typecheck`, `pnpm lint`, rights-names 6/6;
  - the four helper e2e (scripted TV en/ar, real TV en/ar);
  - CI 10/10 on PR #326, merged.
- **Not verified:**
  - the PIN path against the real parental pad from the phone page;
  - anything on a real TV (79f is `[needs TV]`).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (296), in memory:**
- **mutation-script-windows, leg 296:**
  - IndexedDB guards that can never fire are equivalent mutants: remove them before the run (`onblocked` on a v1 open; `typeof` before `Number.isFinite`; a same-id check before delete-then-put in one transaction; null checks on keyPath records).
  - Cast to `readonly unknown[]` for `includes` instead of a `!== undefined` guard.
- **CI's XX:59 text-fit trap** (memory iptv-text-fit-check, leg 202): `programme-body` not found in text-fit's guide at 07:59 UTC. Check the clock, then `gh run rerun <run> --failed`.

**From leg 295 (not in memory):**
- **The controller test's frame reader:** a TV session opens each frame once (it refuses a replay), so cache what you read, as `helping()`'s `got` does.
- **`page.goto` to a new `/r#…` hash** is a same-document navigation; the page's `hashchange` reloads it. So an `addInitScript` applies to the next room's page.
- **Don't open `lablo-helper` from a test before the page made it.** An open without a version creates it with no store, and the page's v1 open then runs no upgrade. `keptTvs` checks `indexedDB.databases()` first.
- **The e2e relay's rooms live 30 s.** The scripted-TV helper test uses three rooms per locale.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-295: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`, `4b3a992`, `d312f02`, `ac3806c`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths, `git -C` and `pnpm --dir`.
- **Shared values:**
  - A value the TV and the phone share lives in `@lablo/protocol/relay-frames`. A TV file imports only types from there (the module imports zod) and pins its own copy by a unit test.
  - apps/web's tests may not import packages/data: an IndexedDB test of a web module goes in root `test/` (memory iptv-zod-protocol-gotchas).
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
  1. Run the secrets scan on `b962a31..HEAD`.
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke every 5th leg (next: 300), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
- §2: the 79a calls (keeping a phone as a family helper; now built) and the 78y3/78y1/78x4/78x3/78x2 calls;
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
