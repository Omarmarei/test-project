# Lablo IPTV: relay leg 317 opening prompt (written by leg 316, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-315** did every step up to 79e1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 316 (this one): 79e2 done, PR #338 merged as `ad68d71`** (CI 10/10 on the first run).
  - **`e2e/helper-no-plaintext.spec.ts`** (new, `tv-helpers` project; en by the QR, ar by the typed code). A helper is kept from `/r` with a name, then the app starts again. Then three `/h` connects, because a room lives 30 s in e2e:
    1. the lineup's list and rename, with "Larger text";
    2. an Xtream add (a second mock, fixture account `special+user@lablo.test`) and an M3U add (a third mock's `get.php`, account `forever`), each ending `pin`;
    3. the TV removes the phone while it is connected, and the phone shows `helperEnded`, `over`.
  - **What it searches:** 78i's places, plus `/h`'s and the TV's requests to the relay.
  - **`e2e/relay-wire.ts`** (new): 78i's recorder (`record`, `binary`, `relayRecord`, `storedDoc`), shared by both "no plaintext" specs. Each `Frame` now carries its socket's `url`.
  - **Mutation** (`artifacts/mutate79e2.py`): 5/5 with a control, each kill read at its assertion.
  - **Docs:** ADR-017 and architecture.md "Built in step 79e2"; runbooks web.md (new section "A helper's 'no plaintext' run") and relay.md.
- **Next: 79e3**, the approval's guards mutated at the e2e level. It is the last part of 79e; tick 79e when it is done.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md line 3765:** 79e3's spec. It says to write a list first, in `artifacts/mutate79e3.py`, with these mutants:
   - the TV keeping a phone without "Allow";
   - "Refuse" keeping it;
   - the listener taking a knock from a key it doesn't hold;
   - a removed phone still taken;
   - a helper's `key`/`text`/`search`/`play` let through;
   - a parental change without the PIN.

   Each mutant runs against 79e2's spec and the step-79 e2e. Read each kill at its assertion. Survivors get tests.
2. **`artifacts/mutate79e2.py`** (about 130 lines): the e2e harness to copy. It patches, runs `cmd /c` with `--grep=en-US` (unquoted), restores, and prints each kill's `Error:` lines. A control must survive first.
3. **The guards' code.** Grep each mutant's line; don't read whole files:
   - `apps/tv/src/remote/companion.ts`: `trust`, "Allow"/"Refuse", `withPin`;
   - `packages/data/src/helper-listener.ts`: the knock's key check, and a removed helper refused (`declined`);
   - `apps/tv/src/remote/helper-requests.ts`: the helper's refusals of `key`/`text`/`search`/`play`;
   - the parental PIN on a helper's change: `helper-prefs.ts` or `helper-requests.ts`.
4. **The earlier unit mutants of the same guards** (to reuse patterns, not rerun): `artifacts/mutate79a1.py` (the trust record, 109 mutants), `mutate79a2.py` (companion: `co/...`, 69), `mutate79b2b.py` (the listener), `mutate79b3a.py`.
5. **Which e2e kills which guard** (titles in `e2e/phone-remote-api.spec.ts`, all "(step 79"):
   - 79a2 at line 1288: trust, Allow, Refuse, the ninth;
   - 79a3 at 1479: the page's helper;
   - 79b3b at 1662: removal ends a line, and the removed phone's knock refused (around 1817-1834);
   - 79c2 at 1940: `removed`;
   - 79d1 at 2180: Gran's `key`/`search`/`play` refused (around 2330-2356);
   - 79d2 at 2402;
   - 79d3 at 2545.

   Run e2e by `file:line`; "No tests found" means a stale line.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, `4404896`, `177c50e`, all pushed.
   - `origin/main` is `ad68d71`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Docker:** start Docker Desktop if it's down, then `pnpm web:db`. e2e:web needs `lablo-web-postgres-1`.
3. **Write `artifacts/mutate79e3.py`'s list first** (docstring), then confirm each pattern occurs once (`patterns` mode).
   - TV-side mutants need no build: Vite serves the TV app.
   - A phone-side mutant (apps/web, packages used by web) needs `pnpm -s build:web` in its command, and one clean `pnpm build:web` after the last of them.
4. **Run the mutants:**
   - Run the TV mutants in the foreground, in pages of up to 8 (each about 20-60 s).
   - Run the web mutants in the background (each about 30 s with Next's cache).
   - Read each kill at its assertion. A type-check failure in `next build` is a fake kill.
5. **Survivors get tests:** e2e where the guard is reachable, else a unit. Rerun that mutant.
6. **The routine:**
   - docs: ADR-017 and architecture.md "Built in step 79e" (79e as a whole);
   - tick 79e3 and 79e;
   - the gates: full `pnpm test`, typecheck, lint, rights-names;
   - the full `e2e:web --workers=2` (about 7 min);
   - the PR routine.
7. **After 79e:** 79f is `[needs TV]` (a helper on mobile data editing the LG). Phase 17 (step 80, sync) follows.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `4404896` (the tick), `177c50e` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `ad68d71` (PR #338). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker Desktop was running with `lablo-web-postgres-1` up. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: a clean build at `177c50e` (no web source changed since);
  - `dist/`: built at `9bcd7a3`'s sources;
  - `artifacts/`:
    - `mutate79e2.py` and `mutate79e2-out/`;
    - `mutate79e2-web.log`;
    - `e2e-web-316-full.log`, `e2e-79e2-*.log`, `e2e-78i-316.log`, `e2e-78b2-rerun-316.log`;
    - `test-316.log`, `typecheck-316.log`, `lint-316.log`, `build-web-316.log`.
- **Nothing is running.**

## Verified vs not
- **Verified at `177c50e`:**
  - CI 10/10 on PR #338;
  - locally, the full `pnpm test` (505 files, 14,726 passed), typecheck, lint, rights-names;
  - `e2e:web --workers=2`: 145 passed and 1 failed, step 78b2's latency test (`ack < sent`, a known flake), which passed on its rerun by `file:line`;
  - 78i's spec, after the extraction into `relay-wire.ts`.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (316):**
- **Playwright drops the `framesent` of a frame a page sends while it navigates away.** The phone's `/r` bye, as `helper-tvs` takes it to `/h`, was on the TV's record alone.
  - A "what one side got, the other sent" check must allow that one frame: the TV's last in the QR's room.
  - The `Frame` URL lets you group frames by room when diagnosing.
  - Memory: `iptv-ui-test-gotchas`, leg 316.
- **A room lives 30 s in e2e** (`LABLO_RELAY_TTL_MS`). A long helper session needs several `/h` connects.
- **The TV's rail draws only the chips that fit.** With Larger text and a second panel, a third source's group isn't in `chips(page)`. Check an add with `storedProfile` instead.
- **Removing a connected helper:** the TV sends `bye`, and the phone shows `helperEnded`, `over` (not `removed`, which only a later connect gets, and only while another helper keeps the door open).
- **Test credentials live in the mock fixture only** (CLAUDE.md). Read them with `loadServerFixture().accounts`; never type new ones into a spec.
- **Front addresses:** `10.240.x` is now used (`helper-no-plaintext`); the next spec with a front takes `10.239.x`.
- **The secrets scan flags the leg-315 row's LAN addresses** (10.50.x, 192.168.x). They are already on public main since legs 158 and 168: no new exposure.

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **Relay joins:**
  - a new helper e2e needs "(step 79" in its title;
  - a new spec file must join `tv-helpers`' `testMatch` and `changes.mjs`'s web list and `NOT_TV`.
- **A helper's add ends `pin`, not `ok`,** on a TV with the mock panel's locked 18+ group and no PIN.
- **"Allow" asks a set PIN first:** keep the helpers first, then `restartWith(page, { parental: pinFields(PIN) }, ...)`.
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Mutation:**
  - write the list first;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a reaped run leaves its mutant in place: `git restore` it.
- **Editing:**
  - use Edit and Write only;
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - poll with `--json bucket --jq` in bounded loops (a script like the job tmp's `poll.sh`);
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
