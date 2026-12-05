# Lablo IPTV: relay leg 342 opening prompt (written by leg 341, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-340** did every step up to 80h1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 341 (this one):**
  - **80h2 is done.** PR #359 merged as `05c821d` (merge commit, branch kept). CI ran 7 passed and 3 skipped on the first run. **80h2 is ticked** (`2167911`, log row 341).
    - **The new test:** a second test in `e2e/sync-tvs-api.spec.ts` (A in ar-SA, B in en-US, ~1.9 min).
      - Both TVs go offline for sync only: each page aborts `**/v1/sync/**`.
      - The edits: B renames row 3. A stars row 1, then renames row 0 and row 3. B, after its failed run, makes a named list with row 2 and renames row 0.
      - Your TVs reads `data-line="failed"` on each TV.
      - Back online, A, then B, then A sync (Off then On). Both TVs end with the same favourites, lists and names, and each channel renamed on both keeps its later name.
      - Then `leaks` over every row and every request either front received.
    - **`e2e/no-plaintext.ts` now gunzips** the haystack, and each decoded base64 run that starts `1f 8b 08`. Unit test in `test/no-plaintext.test.ts`. CI's `web` job passed with every e2e:web spec on the stricter search.
    - **4 mutants, each failing where named:** a local-wins merge (row 3's name), a remote-wins merge (row 0's name), an unsealed section (A's first push body), and a `gunzipped` that never inflates (the new unit test). All four are reverted.
    - Repo-wide lint and typecheck pass, and so does rights-names.
  - **Checked for 80h3:** a removed seat's sync gets a 401, and the TV reads it as `gone` (RELAY.md line 4005).
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4005-4007:** 80h3's bullet, its "Done when", and the 401 note above it.
2. **`e2e/sync-tvs-api.spec.ts`:**
   - The helpers, lines 66-331 (index: `license` 82, `withFronts` 108, `syncs` 123, `refused` 126, `start` 129, `idle` 137, `profileDoc` 142, `favourites` 166, `edits` 178, `toLive` 188, `liveToTvs` 199, `play` 209, `star` 219, `syncNow` 233, `pushedAfter` 248, `rename` 254, `newList` 274, `household` 301).
   - Test 2 (80h2), lines 420 to the end. It is the closest pattern for 80h3.
   - Skip test 1.
3. **For 80h3's PINs:**
   - `e2e/parental-steps.ts` (`pad` line 59, `typePin` line 68);
   - the first PIN's flow in `e2e/parental-first-pin.spec.ts` (grep it for `typePin`);
   - memory `iptv-ui-test-gotchas`, leg 309 ("Allow" asks a set PIN first).
4. **For the removal:** `e2e/two-tvs.ts` line 140 (`removeRow`).
5. **When 80h is done:** ADR-018 (`docs/adr/ADR-018-sync-across-tvs.md`, 253 lines) gets a "Settled in step 80h" note after 80f3's (line 218). Read lines 200-253 only.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `2167911`, `05c821d`.
   - `origin/main` is `05c821d`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - **Samsung smoke:** the next one is due at leg 345, not this one.
2. **80h3:** a third TV joins, and a removed TV stops syncing. Add a third test to the same spec with `withFronts(3, ...)`, building on `household()` (A and B).
   - **First:** A sets a parental PIN, which syncs through the `parental` section's `pin` register.
   - **C, a TV of its own:** C onboards with a favourite and a PIN of its own (`start` with a third device; `star`).
   - **C joins** by A's "Add a TV": C shows a link code, and A sends it from Your TVs, as `household()` does for B.
   - **The union:** C's first sync has A's and B's favourites, and A and B get C's after a `syncNow` each.
   - **The household's PIN stands on C:** C's own PIN no longer opens it, and A's does. Find where the PIN pad shows (a locked group, or Settings › Parental).
   - **The removal:** A removes C from Your TVs (`removeRow`). C's next run gets a 401, `gone` on its line. Find which `SyncLine` C's row shows; `seats.ts` line 76 lists them.
   - **After the removal:** C keeps its profile, and A's and B's later edits never reach C.
   - **Check whether C's Licence page still offers Your TVs after the removal.** The licence check may drop C's household, and then the sync row is gone. If so, read C's state from `profileDoc` and the front's `refused` (a 401 on `/v1/sync/pull`).
   - **Then the usual close:** mutants (Edit, the test alone by `file:line`, each reverted), lint, typecheck, rights-names, PR, merge on green. Tick 80h3, then 80h, and add ADR-018's "Settled in step 80h" note (it can ride the tick commit as a docs change after the merge).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `2167911` (the 80h2 tick), `05c821d` (PR #359's merge), `82cccc3` (80h2's test), `412abf1`.
- **origin/main** is `05c821d`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:**
  - `dist/`, built at `2ae8436`'s sources;
  - `apps/web/.next` (apps/web is unchanged since that build);
  - `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80h1 and 80h2, end to end and in CI (merged).
- **Not started:** 80h3.
- **Migrations and deploys:** none. The two sync migrations stay local, listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (341):**
- **A last-writer-wins e2e needs both orders.** With one item edited on two TVs, if the later edit also syncs last, a merge where the local copy always wins still passes. In the other order, a remote-wins merge passes. 80h2 edits two channels, one in each order (memory `iptv-web-backend-gotchas`, leg 341).
- **A no-plaintext check needs a mutant that leaves the payload readable.**
  - Sync gzips a section before sealing it (`sync-run.ts:91`), so a section sent unsealed was base64url of gzip, and the old `leaks` passed it.
  - The helper now gunzips.
  - Before you trust a leak check, ask what the product does to the bytes between the plaintext and the seal.
- **Offline for sync only:** `page.route('**/v1/sync/**', abort)`.
  - The aborted requests never reach the front, nor `trackErrors`.
  - After a failed run, later edits time no push; the next run is the 5-minute pull. Sync with `syncNow` right after lifting the route.
- **Both tests ran together on 2 workers in 2.8 min:** the fronts' addresses carry the worker index, so they never collide.
- **A test alone runs by `file:line`** (`pnpm e2e:web --project=tv "e2e/sync-tvs-api.spec.ts:420"`); each 80h2 mutant run took ~2 min.
- **There's no `prettier` in this repo.** eslint does the formatting checks.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md` and `git show 412abf1:HANDOVER.md`):
- **A trial TV turns `exempt` as soon as it makes a Lablo code on e2e:web.** License the household with `license()` (a lifetime voucher). `household()` does it.
- **`pnpm e2e:web --project=tv e2e/<spec>`:** `--project tv <file>` treats the file as a project name.
- **Each sync preflight (`OPTIONS`) answers 204:** count POSTs only (`refused`).
- **Each TV's one source is `s1`,** so the favourite keys match across TVs. A TV with two sources would break that.
- **`syncNow`:** wait for `data-line` `off` between the two presses, then for one more pull and `synced`.
- **`page.route` intercepts a dedicated worker's fetch.**
- **Never edit TV sources while an e2e runs:** Vite reloads, and e2e:web's TV runs from source. `packages/*` count as TV sources.
- **The sync worker is 141.5 of 150 KB, and main.js is 499.6 of 500 KB (Tizen).** A test hook costs main.js bytes.
- **CI flakes:** `verify (unit)`'s extras (`test/tv-data-engine-extras.test.ts:195`) and e2e 1/2's `config-blocklist-play` Arabic card. Wait for the whole run to end, then `gh run rerun <run> --failed`.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread; own-property reads only.
- **Editing:** Edit and Write only, never a heredoc. Commit messages go through `git commit -F` with a job-tmp file. Use absolute paths. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:** a TV-only PR shows 10 checks (7 run and 3 skip, about 20 minutes).
  - Poll in bounded foreground loops. Write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 rounds a call, stop when nothing is pending.
  - There is no `jq` on this PC.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. The PR's head is the relay branch: commit nothing new until the merge, then `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`). Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push the branch while the repo is private (no PR, no CI).
  3. Flip the repo public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR; `skipping` counts).
  6. Merge on green: `gh pr merge <n> --merge`, keeping the branch.
  7. Confirm no CI run is in progress, then flip the repo private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is this spec's; the next free one is 10.237);
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 345, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
