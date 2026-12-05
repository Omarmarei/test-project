# Lablo IPTV: relay leg 321 opening prompt (written by leg 320, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-319** did every step up to 80b1 (ADR-018 sync: keys, envelopes, wire). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 320 (this one): step 80b2 done, PR #342 merged as `b2b2b73`** (10/10 on the first run). 80b is ticked.
  - **Table** `SyncSlot` (`householdId`, `slot`, `rev`, `blob`, `size`, `updatedAt`; key `(householdId, slot)`; CHECK `SyncSlot_rev_size`; FK to `Household`). Migration `20261205090000_sync_slot` is applied to the **development database only**; production waits for step 34 (omar-checklist §6 lists it).
  - **Server** `apps/web/src/server/sync.ts`, routes `apps/web/src/app/v1/sync/pull/route.ts` and `/push/route.ts`:
    - the seat's proof: 401 for an unknown TV, another secret or auth, no seat in that household; 404 for an unknown household;
    - pull: an envelope only where `rev` differs from `have`; a blob replaced mid-read is read again (3 tries), a slot swept meanwhile is left out;
    - push: a stale base is a `conflict` at once (no blob written); otherwise a new blob under a **random id**, then the caps re-checked and the compare-and-set under the household row's `FOR UPDATE`, then the old (or losing) blob deleted;
    - 413 past 16 slots or 2 MB (refused whole); an envelope past 512 KB is the schema's 400;
    - the 180-day sweep at each push (at most 20 households; rows under the lock, then blobs);
    - 60 pulls and 60 pushes per 10 minutes per address, through `rateKey`.
  - **ADR-018 §D amended:** blobs by a random id the row keeps. Named by revision, a losing push on the same base overwrote the winner's blob, then deleted it.
  - **For 80e (the TV's sync worker):** a 401 means the seat is gone (forget the sync state); `conflict` with `rev` 0 means the slot was swept (push on base 0); 413 means the push is refused whole.
  - **Tests:** `apps/web/test/sync.web.test.ts` (40), `database.web.test.ts`, `e2e/sync-api.spec.ts` (API-only, `tv` project). **Mutation:** 31/31 killed (`artifacts/mutate80b2.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80c, the merge in core.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md line 3801:** 80c's text (a few lines). The 80b notes just above it (lines 3790-3800) only if you need them.
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`: §E "The documents" (line 74), §F (line 83) and §G "On the TV" (line 91, "The merge" is in it). Don't read the rest.
3. **The fast-check pattern:** memory `iptv-parser-test-patterns` (fast-check splits, mutation lists first), and one existing property test in `packages/core/src` (grep `fast-check`; e.g. `content-key.test.ts`).
4. **`packages/protocol/src/sync-limits.ts`** for `SYNC_SECTIONS`, `SYNC_DOC_VERSION` and `SYNC_KEEP_DAYS` (tombstones are dropped after as long).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -3` shows this handover's commit, then `77bc636` (the tick) and `9eb9296` (the work), all pushed;
   - `origin/main` is `b2b2b73`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80c, the merge in core** (ADR-018 §G "The merge"):
   - a per-section merge of documents `{v, section, rev, pruned, items: {id: {t, gone?, …}}, registers: {name: {t, value}}}`: items, sets, registers and orders, item times and tombstones; the caps after; the first sync's union (defaults are no change, the household's settings stand, lists of one name joined);
   - pure code in `packages/core/src` (no I/O), with **fast-check** properties: two and three TVs in any order of pulls and pushes end equal; an edit no other TV touched is never lost; a removal stays removed until a later edit of the same item; a merge is idempotent;
   - **gates:** write the mutation list first, then the full gates (the suite, typecheck, lint, rights-names; `build:tv` only if a TV bundle imports it), then the PR routine. Tick and log as usual;
   - **Done when:** standard done.
3. **If 80c finishes and the leg is still light,** go on to 80d (the sync state). Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `77bc636` (the tick) and `9eb9296` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `b2b2b73` (PR #342). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` is up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80b2.md`, `mutate80b2.py` and its output.
- **Nothing is running.**

## Verified vs not
- **Verified at `9eb9296`:** the full suite (507 files, 14,767 tests), `test:web` (432), typecheck, lint, rights-names, `e2e:web` (149, both sync specs among them), mutation 31/31, CI 10/10 on PR #342.
- **Not run this leg:** `build:tv` and `verify:engines` (no TV code changed).
- **Migrations and deploys:** `20261205090000_sync_slot` on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke (due leg 320) was skipped:** the PC is on 192.168.1.x (home Wi-Fi) and the TV is silent at 10.50.231.x. The next is due at leg 325, only if the TV answers by itself.

## Gotchas and lessons
**This leg (320):**
- **Never name a blob by something a losing writer can also compute** (a revision): use a random id kept in the row. Memory `iptv-web-backend-gotchas` leg 320.
- **Caps that must hold under concurrency** need the household row's `FOR UPDATE` around the re-check and the CAS; keep blob I/O outside the transaction (Prisma's interactive transactions time out at 5 s).
- **Test seams with no production hooks:** a `BlobStore` wrapper whose `get` runs a callback first; `new Proxy(client, …)` rejecting only `$transaction`; `whileHeld` holding `Household FOR UPDATE` plus a row change.
- **Prisma `groupBy` with `having: { updatedAt: { _max: { lte } } }`** avoids raw-SQL timestamp parameters.
- **An API-only `-api` spec** runs in the `tv` project with plain `fetch` and its own `x-forwarded-for`. **Front block 10.239 is now used: the next takes 10.238.x.**
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job (10 checks, ~13 minutes).
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete the new table's rows first; files run one after another, so each file's `afterAll` must leave none.

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **Source ids are each TV's own** (`s1`…). Anything that crosses TVs maps them to household ids (ADR-018 §F).
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **The mutation parser:** strip ANSI codes before matching `×` or `FAIL`; a name filter goes in with dots for spaces, never `|` (memory `mutation-script-windows`).
- **Mutation:**
  - write the list first, with a passing control per group;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a web mutant that breaks TypeScript's narrowing fails `next build` (a fake kill);
  - a reaped run leaves its mutant in place.
- **Editing:**
  - use Edit and Write only (never a heredoc or inline script to change a file);
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - poll with `--json bucket --jq` in bounded loops: `poll.sh <pr> <tries>` (20 s steps) lives in the job tmp, so write it again;
  - `rerun --failed` works only after the whole run ends.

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
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none (§6's step-34 migrations now include `20261205090000_sync_slot`). Still waiting:
- §2's calls (including the two 79d3 defaults and the "80" defaults);
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
