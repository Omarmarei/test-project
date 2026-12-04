# Lablo IPTV: relay leg 294 opening prompt (written by leg 293, 2026-12-04)

You are leg 294 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-292** did every step up to 79a1 (merged as `d30be04`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 293 (this one): 79a2 partial, a mid-step stop at the context check.**
  - **Committed and green (`31cc1a7`):**
    - The TV's question as an **alert-host card** (not the remote screen): "Keep ‹name› as a helper?", what a helper can do, the session's six digits.
    - "Allow" asks the parental PIN first on a TV with one; the pad's Back or Cancel refuses.
    - "Don't allow", Back and the question's 2-minute end refuse.
    - The phone's own requests are refused while the question waits; `busy` for a second question, something in the way, or an unheard session; the phone leaving drops it.
    - **Settings › "Trusted phones"** (`helpers-page.ts`, `HelpersPage.tsx`): the list, removal, failed read or removal said.
    - en/ar words; main's wiring.
    - Unit tests first: companion "the helper's question" (9), helpers-page (7), helpers-view (5). Typecheck, eslint on the touched files, rights-names 6/6.
  - **RELAY:** 79a2 "Refined in leg 293" (the design) and "Partial in leg 293" (what's left, in order), `595a34f`.
  - **Not run yet:** e2e, text-fit, mutation, `build:tv` sizes, the full `pnpm test`.
- **Next: finish 79a2** (the list below), then the PR routine and the tick. 79a3 (the phone page) follows in a fresh leg.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3444-3467:** 79a2, its "Refined in leg 293" and "Partial in leg 293". "Left, in order" there is your step list.
2. **The companion** (`apps/tv/src/remote/companion.ts`):
   - `free` (line 211), `drop` (268), `withPin` (275), `ask` (315);
   - the `trust` routing at line 474.
   - **Read only these; the rest is unchanged from 78a-78f.**
3. **The settings page:** `apps/tv/src/settings/helpers-page.ts` (whole, about 180 lines) and the test ids in `HelpersPage.tsx`:
   - `helpers`, `helpers-intro`, `helpers-row-N`, `-name`, `-line`;
   - `helper-remove`, `helper-remove-remove`, `helper-remove-cancel`.
4. **For the e2e:**
   - `e2e/phone-remote-api.spec.ts`: lines 81-140 (the addresses, `withFront`, `routeRooms`) and the QR test's opening, 892-960 (its `fits()` helper is at 902-915).
   - `test/phone-relay.relay.test.ts` lines 72-86: a `PhoneRelay` on Node's WebSocket.
   - `e2e/alerts.ts`: `expectShown`, `shownAlert`.
   - `e2e/settings-rows.ts`: `toSettingsRow(remote, 'helpers')`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, `595a34f`, `31cc1a7`, `377a4e9`.
   - origin/main is `d30be04`, and the branch is not pushed past `377a4e9`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The e2e**, as RELAY's "Left" item 1 says. Add it to `phone-remote-api.spec.ts`: it is already in both playwright lists and `changes.mjs`, so a new test there needs no list edits.
   - A scripted phone in Node, joined from the TV's `data-link`.
   - Cases: allowed (the alert, a phone key `refused` meanwhile, OK → `trusted` with `tv: 'tizen'`), refused (BACK), full (a second room: 8 kept, then `ack full` with no alert), and removed (Settings › Trusted phones).
   - Run it with `pnpm e2e:web` filtered by `file:line` (memory mutation-script-windows: a quoted `-g` under `cmd /c` finds no tests).
3. **Text-fit**, in the same test: the alert with a 30-character name, the page with rows, its dialog and the empty page; en/ar × Larger text.
4. **Mutation** (`artifacts/mutate79a2.py`): write the list first (RELAY "Left" item 4 names the targets), with controls per group.
5. **Budgets:** `pnpm build:tv`, then main.js on Tizen (it was 493.3 of 500 KB; this step added en.ts words and main's wiring), settings.js (186.7 of 200) and remote.js. Then a per-file core-js probe.
6. **Docs:** ADR-017 "Built in step 79a2" and architecture.md §3.5.
7. **Gates and the PR routine** (below). Then tick 79a2.
   - If the context check comes first: a mid-step stop again. Commit what is green, and update "Partial" under 79a2.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `595a34f` (RELAY partial), then `31cc1a7` (the code), on `377a4e9` (leg 292's handover), `f35696b`, and `d30be04` (origin/main);
  - not pushed past `377a4e9`; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: leg 292's `build:tv`, which is **stale** (built at `03e54fe`);
  - `artifacts/`: `typecheck-293.log`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 293:**
  - unit tests of the touched areas (15 files, 4,333 tests, catalogs and en-licence's source rule included);
  - `pnpm typecheck` green; eslint clean on the 16 touched files; rights-names 6/6.
- **Not verified:**
  - the real alert host, parental pad and relay worker together. The e2e is the first check, and it is also the first run of `relay.worker.ts`'s `openDb`;
  - main.js's size;
  - the full `pnpm test`.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (293), saved in memory as iptv-tv-question-alert-host:**
- A question from a background feature goes on the alert host, not a pushed screen. The alert host draws over the player and can be closed; the navigator only pops its top.
- `parental.ask(done)`: the pad pops, then `done` runs. A Back is a pad close with no `done` a microtask later.
- Never pop inside a `nav.subscribe` listener.
- A phone's key would reach the alert's own navigator, so the companion refuses the phone's requests while a question waits.
- `PhoneRelay` runs in Node; the phone's answer wait is 15 s, and the e2e relay's rooms live 30 s.

**For 79a2's rest (not in memory):**
- **What a `trust` gets on the phone side:** `trusted` (the worker's), `ack full` (the worker's, with no question), and `ack refused` or `ack busy` (main's).
  - In the dev browser the TV says `tv: 'tizen'`: main maps `platform.id` `webos` to webos and anything else to tizen.
- **The alert's id is `phone-trust`, its buttons `allow` then `refuse`:**
  - OK on the focused first button allows;
  - BACK answers the last button (refuse).
  - With no PIN set, Allow goes straight to the worker.
- **The companion never pushes a screen for the question:** the remote screen stays as it was (`paired`). Close it with BACK to reach Settings' list again.
- **Settings › Trusted phones re-reads after each removal.** Each call starts and ends a relay worker of its own: expect `data-pending` to settle at 0.
- **For 79a3** (already in RELAY): the phone must wait at least `REMOTE_TRUST_MS` (120 s) plus a margin for a `trust` answer, not the 15 s default.
- **This leg twice edited a file through a heredoc or an inline python script** (appending the companion tests, wiring SettingsScreen). Both worked, but the rule stands: Edit and Write only.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; legs 286-292: `git show 56a2855:HANDOVER.md`, `3b6c9d1`, `3c00f29`, `36fab6c`, `a6c3f6e`, `0487e7c`, `377a4e9`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A Bash `cd` moves the leg's cwd.** Use absolute paths and `git -C`.
- **Every local `wrangler dev` needs `--var LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret`.** The relay's cap in tests: test:relay 6, load:relay 8. Local e2e:web relay specs run with `--workers=2`.
- **vitest doesn't typecheck:** run the typecheck after a type change.
- **Never start an e2e or a full `pnpm test` while a mutation run edits sources.** Never edit TV sources while e2e runs (Vite reloads).
- **CI:**
  - The jobs' caps: web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each.
  - A slow `playwright install` (over about 7 minutes) caps a shard: read the job's steps, then `gh run rerun <run> --failed`. A third cap in one PR is a needs-you.
  - Known flakes: memory iptv-ci-media-ffmpeg-apt. text-fit lands on XX:59 if e2e 2/2 starts at XX:40-45.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; no `jq` binary (`gh --jq` works); never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.** Never call Cloudflare's API or deploy anything.
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`d30be04..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file <a draft in artifacts/>`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** only the Samsung smoke every 5th leg (next at 295), when the TV answers by itself. Mute Lablo after launch. 79f is `[needs TV]` (memory iptv-tv-autonomous-muted).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
- §2: the 79a calls (keeping a phone as a family helper) and the 78y3/78y1/78x4/78x3/78x2 calls;
- 50 live rooms per address (§5);
- 78x1's no-ID question, the parallel track (§1), counsel (§3), step 34's migrations (§6).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including the relay's address key.
- **No secret to rotate** is pending from this run.
