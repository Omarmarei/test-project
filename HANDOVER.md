# Lablo IPTV: relay leg 290 opening prompt (written by leg 289, 2026-12-04)

You are leg 290 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-288** did every step up to 78y2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 289 (this one): 78y3 built, tested, mutated and documented; NOT merged.** A mid-step stop at the context check (302k). The step stays unticked; RELAY 78y3 has "Refined in leg 289" and "Partial in leg 289" (what's done, what's left).
  - **What it is** (the relay's cost guard, Omar's decision 12): at most 50 live rooms per address (IPv6 by its /64).
    - A second Durable Object class, `Address` (binding `ADDRESSES`, migration `v2`), logic in `apps/relay/src/cap.ts` (`AddressCore`, `addressFetch`, `addressName`, `readClaim`, `roomCap`).
    - Named by HMAC-SHA256 of `rateKey`'s output under the Worker secret `LABLO_RELAY_ADDRESS_KEY`. No key of 32+ characters: every open answers 500 (fail closed, never a guessable hash).
    - The open (`http.ts`): the open limit, then `POST /claim {ticket}` (a random 16-byte ticket, not the room's id), then the room's `/open {address, ticket}`. At the cap: 429 with `Retry-After: 60` and CORS, the open limit's exact answer; nothing opened or written. A room that fails to open gives its place back.
    - The room (`room.ts`) keeps `claim` in its record and, after deleting itself at its end, calls `giveBack` (a failure swallowed). The address's alarm and each claim drop places past their `until` (claim time + the room's TTL).
    - `ROOMS_PER_ADDRESS` 50 in `limits.ts` (with `lowered`, now shared with `roomTimes`). `LABLO_RELAY_ROOM_CAP` only lowers it: test:relay 6, load:relay 8.
  - **Commits:** `6d4cfa9` (code and tests), `6883db2` (docs and RELAY). Pushed. **No PR yet.**
  - **Checks run:** relay units 109/109 (tests written first: 8 red on the old code), `apps/relay` typecheck, eslint on every touched file, `tools/engines/src/relay-server.test.ts` 4/4, rights-names, `pnpm test:relay` 14/14, `pnpm load:relay` 3/3 (key round trip p99 187 ms).
  - **Mutation** (`artifacts/mutate78y3.py`, gitignored): unit 42/42, workerd 3/3 under test:relay, both controls survived, kills read at their tests.
  - **Docs:** ADR-017 "Abuse and load" › "Built in step 78y3" and "What it keeps"; runbook relay.md (the numbers, the routes, the key, the cost quoted from Cloudflare's pricing page, step 34's `wrangler secret put`); architecture.md "Built in step 78y3"; omar-checklist §1 (step 34's secret) and §2 (78y3's calls).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md step 78y3**: grep `Partial in leg 289` and read that block (about 8 lines). Don't re-read the refinement unless something fails.
2. **The PR body draft:** `artifacts/pr78y3.md` (gitignored). Replace `MUTATION_LINE` with "unit 42/42, workerd 3/3 (each group with a passing control)".
3. **Memory:** iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-relay-workerd-gotchas (its leg 289 line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `6883db2` and `6d4cfa9`. origin/main is `6c66492`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Finish 78y3:**
   1. The full checks: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm --filter @lablo/relay build` (wrangler's dry-run bundle). No TV bundle changed, so no `build:tv`.
   2. Optional: the relay e2e:web specs locally, as CI runs them (`pnpm e2e:web e2e/remote-page-api.spec.ts e2e/phone-remote-api.spec.ts --workers=2`). Stop any `pnpm relay:dev` first. `.next` was built in leg 286 with no web change since. CI's `web` job runs them anyway.
   3. **The PR routine** (below). CI must show 10 checks, `relay` and `web` and `engines` among them (this change touches `apps/relay`, `playwright.web.config.ts` and `tools/engines`).
   4. After the merge: tick 78y3 in RELAY ("Done in leg 290: PR #N merged as …"), add progress-log row 290, update the parent 78y line if all three are ticked (tick 78y), commit, push.
3. **Then step 79** (Family helper, PLAN-2 §6.4) if the leg is still light. Otherwise hand over.
4. **The Samsung smoke is due this leg (290)**, only if the TV answers by itself (memory iptv-samsung-tv). Never ask Omar to act at a TV.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `6883db2` (docs) and `6d4cfa9` (code), on `3c00f29` (leg 288's handover);
  - pushed to origin; **no PR open**; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged this leg). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next` (leg 286), `dist/` (leg 288's `build:tv`);
  - `artifacts/`: `mutate78y3.py`, `mutate78y3-unit.log`, `mutate78y3-relay.log`, `mutate78y3-out/`, `test-relay-78y3.log`, `load-relay-78y3.log`, `pr78y3.md`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 289:** everything under "Checks run" and "Mutation" above.
- **Not run:** the full `pnpm test`, the root typecheck and lint, the relay's dry-run build, `test:web`, e2e:web's relay specs, verify:engines' relay check (CI's `engines` job), anything on Cloudflare (nothing deploys before step 34).
- **Migrations and deploys:** none. The `v2` Durable Object migration is in `wrangler.json` and applies at step 34's first `wrangler deploy`. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (289), saved in memory** (iptv-relay-workerd-gotchas, relay-leg-context-budget):
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`**, or every open answers 500. The four starters pass it: `apps/relay`'s `dev` script, `apps/relay/test/relay-server.ts` (`LOCAL_ADDRESS_KEY`), playwright.web's relay command, tools/engines' `wranglerArgs`. A new starter must too.
- **load:relay's cap is 8:** its households are 20 of 5 rooms. A load test opening more than 8 live rooms from one address meets the cap.
- **test:relay's cap test** opens 8 rooms from `192.0.2.78` and 1 from `192.0.2.79`: none of 127.0.0.1's 10 opens a minute.
- **vitest doesn't typecheck:** a constructor parameter property named like a private method (`release`) silently replaced the method. Run the typecheck after a class change.

**Not in memory (this step only):**
- **The PR body draft** says "Deploys nothing". Step 34 must run `wrangler secret put LABLO_RELAY_ADDRESS_KEY` before its first deploy (runbook relay.md "Step 34", omar-checklist §1).
- **One mutation kill came through a SyntaxError:** `http/room-body-missing`'s in-process test failed on `.json()` of the front's empty 500. It's a real kill: the room refused the open.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; leg 286's: `git show 56a2855:HANDOVER.md`; leg 287's: `git show 3b6c9d1:HANDOVER.md`; leg 288's: `git show 3c00f29:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.**
- **Playwright flags:** write `--project=chromium`, and filter by `file:line`.
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each. A slow `playwright install` can eat a cap: `gh run rerun <run> --failed` once the run completes.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the browser and media installs, the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap.
  - text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once, then poll `commits/<sha>/check-suites --jq .total_count`.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` binary (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data. The local address key is deliberately not a secret.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.** Never call Cloudflare's API or deploy anything.
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`6c66492..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file artifacts/pr78y3.md`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** only the Samsung smoke every 5th leg (due now, at 290), when the TV answers by itself. Mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** §2's "78y3" calls (the cap's 429 is the open limit's; a room counts until 10 minutes after everyone left; no rooms without the secret key) and §1's step-34 secret (`wrangler secret put LABLO_RELAY_ADDRESS_KEY`). Still waiting: whether 50 live rooms per address is the right number (a question in §5), 78y1/78x4/78x3/78x2 calls, 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), now including the relay's address key.
- **No secret to rotate** is pending from this run.
