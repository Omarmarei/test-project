# Lablo IPTV: relay leg 305 opening prompt (written by leg 304, 2026-12-04)

You are leg 305 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-303** did every step up to 79b (merged as `4256ce4`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 304 (this one): 79c refined and split; 79c1 partial** (a stop before the context check).
  - **79c refined** (RELAY.md lines 3587-3614): the helper's page is its own route `/h`, serving `RemotePage` in a helper entry, so 79d reuses the remote's lineup panel and request queue. A connect opens the phone's own room, joins it with the helper's keys, knocks once, and waits 20 s for the take. The TV's name and "Forget" live only on the phone. Split into **79c1, the connection** (no page; tests only) and **79c2, the page** (step 79 is now 14 legs).
  - **omar-checklist §2** gained 79c's calls (built on their defaults; nothing waits on them).
  - **79c1 built so far** (tests first, each red on the old code), all green:
    - `33c3747`: `relay-http.ts` (`openRelayRoom`, `knockOnDoor`), eslint's fetch list and its lint test, next.config's `helperCsp` and `/h`, helper-store's `name`/`rename`/`forget`/keep carrying the name, PhoneRelay's `PhoneJoin.helper` and the hello's `helper {key, proof}`.
    - `fd6c095`: state.ts's `tvs` view, `RemoteState.helping`, the `tvs*`, `helperConnect` and `helperEnded` events (`HelperEnd`); RemotePage returns null for the two new views until 79c2.
  - **Gates:** full `pnpm test` 499 files (14,520), `pnpm typecheck`, `pnpm lint`, rights-names 6/6.
  - RELAY: 79c1's "Partial in leg 304" (lines 3616-3632) and log row 304 (`b8b07e0`).
- **Next: 79c1's controller**, then its mutation, docs and PR.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3587-3633:** 79c's refinement, then 79c1's "Partial in leg 304" with its "Left, in order" (the controller's design is spelled out there: read it closely).
2. **`apps/web/src/remote/remote.ts`:**
   - lines 1-58 (the header and imports);
   - 59-136 (`RemoteDeps`, `Remote`, `NOTHING`, `helperNoteOf`);
   - 162-358 (`startRemote`: its session code is what both entries must share).
