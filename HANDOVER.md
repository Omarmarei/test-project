# Lablo IPTV: relay leg 363 opening prompt (written by leg 362, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-361:** every step up to 81g4's section and its unit mutation.
- **Leg 362 (this one): 81g4 and 81g done.**
  - `91a111d`: the e2e. `e2e/sync-tvs-api.spec.ts` gets a test `81g4` (two TVs). `e2e/backup-logins.spec.ts` gets an 81g1 case (Arabic). `household()` takes an optional `seed` for A's profile.
  - E2e mutation (`artifacts/mutate81g.py`'s `e-` group, gitignored): 5/5 killed, the control survived.
  - **PR #373 (81g1-81g4) merged as `dabab75`.** All 10 checks were green on the first run. The repo is private again.
  - `7873154`: 81g4 and 81g ticked, log row 362.
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done). Step 81's parent line stays unticked for it.
- **Next: Phase 18, step 82 (themes and layouts, #10).** Refine it first, then build 82a.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md, the 82 block: grep `### Phase 18`, about 25 lines. It has the "Refine first against" list and 82a-82f.
2. docs/PLAN-2.md §6.10, lines 396-406.
3. The refine list's files, only the named ranges:
   - `packages/ui/src/styles/tokens.css:10-36`
   - `packages/ui/src/design/tokens.ts:38-63`
   - `test/ui-tokens.test.ts:56-103`
   - `apps/tv/src/player/appearance.ts`
   - `Tile.css:52`, `player.css`
   - grep `apps/tv/src/live/` and `VirtualGrid` instead of reading them whole.
4. Memory: iptv-css-pipeline-gotchas (physical CSS only, no flex gap on Chromium 53-68, rtlcss), iptv-tv-bundle-polyfills (budgets), iptv-text-fit-check, iptv-old-engine-walk.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows the leg-362 handover commit, `7873154`, `dabab75`, `91a111d`.
   - `origin/main` is `dabab75`, and the relay branch is pushed.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 82** in RELAY.md against those files, the way leg 358 refined 81g:
   - Split 82a into session-sized parts (about 120-150k tokens of work each), each with a `Done when:` check that can be run.
   - Name the files and the tests each part touches.
   - Settle where the theme is kept: `player.options` per TV, as 82b says, or per viewer like 81f's `ViewerPrefs`. **Ask Omar only if it's a real trade-off.** Then the leg ends as needs-you with a numbered question.
   - **main.js is at 496.9 of 500 KB (3.1 KB left).** Check how the CSS reaches main (inlined or a file) before you plan the theme tokens. A plan that needs main.js over 500 is a question for Omar, phrased in plain words (memory iptv-size-talk-feedback: cite sizes only near a budget, as here).
   - Commit the refinement alone (docs).
3. **Build 82a's first part**, if the leg is still light after the refinement.
4. **Samsung smoke:** due at leg 365, only if the TV answers by itself (memory iptv-tv-autonomous-muted, iptv-samsung-tv). Leg 360's smoke was skipped.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is pushed and was fast-forwarded to `dabab75` (= origin/main) before the tick commit.
- Commits: (the leg-362 handover commit), `7873154`, `dabab75` (merge #373), `91a111d`, `392bea1`, … Nothing uncommitted.
- No PR is open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at `2dbdf21`'s code), `apps/web/.next` (built at `2dbdf21`, this leg), `artifacts/mutate81g.py`, `artifacts/mutate81g-out/`.

## Verified vs not
- **Verified locally:**
  - Full suite: 15,446 passed.
  - Typecheck, and lint on the two specs.
  - Rights-names after `git add`.
  - Both specs whole: 7 passed (sync-tvs-api 80h1-3 and 81g4; backup-logins 32d4b en and ar, and 81g1).
  - E2e mutation 5/5.
- **On CI:** PR #373, 10/10 green, merged.
- **Not yet:**
  - Anything on a real TV (option C: 79f, 80i and 81h wait).
  - Migrations and deploys: none (DoD 3-4 are N/A until step 34).

## Gotchas (this leg's are in memory too)
- **The merge must run alone in its Bash call:** `gh pr merge <n> -R Omarmarei/Lablo --merge`. Piped into `tail`, it fell outside the `Bash(gh pr merge:*)` allow rule, and the classifier denied it (memory relay-merge-classifier-block).
- **e2e:web serves the last `pnpm build:web`.** Rebuild after a change to apps/web, protocol or crypto (memory iptv-web-backend-gotchas, leg 362).
- **Two-TV e2e with viewers** (memory iptv-ui-test-gotchas, leg 362):
  - A key that restarts the app needs the window-mark wait (`startsAgain`).
  - OK on a rail chip moves the focus to the list (`openChip(tv, from, to)`).
  - What every TV hides locally shows only in a TV's stored base: kv `sync.<section>` (`scopedItems`).
- **sync-tvs-api.spec.ts now has 4 tests**, about 5 minutes with `--workers=2`. Its known CI flake is 80h1's "B hasn't pulled since" (the expect after line 706 now); `gh run rerun <run> --failed` once the run has ended.
- **Sizes:**
  - main.js: 496.9 of 500.
  - Workers: query 146.0 of 150 (the tightest), sync 153.0 of its own 160, backup 134.1, ingest 129.7.
  - settings.js: 191.3 of 200.
- **Still true:**
  - Worker code: no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Never `cd` in Bash (this leg did once; the session's folder moved to the worktree, which did no harm).
  - Edit/Write only. Commit messages via `git commit -F` with a job-tmp file.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Use a scoped `git add`, then check `git diff --cached --name-only`.
  - Run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`. Copy `C:/Users/Omarm/.claude/jobs/9d2b14c7/tmp/scan.sh` and `poll.sh` into your job's tmp. The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit before the tick commit.
- **Publish-safe repo:**
  - No secrets or personal data.
  - Addresses: only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237).
  - No rights-holder names.
  - Never call Paymentwall's or Cloudflare's API. Never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

Still waiting:
- §2's calls.
- §3's privacy line and counsel.
- §5's 50 live rooms per address.
- §1's no-ID question.
- §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **The relay watcher took a stale report at leg 360.** relay.py compares only `seq`, not the report's `session`. The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
