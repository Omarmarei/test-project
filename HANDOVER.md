# Lablo IPTV: relay leg 306 opening prompt (written by leg 305, 2026-12-04)

You are leg 306 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-304** did every step up to 79b, refined 79c and built 79c1's pieces. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 305 (this one): 79c1 done.** PR #332 merged as `f0a38f7` (10/10 on the first run).
  - `780dfff`: the controller in `apps/web/src/remote/remote.ts`:
    - `startSession(deps, hooks)` holds the session code both entries share.
    - `startHelpers(deps: HelperDeps)` returns `Helpers`: `Remote` plus `list`, `connect(id)`, `disconnect`, `rename(id, text)` and `forget(id)`. `rejoin` shows the list; `close` is the page's hide.
    - A connect: room open → helper join → one knock → `PHONE_KNOCK_WAIT_MS` (20 s) for the take.
    - A helper's ends are `helperEnded`, never `ended`. Late answers are dropped by an `epoch` count.
  - `83e3687`: mutation 133/133. Three tests were added, and `helperOf`'s redundant public-key length check was removed.
  - `61169b4`: ADR-017 and architecture.md "Built in step 79c1".
  - `ae4795e`: 79c1 ticked, with log row 305.
  - The Samsung smoke due this leg was skipped: the context check came first. The next one is leg 310.