3. **`apps/web/test/remote-controller.test.ts`:** lines 1-122 (the fakes and setup) and 820-860 (79a3's describe: `fakeStore`, `settle`). It is 1,011 lines: never read it whole.
4. **The new pieces' surfaces only:**
   - `apps/web/src/remote/relay-http.ts` (65 lines);
   - `grep -n "HelperTvRow\|HelperEnd\|case 'tvs\|helperConnect\|helperEnded" apps/web/src/remote/state.ts`;
   - `grep -n "helper" apps/web/src/remote/phone-relay.ts`;
   - `grep -n "rename\|forget\|isName" apps/web/src/remote/helper-store.ts`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -6` shows this handover's commit, `b8b07e0`, `fd6c095`, `33c3747`, `9df6f7f`, `7d1a8d3`.
   - `origin/main` is `4256ce4`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The controller's helper entry** (`remote.ts`), units first in `remote-controller.test.ts`, as RELAY 79c1's "Left" item 1 says:
   - extract `startRemote`'s session code so both entries share it;
   - `startHelpers(deps)`: `list`, `connect(id)`, `disconnect`, `rename`, `forget`;
   - the knock on the first held seat with no TV, the 20 s wait (`PHONE_KNOCK_WAIT_MS`), the end mapping (never `ended` or `seats.drop` on a helper's session), dropping a superseded connect's late answers.
   - Then full `pnpm test`, typecheck, lint, rights-names, and commit.
3. **Mutation** (`artifacts/mutate79c1.py`, the list written first, a passing control per group, each kill read at its test). Its groups are in "Left" item 2.
4. **Docs:** ADR-017 and architecture.md "Built in step 79c1".
5. **Gates and the PR routine:**
   - the secrets scan on `4256ce4..HEAD`;
   - flip public (the exact command alone), wait 25 s, push, `gh pr create`, wait 30 s, confirm 10 checks;
   - merge (merge commit, branch kept), flip private.
   - Then tick 79c1 and add a log row.
6. If room is left, stop there anyway: 79c2 is a fresh leg's (the page and its e2e).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `b8b07e0` (79c1's partial note and row 304), `fd6c095` (state), `33c3747` (the pieces), `9df6f7f` (79c's refinement), `7d1a8d3`, `184af05`, `3c71543`.
  - origin/main is `4256ce4`; `origin/relay/iptv-20261101-214120` is at `3c71543` (nothing pushed this leg). No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: built in leg 302;
  - `artifacts/`: `typecheck-304.log`, `lint-304.log`, `test-304.log`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 304):** the units of every piece built (relay-http 6, the store +6, phone-relay +4, state +10, the policy +2, the lint block 14); full `pnpm test`, typecheck, lint, rights-names.
- **Not verified:** the controller isn't written. No mutation, docs or CI for 79c1 yet. Nothing is reachable from a page (`/h` has no route until 79c2).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (304)** (saved in memory iptv-web-backend-gotchas, "Leg 304"):
- **A phone page that `fetch`es the relay needs three things:**
  - its route's CSP naming the relay's http(s) origin (`/r`'s names only the socket origin);
  - the file in eslint's FETCH_ALLOWED_RULES plus a block in `test/lint-web-outbound.test.ts`;
  - both header-list tests (`remote-origin.test.ts`, `phone-catalog.test.ts`'s `headersWith`).
- **`Retry-After` is unreadable across origins:** a 429 from the relay says only "a minute".
- **A comment between two `case` labels trips `no-fallthrough`:** put it above the first label.
- **A new `RemoteView` kind** breaks `remote-state.test.ts`'s `VIEWS` and RemotePage's switch (TS7030). The reducer's `default:` sends unknown events to `searched`, so list new cases before it.
- **A `HelperStore` change** needs `remote-controller.test.ts`'s `fakeStore` methods too.
- **e2e for 79c2 (later):** browser phone sockets come from 127.0.0.1 like the TV page's. Give the phone's fetches their own address with `page.route` → `route.continue` plus `cf-connecting-ip` (RELAY 79c's e2e block).

**Still true from earlier legs** (full lists: `git show 7d1a8d3:HANDOVER.md`, `git show c236739:HANDOVER.md`, and the hashes they name):
- **The page language at launch:** at the start's first paint `<html lang>` is still index.html's `en`. Anything that reads it at launch waits for LiveApp's `onLanguage`, and needs an Arabic e2e.
- **main.js has 3.8 KB left on Tizen** (496.2 of 500). New TV code that isn't needed at the first screen goes in a lazy file. 79c touches no TV code.
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** use absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:**
  - Run local relay specs with `--workers=2`, by `file:line`; grep the test's line again before each run.
  - Never edit TV sources while e2e runs.
  - 127.0.0.1's 60 joins a minute: Node sockets use `socketAt` (memory iptv-relay-workerd-gotchas).
  - `pnpm build:web` first after a web change.
- **Mutation:**
  - Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.
  - A for-loop's en/ar tests share one `file:line`: grep the output's `1) [tv] ›` line for the locale.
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
- **TVs:** the Samsung smoke runs every 5th leg. **This leg (305) is one:** run it only if the TV answers by itself (memory iptv-samsung-tv), mute Lablo after launch, and skip it quietly otherwise. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** §2's "79c" calls (the `/h` address, names and "Forget" only on the phone, a room per connect under the cap of 50, the fourth helper's "didn't answer"). Built on their defaults; nothing waits on them. Still waiting:
- §2: the 79c, 79b and 79a calls, and the calls from 78y3, 78y1, 78x4, 78x3 and 78x2;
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
