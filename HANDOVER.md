# Lablo IPTV: relay leg 315 opening prompt (written by leg 314, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-313** did every step up to 79d2, plus 79d3's units and view. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 314 (this one): 79d3 done and merged.** PR #336 merged as `63015a9`; all 10 checks were green on the first run. The repo was public for CI and is private again.
  - `3240c71`:
    - the e2e "the helper's add (step 79d3)", en and ar;
    - mutation's new test cases, 94/95, the one left equivalent;
    - ADR-017 and architecture.md "Built in step 79d3";
    - omar-checklist §2's two 79d3 defaults;
    - RELAY 79e's new first part: the join budget.
  - `2de0b55`: 79d3 ticked, log row 314.
- **Next: step 79e**, which starts with the join budget below. It is not refined yet, so refine it first.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3753-3760:** step 79e and its new "First, the helper tests' join budget" part.
2. **RELAY.md line 3377** (step 79's header, "PLAN-2 §6.4") **and line 3477** (79a3's "e2e over two contexts (TV and phone), en/ar, at 412 and 320 px; mutation"). Grep PLAN-2 §6.4 for what 79e's "two contexts, no plaintext, mutation of the approval" means. Some of it may already be done by 79a-79d's e2e, and `e2e/relay-no-plaintext.spec.ts` exists (step 78i). Check before building.
3. **`playwright.web.config.ts:24-50`:** `HELPER_TESTS`, the `tv-helpers` project (first, `fullyParallel: false`) and `tv`'s `grepInvert`.
4. **Memory `iptv-relay-workerd-gotchas`**, its last line (leg 314): the measured numbers, and why browser joins can't carry `cf-connecting-ip`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows `2de0b55`, `3240c71`, `4889bbb`, all pushed.
   - `origin/main` is `63015a9`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The Samsung smoke is due this leg (315)**, only if the TV answers by itself (memory `iptv-samsung-tv`, `iptv-tv-autonomous-muted`). Never ask Omar to act at the TV.
3. **Refine 79e** against PLAN-2 §6.4 and the existing helper e2e. Write the refinement into RELAY under 79e, split it if it is more than one leg, then build its first part.
4. **The join budget:**
   - **(a) Pace the step-79 tests:** for example, at most 3 starts per fixed epoch minute, in a `beforeEach` in `phone-remote-api.spec.ts` for titles with "(step 79". `tv-helpers` runs them one at a time in one worker.
   - **(b) Hold the other relay specs until `tv-helpers` ends:** Playwright project `dependencies`, or a project of their own. Without (b), pacing alone makes `tv-helpers` overlap the `tv` project's relay specs, whose busiest minute was 37.
   - **Then count again:**
     - put the temporary `console.log('LABLO-KEYED ' + Date.now() + ' ' + key + ' ' + new URL(request.url).pathname)` in `apps/relay/src/http.ts`'s `address()`;
     - move `artifacts/relay-e2e-wrangler.log` aside;
     - run the full `pnpm e2e:web --workers=2` in the background (about 7 min);
     - run `python -I -X utf8 artifacts/joins-fixed.py artifacts/relay-e2e-wrangler.log` (fixed minutes) and `joins.py` (sliding);
     - remove the log line.
   - **Watch the run's length:** CI's `web` job has a 15-minute cap, including its install.
5. Then the routine: units or e2e first, mutation with the list written first, docs (ADR-017, architecture.md), the gates, and the PR routine.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: `2de0b55` on top of `3240c71`, all pushed. The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `63015a9` (PR #336). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker Desktop is running, with the `lablo-web-postgres-1` container up. This leg started both; `pnpm web:db` starts the container.
  - The dev database `lablo` is unchanged. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `3240c71`'s sources, clean;
  - `dist/`: built at `9bcd7a3`'s sources (TV sources unchanged since);
  - `artifacts/`:
    - `mutate79d3.py` and `mutate79d3-out/`;
    - `joins-fixed.py`, `joins.py`, `joins-window.py`;
    - the logs `relay-e2e-wrangler-314a.log` (the counted run), `e2e-web-314-full.log`, `test-314.log`, `lint-314.log`, `typecheck-314.log`.
- **Nothing is running.**

## Verified vs not
- **Verified at `3240c71`:**
  - the full `pnpm test` (504 files, 14,724 tests), typecheck, lint, rights-names;
  - the full `e2e:web --workers=2` (144 passed);
  - CI 10/10 on PR #336.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (314):**
- **A helper's add ends `pin`, not `ok`, on a TV with the mock panel's locked 18+ group and no PIN.** `askPin` means no PIN and something locked anywhere, not only in the new source.
- **To see the TV mid-add,** a second mock with `scenario: parseScenario({rules: [PLAYLIST_ONLY_RULE, {match: {path: '/get.php'}, faults: [{type: 'slow-headers', delay_ms: 4000}]}]})`. The rule keeps a `get.php` link an M3U; without it, step 37a reads the link through the panel's API as Xtream.
- **`toMatchObject({ problems: {} })` matches any object.** Use `toEqual` for an empty object; three state mutants survived that way.
- **A mutant like `if (false) x.view.add...` fails `next build`'s type check**, because the narrowing is lost. That is a fake kill: read the log. `&& false` fails the same way (it narrows to `never`). Keep the narrowing and drop only the call.
- **The web e2e needs Docker's Postgres:** global-setup says "no database answers at DATABASE_URL". Start Docker Desktop, then `pnpm web:db`.
- **The join budget:** see memory `iptv-relay-workerd-gotchas`, leg 314.

**Still true from earlier legs** (full lists: `git show 4889bbb:HANDOVER.md`, `git show 6daed6d:HANDOVER.md`):
- **Relay joins:**
  - the join limiter counts fixed epoch minutes;
  - a new helper e2e needs "(step 79" in its title;
  - run a test by `file:line`; the line moves when a doc comment above it grows, and "No tests found" means a stale line.
- **remote.js and main.js:** remote.js reads any `SettingsOptions` field through main's `settings` getter with zero main.js bytes. A new remote.js option must also be forwarded by `createRemoteFileHost`.
- **Mutation:**
  - write the list first;
  - check each kill's assertion;
  - run `pnpm build:web` after web mutants, because the last mutant's `.next` stays behind;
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
  - `rerun --failed` works only after the whole run ends.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks;
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added two 79d3 defaults to §2's "79d" calls: the phone waits **5 minutes** for an add, and the helper's form has **one guide link**. Still waiting: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
