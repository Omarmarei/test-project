# Lablo IPTV: relay leg 322 opening prompt (written by leg 321, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-320** did every step up to 80b2 (sync's server). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 321 (this one): step 80c done, PR #343 merged as `24e54f8`** (10/10 on the first run). 80c is ticked; its block in RELAY.md now carries "For 80d" and "For 80e" notes.
  - **`packages/core/src/sync-merge.ts`**, served as **`@lablo/core/sync-merge`** (outside core's index: the index would bring its polyfills into main.js). It is in core's `exports`, eslint's entry-point allow-list and `test/lint-boundaries.test.ts`.
  - **`mergeSection(base, local, remote, layout)` returns `{doc, joined}`:**
    - what this TV hasn't changed (equal to the base by canonical JSON, or absent here) follows the household, so an item the household lacks is gone;
    - a change meets the household's by `t`; at an equal `t` a tombstone wins, then the greater canonical JSON;
    - a change the household lacks stays, unless the base had the item live and its `t` ≤ the household's `pruned`;
    - then the caps by recency (an item past a cap takes the household's tombstone, if it has one), and a removed list's members and registers go;
    - a first sync (`base` null) is a union: the household's registers stand wherever it has them, and lists of one name join (`joined`: local gid to household gid);
    - `remote` null (an empty or swept slot) keeps this TV's whole, at rev 0;
    - it throws a RangeError for another section or `v`.
  - **Also exported:** `stampAfter(now, previous)`, `clampStamps(base, local, now)`, `pruneTombstones(doc, now, keepMs)`, `orderedIds(order, members)`, `canonicalJson`.
  - **The layout is the caller's** (core imports nothing): `{caps: [{kind, max, perGroup?}], groups: {kind, name, members, registers, orders}}`. Ids are `<kind>:<rest>`; a list's members are `<kind>:<gid>:<rest>` and its registers `<kind>:<gid>`; a gid has no `:`.
  - **ADR-018 §G** has a new "Settled in step 80c" list (line 101).
  - **Tests:** `packages/core/src/sync-merge.test.ts` (40): examples, then fast-check over a model household. **Mutation:** 52/52 (`artifacts/mut-80c.md`, `artifacts/mutate80c.py`; `props` mode runs the properties alone).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d, the sync state.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3801-3813:** 80c's block with its "For 80d" notes, then 80d's text (3810-3813).
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`: §A's table (line 23, the sections and their profile fields), §F (line 83) and §G (line 91 to about 115, including "Settled in step 80c"). Don't read the rest.
3. **`packages/core/src/sync-merge.ts` lines 1-35** (the header: the document, the rules, the "For 80d" contract). Don't read the code below unless you need it.
4. For the work itself, only as needed:
   - the profile's writers: `grep -n "putProfile" packages/data/src/profile.ts packages/data/src/backup-service.ts packages/data/src/index.ts`, plus `editProfile`;
   - `packages/data/src/household-record.ts`: the pattern for a `kv` record beside the profile;
   - `packages/data/src/favourite-lists.ts` lines 1-45: the lists' shape (`{id, name: string | null, keys}`) and the `MAX_*` caps;
   - `packages/crypto/src/sync.ts`'s header: `sourceSid`, `guideSid`, `newListId` (the caller builds a source's identity text: `<base>\n<user>`, the link, `file\n<name>`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -3` shows this handover's commit, then `11304a4` (the tick) and `f9e0eea` (the work), all pushed;
   - `origin/main` is `24e54f8`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Refine 80d first; it is likely more than one leg.** Suggested split, written into RELAY.md before building:
   - **80d1:** `packages/data/src/sync-sections.ts`: the seven sections out of the profile and back, with the layout per section (data's `MAX_*`), the id maps (`sid`, `lid`, guides; a source without its login matched by type, server and name), and items for a source this TV lacks kept pending;
   - **80d2:** the base and the changes in `kv`, stamped in each profile write's own transaction (`editProfile` and every other writer), a test per writer.
3. **Build 80d1** (or the whole of 80d if it is smaller than it looks):
   - pure where it can be, with tests; write the mutation list first;
   - gates: the full suite, typecheck, lint, rights-names; `build:tv` only if a TV bundle imports the new code;
   - then the PR routine. Tick and log as usual.
4. **If that finishes and the leg is still light,** go on to the next part. Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `11304a4` (the tick) and `f9e0eea` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `24e54f8` (PR #343). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` was up last leg; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80c.md`, `mutate80c.py` and its output, plus leg 320's 80b2 files.
- **Nothing is running.**

## Verified vs not
- **Verified at `f9e0eea`:** the full suite (508 files, 14,807 tests), typecheck, lint, rights-names, mutation 52/52, the properties soaked once at 20,000 runs per model and 100,000 for idempotence, CI 10/10 on PR #343.
- **Not run this leg:** `build:tv`, `verify:engines`, `test:web` and `e2e:web` (no TV or web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is next due at leg 325, only if the TV answers by itself.

## Gotchas and lessons
**This leg (321):**
- **fast-check takes a new seed every run.** A real bug (a cap dropping a live item over the household's tombstone broke idempotence) passed the normal run and turned up only during a mutant's run. Soak new properties once: a temporary `*-soak.test.ts` copy with `numRuns` ×20 to ×100, run with `-t properties`, then delete it. Memory `iptv-parser-test-patterns`, leg 321.
- **`noUncheckedIndexedAccess`:** a module written with `arr[i]` loops passed vitest but gave about 100 tsc errors. In packages, write `for…of` and own-property lookups from the start, and run `npx tsc --noEmit -p packages/<pkg>/tsconfig.json` right after the first green test run. A rewrite afterwards means re-running every mutant.
- **Ids that are Object.prototype's names** (`constructor`, `__proto__`): sync-merge reads with `hasOwnProperty` and writes with `defineProperty`. Do the same in sync-sections if records are keyed by content keys.
- **The pruned rule is a trade-off, not full LWW.** Past the prune horizon, an add of an item a TV never had, older than a pruned removal elsewhere, comes back. This is documented in the test file's pruning property.
- **An unobservable mutant is a hint to delete code:** renaming the name register at a join could never show (the household's always stands), so it went.

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`, `git show abb3689:HANDOVER.md`):
- **Source ids are each TV's own** (`s1`…). Anything that crosses TVs maps them to household ids (ADR-018 §F).
- **For 80e** (from 80b2): a 401 means the seat is gone (forget the sync state); `conflict` with `rev` 0 means the slot was swept (push on base 0); 413 means the push is refused whole.
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete its rows first.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **The mutation parser:** strip ANSI codes before matching `×` or `FAIL`; a name filter goes in with dots for spaces, never `|` (memory `mutation-script-windows`).
- **Mutation:**
  - write the list first, with a passing control per page;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a web mutant that breaks TypeScript's narrowing fails `next build` (a fake kill);
  - a reaped run leaves its mutant in place.
- **Editing:**
  - use Edit and Write only (never a heredoc or inline script to change a file);
  - commit messages go through `git commit -F` (a job-tmp file or `- <<'EOF'`);
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - poll with `--json bucket --jq` in bounded loops. `poll.sh <pr> <tries>` (20 s steps) lived in the job tmp, so write it again (leg 321's: `gh pr checks <pr> --json bucket --jq '[.[].bucket] | group_by(.) | map("\(.[0])=\(length)") | join(" ")'`, looping while the output has `pending`);
  - `rerun --failed` works only after the whole run ends;
  - a core-only PR still runs all 10 checks (about 12 minutes).
- **The secrets scan's two LAN-address hits** (192.168.1.x and the TV's 10.50.x) are in old handovers and already on main (`git log origin/main -S"<value>"`): no new exposure.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is due at leg 325, only if the TV answers by itself (memories `iptv-samsung-tv`, `iptv-tv-autonomous-muted`).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls (including the two 79d3 defaults and the "80" defaults);
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (including `20261205090000_sync_slot`).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
