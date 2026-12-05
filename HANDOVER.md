# Lablo IPTV: relay leg 316 opening prompt (written by leg 315, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-314** did every step up to 79d3. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 315 (this one):**
  - **79d ticked** (its three parts were merged).
  - **79e refined and split** into 79e1-79e3 (RELAY "Refined in leg 315"). The two contexts and the approval's unit mutation already exist. What's left: the helper's "no plaintext" run (79e2), and the approval's guards mutated at the e2e level (79e3).
  - **79e1 done: PR #337 merged as `0062b9a`.**
    - e2e:web's relay runs `apps/relay/wrangler.e2e.json`: JOIN_LIMIT 240, name `lablo-relay-e2e`. It is pinned equal to `wrangler.json` otherwise by `config.test.ts`.
    - The command is `e2e/remote-relay.ts`'s `REMOTE_RELAY_COMMAND`, pinned by `test/playwright-web-config.test.ts`.
    - Leg 314's pacing plan was dropped: it would add minutes near `web`'s 15-minute cap, and `dependencies` skip whole projects.
    - The count under the old limit: busiest fixed minute 59 of 60.
  - **The Samsung smoke was skipped:** the PC was on home Wi-Fi and the TV silent.
- **Next: 79e2**, the helper's "no plaintext" run.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3753-3765:** 79e, "Refined in leg 315", and 79e2's line (3764), which is the spec's plan.
2. **`e2e/relay-no-plaintext.spec.ts`** (332 lines, step 78i): the model. Read it whole: the `leaks` search over both pages' frames, wrangler's log and observability (`relayRecord`), every web row and request, and the controls.
3. **`e2e/phone-remote-api.spec.ts`** at these ranges:
   - **2545-2686**, 79d3's add: a phone kept through the QR, the app restarted, `/h`'s Connect, "Add a source", the second mock;
   - **2180-2270**, 79d1's lineup edits on `/h`;
   - **2402-2440**, 79d2's Settings tab;
   - **1904-1937**, `routeHelperPage`: the `/h` page's opens and knocks from an address of their own.
4. **`playwright.web.config.ts:24-50`:** the `tv-helpers` project matches `phone-remote-api.spec.ts` only.
   - **A new spec file must join `tv-helpers`' `testMatch`**, with "(step 79" in its title.
   - **It must also join `.github/scripts/changes.mjs`'s lists:** line 45 (the web job's) and line 64 (`NOT_TV`, today `(relay-)?no-plaintext`). The TV e2e's `playwright.config.ts` ignores `no-plaintext` by an unanchored match, so it is already left out there.
   - **The alternative:** put the test in `phone-remote-api.spec.ts` itself and save the list edits. Choose by size.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, `fcd1eca`, `7c3dcfb`, all pushed.
   - `origin/main` is `0062b9a`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Docker:** start Docker Desktop if it's down, then `pnpm web:db`. e2e:web needs `lablo-web-postgres-1`.
3. **Build 79e2** as RELAY line 3764 says.
   - **One session per language:**
     - a TV with a named Xtream source;
     - a phone pairs on `/r` and is kept as a helper, with a name and "Allow" on the TV;
     - on `/h` it connects, renames a channel and makes a list, switches Larger text, and adds an Xtream source and an M3U link;
     - the TV removes the phone.
   - **Needles:** the helper's name, both sources' servers, logins, passwords, links and names, the new channel name, the list's name.
   - **Controls:** the TV's profile keeps them in the clear, and the relay's log holds the session's joins.
   - **Expect a refused add:** the mock panel's locked 18+ group, with no PIN on the TV, makes an add end `pin`, not `ok`.
4. **Then the routine:**
   - mutation, with the list written first (a needle dropped, a search place skipped: each must fail the spec);
   - docs: ADR-017 and architecture.md "Built in step 79e2", and runbooks/web.md's "no plaintext" section if it lists the runs;
   - the gates: full `pnpm test`, typecheck, lint, rights-names;
   - the full `e2e:web --workers=2` (about 7 min);
   - the PR routine.
5. **79e3** comes after: the approval's guards mutated at the e2e level (RELAY line 3765).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `fcd1eca`, `7c3dcfb`, `8d4d4d2`, all pushed. The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `0062b9a` (PR #337). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker Desktop was running with `lablo-web-postgres-1` up. The dev database `lablo` is unchanged. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `3240c71`'s sources, still current, since 79e1 changed no web source;
  - `dist/`: built at `9bcd7a3`'s sources;
  - `artifacts/`:
    - `mutate79e1.py`;
    - `relay-e2e-wrangler.log` (leg 315's counted run) and `relay-e2e-wrangler-pre315.log`;
    - `e2e-web-315-full.log`, `test-315.log`, `typecheck-315.log`, `lint-315.log`;
    - `pw.bak` and `rr.bak` (mutation backups; deletable);
    - `joins-fixed.py`, `joins.py`, `joins-window.py`.
- **Nothing is running.**

## Verified vs not
- **Verified at `7c3dcfb`:**
  - CI 10/10 on PR #337;
  - locally: the full `pnpm test` at `8d4d4d2` (505 files, 14,726 passed), typecheck, lint, rights-names;
  - the full `e2e:web --workers=2` (144 passed, 6.8 min, under the old limit);
  - one remote e2e test through `REMOTE_RELAY_COMMAND`.
- **Not run:** the full `e2e:web` with the 240 limit on this PC. CI's `web` ran it green.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (315):**
- **Never import `playwright.web.config.ts` in a unit test:** its `apps/web/test/web-db` import throws "needs a database" in CI's unit job. Locally `apps/web/.env` hides it: move the env aside to reproduce. (Memory `iptv-relay-workerd-gotchas`, leg 315.)
- **Never edit `apps/relay/wrangler.e2e.json` while e2e:web runs:** wrangler dev watches its config.
- **A rate-limit binding can't be raised by `--var`;** the relay's vars only lower (`lowered()`).
- **Pushing to a merged PR's branch while the repo is private is fine:** CI runs on PRs only.

**Still true from earlier legs** (full lists: `git show 4889bbb:HANDOVER.md`, `git show 6daed6d:HANDOVER.md`, `git show 110cf21:HANDOVER.md`):
- **Relay joins:**
  - the join limiter counts fixed epoch minutes;
  - a new helper e2e needs "(step 79" in its title;
  - run a test by `file:line`; "No tests found" means a stale line.
- **A helper's add ends `pin`, not `ok`,** on a TV with the mock panel's locked 18+ group and no PIN.
- **To see the TV mid-add:** a second mock with `PLAYLIST_ONLY_RULE` and a `slow-headers` fault on `/get.php`.
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **A mutant that drops a narrowing fails `next build`'s type check:** a fake kill. Read the log.
- **remote.js and main.js:** remote.js reads any `SettingsOptions` field through main's `settings` getter. A new remote.js option must also be forwarded by `createRemoteFileHost`.
- **Mutation:**
  - write the list first;
  - check each kill's assertion;
  - run `pnpm build:web` after web mutants;
  - a reaped run leaves its mutant in place: `git restore` it.
- **Never push to an open PR's branch after its CI has run on a private repo.**
- **Editing:**
  - use Edit and Write only;
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - never edit sources while an e2e runs (Vite reloads);
  - Python needs `-X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `rerun --failed` works only after the whole run ends;
  - `gh run view --log-failed` is empty until the run ends: read a job's log with `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks;
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy (and never deploy `wrangler.e2e.json`).
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f is `[needs TV]`. The next Samsung smoke is due in leg 320, only if the TV answers by itself.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md); this leg added none. Still waiting: §2's calls (including the two 79d3 defaults), §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
