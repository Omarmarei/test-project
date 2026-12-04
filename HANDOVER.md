# Lablo IPTV: relay leg 307 opening prompt (written by leg 306, 2026-12-04)

You are leg 307 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-305** did every step up to 79c1 (merged as `f0a38f7`, PR #332). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 306 (this one): 79c2 partial.** The page and its e2e are built, committed and green. **Not pushed, no PR.**
  - `fac3af5`: the page.
    - `apps/web/src/app/h/page.tsx` renders `RemotePage` with `entry="helper"`.
    - `apps/web/src/remote/HelperTvs.tsx`: `helperView(view, t, heading, page)` draws the list, its forms, a connect's way, the connected card and the ends.
    - RemotePage: the `entry` prop, `HelperActs`, and the done note's link `helper-tvs`.
    - state.ts: `helperEnded.forget?: 'busy' | 'failed'`, so "Forget this TV" works from a removed TV's end.
    - 36 new words (`helper.*` and `remote.helperTvs`), en and ar.
  - `a8cbb39`: the e2e `e2e/phone-remote-api.spec.ts:1925`, en and ar, 2/2 in 38 s. The full `e2e:web` passed 138/138.
  - `4a7ec23`: RELAY 79c2 "Partial in leg 306", with log row 306.
  - This handover's commit: HANDOVER.md, and omar-checklist §2's 79c line brought up to date.
- **Left of 79c2:** mutation, docs, the PR. Then tick 79c2 **and 79c**.
- **The Samsung smoke** is due at leg 310.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, 79c2's "Partial in leg 306":** `grep -n "Partial in leg 306" RELAY.md`, then read about 20 lines from there. It holds what's built and the mutation list's scope, in order.
2. **For the mutation list:**
   - `apps/web/src/remote/HelperTvs.tsx` (370 lines; read it whole: it's the main target);
   - `git -C "<wt>" show fac3af5 -- apps/web/src/remote/RemotePage.tsx apps/web/src/remote/state.ts` (the diff only, never RemotePage whole: 1,770 lines).
3. **The model to copy:** `artifacts/mutate79c1.py` and `artifacts/mutate79c1-read.py` (gitignored, in the worktree). Skim their structure: the list, the controls, how e2e mutants run by `file:line`.
4. **For the docs:** ADR-017's "Built in step 79c1" block and architecture.md's "Built in step 79c1". Grep each, and add "Built in step 79c2" after it.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, `4a7ec23`, `a8cbb39`, `fac3af5`, `c6ffa1c`.
   - `origin/main` is `f0a38f7`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Mutation** (`artifacts/mutate79c2.py`): write the list first, with a passing control per group.
   - **Units:** state's two new `tvsSaving`/`tvsFailed` branches and the `helperConnect` busy guard, by `apps/web/test/remote-state.test.ts`.
   - **The page, by e2e `e2e/phone-remote-api.spec.ts:1925`** (en and ar share that line):
     - `HelperTvs.tsx`: each view's case, the `row === null` guards, `tvName`'s fallback, `dayOf`, `other`/disabled, the opener's focus, the title's focus, each end's title and button, the rendering of `forget`;
     - RemotePage: the entry's branch, pageshow's `rejoin`, no hashchange on `/h`, the title key, the link's href;
     - phone.css's `.phone__card >` scope.
   - **How to run e2e mutants:** `pnpm build:web` before each one, one at a time. Never run them while a build or full test runs.
   - **Expected survivor:** "Forget this TV"'s click isn't driven by the e2e. Note it rather than add a fifth connect, which would break the join budget.
3. **Docs:** ADR-017 and architecture.md "Built in step 79c2". Cover the route, the views, the state change, and the e2e's two changes from the refinement:
   - Gran is kept first, because removing the last helper closes the door;
   - `closed` comes from the TV's page closed.
4. **Gates, then the PR routine:**
   - Gates: full `pnpm test`, typecheck, lint, rights-names after `git add`.
   - The PR routine: the secrets scan on `f0a38f7..HEAD`; flip public (the exact command alone in its Bash call), wait 25 s, push, `gh pr create`, wait 30 s, confirm 10 checks; merge (merge commit, branch kept); flip private.
   - Then tick 79c2 and 79c, and add log row 307.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, `4a7ec23`, `a8cbb39`, `fac3af5`, `c6ffa1c`, then 79c1's;
  - **local only:** `origin/relay/...` is still `61169b4`. Nothing is pushed: a push needs the public flip for CI.
- **origin/main** is `f0a38f7`. No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next` (built this leg, with the page);
  - `dist/` (leg 302);
  - `artifacts/`: `typecheck-306.log`, `lint-306.log`, `test-306.log`, `build-web-306.log`, `e2e-79c2-306.log`, `e2e-web-306.log`, 79c1's mutation scripts, and `screenshots/helper-page-{en,ar}-*-{412,320}.png`.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 306):**
  - full `pnpm test`: 499 files (14,589);
  - typecheck, lint, rights-names 6/6, `build:web` (`/h` is listed as a dynamic route);
  - e2e `:1925` 2/2, and the full `e2e:web` 138/138 in 7.1 min;
  - screenshots checked by eye: the Arabic list at 320, the English `removed` end at 412.
- **Not verified:** mutation, CI, and the docs.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (306)** (saved in memory iptv-web-backend-gotchas, "Leg 306"):
- **`removed` needs a second helper on the TV.** Removing the last helper closes the TV's door, so the next knock gets 404 (`closed`). The e2e keeps a Node "Gran" first (`nodePhone` + `trust`, then "New code" = `phone-remote/actions/1`).
- **`closed` for real:** `page.close()` on the TV, then poll a raw knock until it answers 404. The door comes from `keptTvs(phone)[0].door`.
- **The phone page's relay fetches:** `routeHelperPage(phone, address)` gives them their own address (`route.continue` with `cf-connecting-ip`). Held 429 or `abort` gives `limited` or `unreachable`, with no join.
- **Chromium logs "Failed to load resource" as a console error** for each 4xx and each abort. The test filters those out of `phoneErrors`.
- **CSS specificity:** `.phone p` beats a single-class rule on a `<p>`, so write `.phone .x`. A `.a + .b` sibling rule also hits `.phone__pair`'s buttons: scope it with `>`.
- **Naming:** RemotePage's old local `entry: Entry` is now `coding`, because the new prop is `entry`.

**From legs 304-305** (memory iptv-web-backend-gotchas):
- A fake that answers at once hides "while X is on its way" guards: hold its answer.
- Delete an equivalent mutant's code rather than test it.
- A new `RemoteView` kind breaks `VIEWS` and RemotePage's switch.
- `startHelpers` calls `list()` at its start. `connect` does nothing while a write goes.

**Still true from earlier legs** (full lists: `git show c6ffa1c:HANDOVER.md`, `git show 45e8ed8:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:**
  - never edit sources while e2e runs;
  - 127.0.0.1 gets 60 joins a minute: keep each locale's connects to four or fewer;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`.
- **Mutation:**
  - never start an e2e, a build or a full `pnpm test` while a mutation run edits sources;
  - an e2e mutant needs `build:web` first;
  - check each kill's assertion;
  - run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `gh run rerun <run> --failed` works only after the whole run ends;
  - the XX:59 trap (text-fit, reminders-page);
  - flip the repo private as soon as a fix is decided.
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - Python needs `newline=""` and `-X utf8`;
  - there is no `jq` (`gh --jq` works);
  - never run a bare `git stash`.
- **TV:** main.js has 3.8 KB left on Tizen. 79c2 touches no TV code.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg; the next is leg 310. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg; §2's 79c line now says how far 79c is built. Still waiting:
- §2: the 79c, 79b and 79a calls (built on their defaults), and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
- §3: the privacy line for 79b, and counsel;
- §5: 50 live rooms per address;
- §1: 78x1's no-ID question and the parallel track;
- §6: step 34's migrations.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
