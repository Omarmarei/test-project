# Lablo IPTV: relay leg 343 opening prompt (written by leg 342, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-341** did every step up to 80h2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 342 (this one):**
  - **80h3 is done.** PR #360 merged as `0447a1a` (merge commit, branch kept). The last run: 10 passed, `web` among them. **80h3 is ticked** (`7e4d136`, log row 342).
    - **The test:** a third test in `e2e/sync-tvs-api.spec.ts` (A ar-SA, B en-US, C ar-SA; three contexts, three fronts; ~3.3 min).
      - A sets a PIN from the rail and stars row 1. B's On run brings both, then B stars row 2.
      - C onboards with its own PIN and stars row 3, then joins. Its first sync leaves one "Favourites" with all three stars, and A's PIN on C: the pad refuses C's own PIN and opens with A's.
      - A removes C. C's Off/On gets a 401 pull and the line `gone`. C's profile is kept, and A's next star reaches B but never C.
    - **3 mutants were killed where named; 1 was equivalent** (RELAY 80h3's "Mutants").
    - **A CI gap was closed in the same PR.** `changes.mjs`' `WEB` named only 6 of the 19 `-api` specs, so a PR changing another one alone ran it in no CI job. `WEB` now covers every e2e:web spec and its helpers, and `test/ci-changes.test.ts` walks their imports. The `web` job's cap went from 15 to 25 min, because all of e2e:web took 13 min before this test.
  - **A bug found, now step 80h4 (next).** Two TVs that each make their default "Favourites" (`name: null`, made by a TV's first star) before seeing the other's keep two lists on every TV. The merge joins lists of one name only at a first sync.
    - Named lists made apart staying two is step 80c's deliberate choice, pinned by `packages/core/src/sync-merge.test.ts` line 257. 80h4 doesn't reopen it.
    - 80h3's test works around the bug: B pulls before it stars.
- **80h stays unticked until 80h4 is done.** ADR-018's "Settled in step 80h" note comes with 80h4.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4012-4016:** 80h4's bullet, its fix, its "Done when". Also line 4011, 80h3's done note.
2. **`packages/core/src/sync-merge.ts` (511 lines):**
   - lines 180-236: `mergeSection`; the join runs only when `base === null` (line ~195);
   - lines 330-420: `nameKey` (`null` → `'default'`), `joinGroups`, `renamedOrder`.
3. **`packages/core/src/sync-merge.test.ts`:**
   - lines 159-262: a first sync, and lists of one name. Line 257 is the "stay two" test, which stays.
   - line 387: the fake household's first-sync hook. Line 603: TVs joining one by one.
4. **ADR-018** (`docs/adr/ADR-018-sync-across-tvs.md`): lines 104-120 (§G's merge and first-sync rules) and lines 200-253 (where "Settled in step 80h" goes, after 80f3's note at ~218).
5. **For the e2e:** `e2e/sync-tvs-api.spec.ts`, test 3 from line 735. Its step 2 at line 763, and the workaround comment at line 776.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `7e4d136`, `0447a1a`.
   - `origin/main` is `0447a1a`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - **Samsung smoke:** due at leg 345, and only if the TV answers by itself.
2. **80h4, test first:**
   - Write the core test of the two-TV default-list case: B's base holds no default list; B made one (gid unknown to the household); the household has A's default list.
   - Check it fails on today's code for the right reason: two `l:` items with `ln: null`.
   - Then the fix RELAY recommends: join that one list at any sync, as `joinGroups` does at a first sync, keeping its `joined` map for the sync state. Check the data layer's use of `joined` (`packages/data/src/sync-*.ts`: grep `joined`).
   - Keep line 257's named-list test.
3. **Then the rest of 80h4:**
   - Take out the e2e workaround: B stars before its On run, and the test expects one list.
   - Run `pnpm e2e:web --project=tv "e2e/sync-tvs-api.spec.ts:735"`, then the whole spec.
   - Mutants over the fix (core tests, plus the e2e by `file:line`).
   - Amend ADR-018 §G, and add "Settled in step 80h" (80h1-80h4).
   - Lint, typecheck, rights-names, PR, merge on green. Tick 80h4, then 80h.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `7e4d136` (the tick, 80h4 added), `0447a1a` (PR #360's merge), `a1ba79f`, `0f735a2`, `852d24e`, `19b488b`.
- **origin/main** is `0447a1a`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `2ae8436`'s sources), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80h1-80h3, end to end and in CI (merged; PR #360's `web` job ran every e2e:web spec).
- **Not started:** 80h4.
- **Migrations and deploys:** none. Both sync migrations stay local, listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (342):**
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`, step 78y1; pad purpose `check`). Once a PIN has synced, every TV's walk there needs it: `liveToTvs(tv, n, pin)`. "I have a Lablo code" asks none.
- **The rail draws one chip per favourites list** (`railEntries`). Count chips once a TV has favourites. A fixed `GROUPS.length + 2` stopped on a group chip, and OK on it looked like "the pad never opened" (the focus back on `live/channels/0`).
- **The trace and `error-context.md` cover only the default context's page.** For B or C, log `contextC.on('requestfinished')` and the focus around the failing press.
- **The merge keeps the household's register at any first sync whatever its stamp** (`sync-merge.ts` `if (base === null) kept = r ?? l`). So `firstSyncDoc`'s `t: 0` alone is an equivalent mutant.
- **Make sure CI runs your e2e:web spec.** `web: skipping` on a spec-only PR meant it never ran; fixed now, and guarded by the import walk.
- **Importing `playwright.web.config.ts` asks for a database.** The unit job has none, so read its text instead.
- **A removed seat:** its licence view keeps the household while its checks are held back (`start()` aborts `**/v1/licence/check`), so an open Your TVs keeps the sync row.
- **The new spec helpers:**
  - `start(…, pin)`, `showLinkCode`, `joins`;
  - `setPinFromRail`, `lockAgain(tv, lists)`, `goneNow`;
  - `storedPin`, `pinIs` (the app's `pinHash`).

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`, `git show 412abf1:HANDOVER.md`):
- A trial TV turns `exempt` as soon as it makes a Lablo code on e2e:web. License the household with `license()`; `household()` does it.
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- Each sync preflight answers 204: count POSTs only. Each TV's one source is `s1`.
- `syncNow`: Off, wait for `data-line` `off`, On, then one more pull and `synced`. `page.route` intercepts a dedicated worker's fetch.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Budgets (Tizen):** the sync worker is 141.5 of 150 KB, main.js 499.6 of 500 KB.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV-only PR shows 10 checks (~20 min). A PR touching `changes.mjs` or `ci.yml` runs every job (~35 min).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch until the merge, then `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is this spec's; the next free one is 10.237);
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 345, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision: 80h4's fix keeps step 80c's named-list rule, so nothing is reopened. Still waiting:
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
