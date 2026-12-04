# Lablo IPTV: relay leg 313 opening prompt (written by leg 312, 2026-12-04)

You are the next leg of relay run `iptv-20261101-214120`, or leg 312's own tab continued after Omar's answer. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-311** did every step up to 79d1 (PR #334, `2cda718`) and 79d2's units, view and e2e (`938506c`, `1ec8859`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 312 (this one), `c02fa19`:** 79d2 finished, apart from the merge.
  - **The join count found e2e:web over budget.** The full `e2e:web --workers=2` failed 2 of 142. 127.0.0.1's joins reached 74 in a sliding minute and 62 in a fixed one. The relay's limiter counts **fixed epoch minutes**. The cause: the step-79 helper tests' en and ar ran side by side on both workers.
  - **Fix:** `playwright.web.config.ts` has a new `tv-helpers` project. It is listed first, with `grep: /\(step 79/` and `fullyParallel: false`, and `tv` has `grepInvert` for the same tests. The helper tests now run one at a time beside the licence specs. Result: 142 passed in 7.1 min, with 43 joins in the busiest fixed minute.
  - **Mutation** 80/80 (`artifacts/mutate79d2.py`), after two new tests that closed the first run's survivors.
  - **Docs:** ADR-017 and architecture.md "Built in step 79d2". Sizes (Tizen): main.js 496.9 of 500 KB, remote.js 29.4, the relay worker 126.2 of 150. No new polyfill.
  - **Gates:** full `pnpm test` 503 files (14,685 passed), typecheck, lint, rights-names.
  - **PR #335** (head `c02fa19`): **all 10 checks green.** The repo was made public for CI and is **PRIVATE** again.
  - **Not merged.** Omar asked the leg to pause and wait for his answer. The auto-mode classifier then refused `gh pr merge`. The leg ended as needs-you.
- **Next:** merge PR #335, tick 79d2, then 79d3.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md 79d2's "Leg 312" note** (grep `Leg 312** (2026-12-04)`, about 6 lines) and log row 312 (the file's last line).
2. **For 79d3:** RELAY.md's 79d3 line (grep `79d3. Adding a source`) and 79d's "Refined in leg 308" (grep it; the `add`/`added` bodies, the phone's form, the long wait). The e2e plan is in 79d's e2e line (grep `79d3 an M3U link`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `c02fa19` and `a275372`.
   - The handover commit is **local only**. `origin/relay/...` is at `c02fa19`.
   - `gh pr view 335 -R Omarmarei/Lablo --json state` says OPEN.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Merge PR #335**, once Omar's answer allows it (his standing rule: IPTV PRs merge on green CI). Use `gh pr merge 335 -R Omarmarei/Lablo --merge` (merge commit, branch kept). Its checks ran on `c02fa19`, so no rerun is needed **as long as nothing is pushed first**. If the merge needs CI again, flip the repo public first (PR routine below).
3. **Then tick 79d2:** add "merged as PR #335 (`<merge sha>`)" under it, put the merge in log row 312, commit, and push the branch. A push after the merge starts no CI, since the PR is closed.
4. **79d3** (about two legs): units first, then the e2e, mutation, docs and the PR. **Its e2e test titles need "(step 79"**, or the tests land in `tv` beside the others and break the join budget.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's (local, unpushed), `c02fa19` (PR #335's head, pushed), `a275372`, `1ec8859`, `f962f18`, `6773369`, `f9d38b0`, `938506c`, `dcaddbc`, …
  - The branch lacks main's `2cda718`. That is harmless; **don't rebase.**
- **origin/main** is `2cda718`. PR #335 is OPEN and green. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma`;
  - `apps/web/.next` (clean web sources) and `dist/` (`pnpm build:tv` at `c02fa19`'s sources);
  - `artifacts/`: `e2e-web-312a..c.log`, `relay-e2e-wrangler*.log`, `joins.py`, `joins-window.py`, `mutate79d2*`, `test-312a.log`.
- **Nothing is running.**

## Verified vs not
- **Verified:**
  - the full `e2e:web` locally (142/142) and on CI;
  - the join count (43 of 60);
  - mutation 80/80;
  - the full `pnpm test`, typecheck, lint, rights-names, `pnpm build:tv` sizes;
  - all 10 CI checks on `c02fa19`.
- **Not yet:** the merge.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (312):**
- **The relay's join limiter counts fixed epoch minutes** (`floor(ms / 60000)`). Count those as well as `joins.py`'s sliding 60 s. `artifacts/relay-e2e-wrangler.log` is appended across runs, so move it aside before a counting run. Memory `iptv-relay-workerd-gotchas`, leg 312.
- **A new helper e2e needs "(step 79" in its title** to land in `tv-helpers`.
- **A reaped e2e mutation run leaves its mutant in place.** The script's `finally` never runs. `git restore` the file, check free memory, then finish the rest in the foreground by name (memory `bg-watcher-memory-reap`).
- **After Omar says "pause", the classifier may refuse a merge** even on green CI. Don't work around it: flip private, leave the PR open, and ask.
- **Never push the handover commit before PR #335 merges.** A push to the PR's head reruns CI, and a private repo's jobs are refused for billing.

**Still true from earlier legs** (full lists: `git show a275372:HANDOVER.md`, `git show f962f18:HANDOVER.md`):
- **A new remote.js option must also be forwarded by `createRemoteFileHost`** (`apps/tv/src/lazy/remote-file.ts`).
- **`phoneFits` wants 48 px buttons**, so use `aria-pressed` buttons, not radios.
- **The TV's `<html lang>` keeps the region** (`ar-US`): match `^ar-`.
- **main.js (Tizen) is 496.9 of 500 KB.** Keep main wiring to a line.
- **On a TV with a parental PIN, "Allow" asks the PIN first.**
- **Editing:** use Edit and Write only. Commit messages go through `git commit -F - <<'EOF'`. Use absolute paths.
- **e2e:web:**
  - never edit sources while e2e runs;
  - run relay specs with `--workers=2`, by `file:line` (grep the line first), after `pnpm build:web`.
- **Mutation:** write the list first; check each kill's assertion; run `pnpm build:web` after web mutants.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `rerun --failed` works only after the whole run ends.
- **Shell:** foreground `sleep` is refused (`timeout N tail -f /dev/null`); Python needs `-X utf8`; there is no `jq`; never run a bare `git stash`.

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
- **TVs:** the Samsung smoke runs every 5th leg (next: 315), only when the TV answers by itself. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** Omar's answer to the pause ("continue?"), which also unlocks PR #335's merge. Still waiting: §2's "79d" calls and the earlier ones, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
