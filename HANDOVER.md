# Lablo IPTV: relay leg 309 opening prompt (written by leg 308, 2026-12-04)

You are leg 309 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-307** did every step up to 79c (the helper's page `/h`, merged as `9a37e54`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 308 (this one):**
  - `e8c03d2`: **refined step 79d** ("Refined in leg 308" under 79d in RELAY.md). In short:
    - a helper gets the lineup (edits, no play), six settings and adding a source; never the pad, the box, search or a play;
    - the TV answers in remote.js through main's new `serve`;
    - a helper reads the TV as locked whatever its PIN session is.
    - Split into 79d1 (lineup), 79d2 (settings: new `prefs` bodies), 79d3 (adding a source: new `add`/`added` bodies). Step 79 now runs to 18 legs.
    - Four "79d" calls added to omar-checklist §2, built on their defaults.
  - `71bad8e`: **79d1's TV half**, tests first. Its detail is under 79d1's "Partial in leg 308":
    - remote.js: `as-locked.ts`, `asLocked` on the phone lineup and edits, `helper-requests.ts`, `RemoteFile.helpers`;
    - main: `helper-link.ts`'s `serve`, `helper-serve.ts`'s `serveHelpers`, `LazyFile.fetch()` now answering the file or null, main.tsx's wiring.
  - `4c27e5c`: RELAY's 79d1 partial note and log row 308.
  - This handover's commit: HANDOVER.md.
- **Next: finish 79d1**: the phone's lineup on the helper's card, the e2e, mutation, docs, the PR.
- **The Samsung smoke** is due at leg 310 (the next leg after yours).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md step 79d1's "Partial in leg 308":** `grep -n "Partial in leg 308" RELAY.md`, then read about 20 lines. Its "Left, in order" list is your plan, with file:line pointers.
2. **79d's refinement**, only its "The phone" and "e2e" bullets: `grep -n "Refined in leg 308" RELAY.md`, then grep inside it for "The phone (" and "**e2e**".
3. **The phone page** (never read RemotePage whole: 1,800 lines):
   - `apps/web/src/remote/RemotePage.tsx`:
     - `:229-291`: `lining` and `editing`;
     - `:293-297`: `searching.tab` opens HOME on the lineup tab's first open;
     - about `:340`: `helperPage`;
     - about `:970`: `LineupRow` (an item row plays through `lining.play`);
     - `:1211`: `LineupPanel`.
   - `apps/web/src/remote/HelperTvs.tsx`: `helperView` (`:65`) and `Connected` (`:298`).
   - `apps/web/src/remote/state.ts`: the `connected` view and `lineupOpen`. Grep them.
   - The model for unit tests: `apps/web/test/helper-tvs.test.ts`.
4. **The e2e:** `apps/web/e2e/phone-remote-api.spec.ts:1927` (79c2's helper page test) for its setup (`routeHelperPage`, `phoneFits`, the Node helper "Gran"), and `e2e/helper-phone.ts` for a Node helper's raw request.
5. **The TV half you build on:** `apps/tv/src/remote/helper-requests.ts` and `as-locked.ts` (both short, headers first).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -5` shows this handover's commit, then `4c27e5c`, `71bad8e`, `e8c03d2`, `58f02e8`.
   - `origin/main` is `9a37e54`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The Samsung smoke is leg 310's.** Leave it unless this leg is light at its end; memory `iptv-samsung-tv` and `iptv-tv-autonomous-muted` say how.
3. **Do 79d1's "Left, in order"** (RELAY), units first:
   1. the phone's panel;
   2. the e2e (en and ar, at most four connects a locale; `pnpm build:web` first; run by `file:line` with `--workers=2`);
   3. mutation (`artifacts/mutate79d1.py`, the list written first);
   4. ADR-017 and architecture.md "Built in step 79d1";
   5. the gates and the PR routine.

   Tick 79d1 once merged. With room left, refine nothing new: 79d2 starts in a fresh leg.
4. **If the context check comes mid-way:** commit what's green, write what's left under 79d1, hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: this handover's, then `4c27e5c`, `71bad8e`, `e8c03d2`, `58f02e8`, `a2d15ab`, `ce77303`;
  - `origin/relay/...` is `ce77303`: everything after it is local only. That's fine: the PR pushes it.
- **origin/main** is `9a37e54` (PR #333). No PR is open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: last built by leg 307 from 79c2's sources. **Run `pnpm build:web` before any e2e:web.**
  - `dist/`: rebuilt this leg by `pnpm build:tv` with 79d1's TV half;
  - `artifacts/`: leg 307's files plus `lint-308.log`, `build-tv-308.log`, `test-308a.log`.
- **Nothing is running.**

## Verified vs not
- **Verified (leg 308, on `71bad8e`):**
  - full `pnpm test`: 502 files (14,627 passed, 14 skipped);
  - typecheck, lint, rights-names 6/6;
  - `pnpm build:tv` (all budgets ok).
- **Not run yet:**
  - any e2e of 79d1 (none written);
  - mutation of the TV half;
  - CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (308):**
- **The query worker gates locked content by its own session**, so a client that must stay locked while the TV is unlocked filters in remote.js (`as-locked.ts`):
  - `CategoryInfo.locked` marks a locked group in both states, the adult lock included;
  - a channel's lock is its edit's `locked`;
  - a list's item is tied to its group by `item.src` + `item.group` (the wire names groups by source and name);
  - a group's count can still hold a locked channel's place. The tests state it.
- **`LazyFile.fetch()` now returns `Promise<T | null>`**: a caller that ignores it writes `void file.fetch()` (helper-mark-root.tsx does).
- **main.js (Tizen) is 496.8 of 500 KB.** 79d2 and 79d3 each add main wiring: keep it to a line or two, with the handlers in remote.js (memory iptv-tv-bundle-polyfills).
- **A refinement plus one side's half of a sub-step fill a leg** (memory relay-leg-context-budget, leg 308).

**From legs 304-307** (memory iptv-web-backend-gotchas):
- Web views unit-test with `renderToStaticMarkup` (`apps/web/test/helper-tvs.test.ts`); effects don't run there.
- Next 16's head `<title>` wins at load.
- A Playwright `click()` after a risky step needs `{ timeout: 10_000 }`.
- Page mutants take about 47 s each; eight fit in one foreground call. The `.next` left behind holds the last mutant: run `pnpm build:web` before any other e2e.
- `removed` needs a second helper on the TV.
- A fake that answers at once hides "while X is on its way" guards.
- A new `RemoteView` kind breaks `VIEWS` and RemotePage's switch.
- **CSS:** `.phone p` beats a single-class rule (write `.phone .x`), and scope sibling rules with `>`.
- Chromium logs each 4xx and each abort as a console error.

**Still true from earlier legs** (full lists: `git show 58f02e8:HANDOVER.md`, `git show 9d12f13:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages use `git commit -F - <<'EOF'`. A `\u` escape typed in Write or Edit becomes the raw character.
- **Paths:** absolute paths, `git -C` and `pnpm --dir`. **Never `cd`:** a `cd` in a Bash call moves the session's folder (this leg's did, to the worktree and back to the main checkout).
- **e2e:web:**
  - never edit sources while e2e runs;
  - 127.0.0.1 gets 60 joins a minute: keep each locale's connects to four or fewer;
  - run relay specs with `--workers=2`, by `file:line`, after `pnpm build:web`.
- **Mutation:**
  - write the list first, with a comment-only control per group;
  - never start an e2e, a build or a full `pnpm test` while a mutation run edits sources;
  - check each kill's assertion;
  - run the full `pnpm test` before each commit.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `gh run rerun <run> --failed` works only after the whole run ends;
  - the XX:59 trap (text-fit, reminders-page).
- **The PR routine:**
  - the secrets scan on `origin/main..HEAD`;
  - flip public (the exact command alone in its Bash call), wait 25 s, push, `gh pr create`, wait 30 s, confirm 10 checks;
  - merge (merge commit, branch kept);
  - flip private, alone.
- **Shell:**
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`;
  - Python needs `newline=""` and `-X utf8`;
  - there is no `jq` (`gh --jq` works);
  - never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`. Commit with the session's attribution lines.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no team, league or broadcaster names; no vendor SDKs or their test keys. Never call Paymentwall's API with keys, never call Cloudflare's API, never deploy anything.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg; the next is leg 310. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). **New this leg:** §2's "79d" calls (four, built on their defaults):
- what a helper may do;
- a helper reads the TV as locked;
- the six settings;
- sources added by link or login only, quietly on the TV.

Still waiting:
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