- **Next: 79c2, the page** (about two legs): `/h`, `HelperTvs.tsx`, RemotePage's helper entry and connected card, the done note's link, en/ar words, the e2e with text-fit, mutation, docs, the PR.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3587-3614:** 79c's refinement. It holds the page's design (the list, its forms, Connect's ends and their words, the connected card, the e2e block and its join budget). Then 3633: 79c2's line, and 3616-3640 for 79c1's "Done in leg 305".
2. **`apps/web/src/remote/remote.ts`:**
   - `grep -n "export"` for the surfaces;
   - the `HelperDeps`/`Helpers` interfaces and `startHelpers` (the file's last ~170 lines).
3. **`apps/web/src/remote/state.ts`:** `grep -n "HelperTvRow\|HelperTvsForm\|HelperEnd\|kind: 'tvs'\|helping\|helperName"`, and the `tvs*` events (about lines 455-515 and 590-610).
4. **`apps/web/src/remote/RemotePage.tsx`** (1,733 lines: never read it whole):
   - lines 128-180 (`RemotePage`, the `startRemote` effect with `helpers: () => openHelperStore(pageIndexedDb())`, pagehide/pageshow);
   - line ~1410 (79a3's `done` step, where the link goes);
   - lines 1620-1630 (the view switch: `tvs` and `helperEnded` return null today).
5. **`apps/web/src/app/r/page.tsx`** (31 lines): the model for `/h`'s page.tsx (`?lang=`, else `Accept-Language`).
6. **`apps/web/src/phone/catalog.ts`:** `grep -n "helper"` for 79a3's words. New words go under `helper.tvs.*`, en and ar, with the catalog's parity test.
7. **e2e:** `e2e/phone-remote-api.spec.ts` line 1463 (79a3's test, which keeps a phone through the QR) and its header comment at lines 90-115 (the IPv6 blocks per test). Never read the spec whole.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, `ae4795e`, `61169b4`, `83e3687`, `780dfff`.
   - `origin/main` is `f0a38f7`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Rebase isn't needed: the branch is merged to `f0a38f7` plus the tick and handover commits.
2. **79c2's build, units first** (as RELAY 79c's refinement says):
   - `apps/web/src/app/h/page.tsx`, rendering `RemotePage` with `entry="helper"`;
   - `HelperTvs.tsx`: the list, the rename and forget forms, the notes;
   - RemotePage's helper entry: `startHelpers` in place of `startRemote`, the same pagehide and pageshow; the `tvs` and `helperEnded` views;
   - the connected card: "Connected to ‹name›", the status line, Disconnect; no tabs;
   - the `pairing` view on a helper's connect says "Connecting…" with no digits;
   - 79a3's done link "See this phone's TVs" (`/h?lang=`);
   - the words in en and ar.
   - Then full `pnpm test`, typecheck, lint, rights-names, and commit.
   - If the context check comes, stop mid-step (see the relay skill).
3. **The e2e** (RELAY 79c's e2e block), en and ar, then text-fit, mutation, docs and the PR: the second leg's, most likely.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, then `ae4795e` (the tick), `61169b4` (docs), `83e3687` (mutation fixes), `780dfff` (the controller), `45e8ed8`, `b8b07e0`.
  - origin/main is `f0a38f7` (PR #332's merge); `origin/relay/...` is at `61169b4`. No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`, `apps/web/.next`;
  - `dist/`: built in leg 302;
  - `artifacts/`: `mutate79c1.py` and `-read.py`, `mutate79c1-out/`, and `typecheck-305.log`, `lint-305.log`, `test-305.log`.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 305):** 79c1's units, mutation 133/133, full `pnpm test` 499 files (14,547), typecheck, lint, rights-names, and CI 10/10.
- **Not verified:** nothing is reachable from a page yet (`/h` has no route until 79c2), so there's no e2e for the helper's connect.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (305)** (saved in memory iptv-web-backend-gotchas, "Leg 305"):
- **A fake that answers at once can hide a guard behind a race.** Hold the fake's answer (resolvers in an array) to test anything "while X is on its way".
- **Delete equivalent mutants' code rather than test it.** A length check already covered by the pair check, and catches around store calls that never reject, were removed.
- **The controller tests' tools:**
  - `remote-controller.test.ts`'s helper describe has a `Clock` (`waiting(ms)`, `fire(ms)`, `fireLast()` for the client's retry);
  - `FakeSocket.notice(tv)` sends a notice without calling `onopen` again;
  - `helpers(o)` is async and settles the start's list.
- **`startHelpers` calls `list()` at its start.** Any `list()`, `connect()` or `close()` abandons the connect on its way and closes the relay. `connect` does nothing while a rename or forget is writing.

**From leg 304** (memory iptv-web-backend-gotchas, "Leg 304"):
- A phone page that `fetch`es the relay needs three things: its CSP, eslint's FETCH list with its lint test, and both header-list tests.
- `Retry-After` is unreadable across origins.
- A comment between `case` labels trips `no-fallthrough`.
- A new `RemoteView` kind breaks `VIEWS` and RemotePage's switch.
- The reducer's `default:` sends unknown events to `searched`.

**For 79c2's e2e:**
- Browser phone sockets come from 127.0.0.1 like the TV page's. Give the phone's fetches their own address: `page.route` → `route.continue` with `cf-connecting-ip`.
- Keep each locale's connects to four or fewer (memory iptv-relay-workerd-gotchas).
- `pnpm build:web` first; run relay specs with `--workers=2`, by `file:line`.

**Still true from earlier legs** (full lists: `git show 45e8ed8:HANDOVER.md`, `git show 7d1a8d3:HANDOVER.md`):
- **The page language at launch:** at the start's first paint `<html lang>` is still index.html's `en`.
- **main.js has 3.8 KB left on Tizen.** 79c2 touches no TV code.
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** use absolute paths, `git -C` and `pnpm --dir`, never `cd`.
- **e2e:web:** never edit sources while e2e runs; 127.0.0.1 gets 60 joins a minute.
- **Mutation:**
  - Never start an e2e, a build or a full `pnpm test` while a mutation run edits sources.
  - A for-loop's en/ar tests share one `file:line`.
  - Run the full `pnpm test` before each commit.
- **CI:**
  - Caps: web 15 minutes, e2e throttled 15, e2e 1/2 and 2/2 25 each.
  - `gh run rerun <run> --failed` works only after the whole run ends.
  - The XX:59 trap (text-fit, reminders-page).
  - Flip the repo private as soon as a fix is decided.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); Python needs `newline=""` and `-X utf8`; there is no `jq` (`gh --jq` works); never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets, no addresses except TEST-NET and 2001:db8::, no personal data, no team, league or broadcaster names, and no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, and never deploy anything.
- **The PR routine:**
  - the secrets scan on `f0a38f7..HEAD`;
  - flip public (the exact command alone in its Bash call), wait 25 s, push, `gh pr create`, wait 30 s, confirm 10 checks;
  - merge (merge commit, branch kept), flip private.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg; the next is leg 310. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg. Still waiting:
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
