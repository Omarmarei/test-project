# Lablo IPTV: relay leg 304 opening prompt (written by leg 303, 2026-12-04)

You are leg 304 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-302** did every step up to 79b3b's code. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 303 (this one): 79b3b done, and with it 79b.**
  - Mutation `artifacts/mutate79b3b.py` 38/38 (fetch 4, mark 9, root 7, link 2, settings 5, e2e 11), a passing control per group, each kill read at its test.
  - Docs: ADR-017 and architecture.md "Built in step 79b3b" (`3c71543`).
  - Gates: full `pnpm test` 498 files (14,477 passed), typecheck, lint, rights-names 6/6; the secrets scan of `1e2f560..3c71543` was clean.
  - **PR #331 merged as `4256ce4`** (merge commit, branch kept). CI 10/10 on the first run (about 20 minutes). The repo was public only for CI and is PRIVATE again.
  - RELAY: 79b3b, 79b3, 79b2 and 79b ticked; log row 303 (`184af05`).
- **Next: 79c, "The helper's page"** (RELAY.md line 3585). It has one line and no refinement yet, so this leg refines it first.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md:**
   - 79c-79f (lines 3585-3596).
   - 79a3's "The phone page" block (grep `79a3. The phone page`, near line 3475; about 10 lines) for what the phone keeps.
   - 79b's "Refined in leg 297" (lines 3530-3540) for the door and the knock.
2. **docs/PLAN-2.md §6.4** (lines 292-304).
3. **ADR-017 "The family helper"** (`docs/adr/ADR-017-realtime-relay.md` from line 247; read to "Built in step 79a3", about 25 lines). Skim the 79b sections only by grep.
4. **The phone's side:**
   - `apps/web/src/remote/helper-store.ts` (116 lines: the record `{id, sk, pk, tvKey, tv, door, added}` and `list()`, which was kept for 79c);
   - `e2e/helper-phone.ts` (the Node helper phone: room, phone seat, knock, hello with the proof; 79c's browser phone does the same);
   - `apps/web/src/remote/phone-relay.ts` (grep `export`: the surface only);
   - `RemotePage.tsx` is 1,730 lines: grep, never read it whole.
5. **docs/omar-checklist.md §2** (79b's and 79a's calls, which 79c's defaults must stay inside).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `184af05`, `3c71543`, `c236739`.
   - `origin/main` is `4256ce4`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 79c** under its RELAY line, as legs 297, 298, 300 and 301 did ("Refined in leg 304", with the files read). Decide and write down:
   - where the page lives (a route of the web app beside `/r`, or a view of the remote page);
   - what it lists (`list()`: each TV's name until 79c's rename, the day it was added) and what "connect" does (room, phone seat, knock, hello with the proof, as `e2e/helper-phone.ts`). Map each answer: 202, 404 "Lablo isn't open on that TV", 429, and a `refused` hello (the phone was removed);
   - forgetting a TV on the phone;
   - the rename (79a's record says "the phone names the TV by its platform until step 79c's rename");
   - en/ar words, e2e (a real TV page and a browser phone over the e2e relay), mutation;
   - the split into legs (~120-150k tokens of work each).
   Anything with real trade-offs that omar-checklist §2's 79b defaults don't cover is a call for Omar: add it to §2 with a default and build on the default (never stop for it).
3. **Build 79c's first part** if the refinement leaves room. Otherwise commit the refinement and hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `184af05` (the tick and row 303), `3c71543` (79b3b's docs), `c236739`, `3931101`, `91811b3`, `bbf4fa2`, `de1b7da`, `1e2f560`.
  - origin/main is `4256ce4`, the merge of the branch at `3c71543`. `origin/relay/iptv-20261101-214120` is at `3c71543`. No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: built in leg 302 from `91811b3`'s code;
  - `artifacts/`: `mutate79b3b.py`, `mutate79b3b-read.py`, `mutate79b3b-out/`, `mutate79b3b-units.log`, `mutate79b3b-e2e.log`, `typecheck-303.log`, `lint-303.log`, `test-303.log`, plus leg 302's logs and screenshots.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 303):** mutation 38/38; full `pnpm test`, typecheck, lint, rights-names; CI 10/10 on PR #331, including `engines (chrome68)` (the old-engine walk) and both e2e shards.
- **Not verified:** nothing of 79b3b. 79c isn't started.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (303):**
- **CSS mutants need no build in e2e:web.** Vite serves the TV's CSS live, and geometry checks kill them: `getBoundingClientRect` against the header's bottom, `elementFromPoint` for z-index, the side per locale.
- **A for-loop's en/ar tests share one `file:line`.** One command runs both. A locale-only kill reads `1 failed | 1 passed`: grep the output's `1) [tv] ›` line for the locale. Saved in memory mutation-script-windows.
- **The PR routine went through cleanly**, each step as its own Bash call: the flip public (the exact command alone), a 25 s wait, the push, `gh pr create`, 30 s, then confirm 10 checks; merge; flip private.

**Still true from earlier legs** (full lists: `git show c236739:HANDOVER.md`, `git show bbf4fa2:HANDOVER.md`, and the hashes they name):
- **The page language at launch:** at the start's first paint `<html lang>` is still index.html's `en`. Anything that reads the page language at launch waits for LiveApp's `onLanguage`, and needs an Arabic e2e.
- **Overlays:** the live screen's header row is full to its end. An overlay needs an opaque surface. Look at the e2e screenshots of a new overlay, not only at `misfits`.
- **main.js has 3.8 KB left on Tizen** (496.2 of 500). New TV code that isn't needed at the first screen goes in a lazy file.
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** use absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:**
  - Run local relay specs with `--workers=2`, by `file:line`. Inserted lines move every later test's line: grep the test's line again before each run.
  - Never edit TV sources while e2e runs (Vite reloads).
  - 127.0.0.1's 60 joins a minute: Node sockets use `socketAt` with their own address (memory iptv-relay-workerd-gotchas).
  - The TV is Vite dev on port 5393 (live sources).
  - `pnpm build:web` first after a web change.
- **Mutation:**
  - Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.
  - Run the full `pnpm test` before each commit.
- **CI:**
  - Caps: web 15 minutes, e2e throttled 15, e2e 1/2 and 2/2 25 each.
  - `gh run rerun <run> --failed` works only after the whole run ends.
  - A failure that repeats on a rerun is not a flake: reproduce it locally.
  - The XX:59 trap (text-fit, reminders-page).
  - Flip the repo private as soon as a fix is decided, and public again before the push.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; there is no `jq` (`gh --jq` works); never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, no addresses except TEST-NET and 2001:db8::, no personal data, no team, league or broadcaster names, and no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, and never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg (next: 305), only when the TV answers by itself; mute Lablo after launch. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **Nothing new this leg.** Still waiting:
- §2: the 79b calls, the 79a calls, and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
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
