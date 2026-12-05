# Lablo IPTV: relay leg 320 opening prompt (written by leg 319, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-318** did every step up to 80a (ADR-018, sync across TVs). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 319 (this one): step 80b1 done, PR #341 merged as `26e81a5`** (10/10 on the first run).
  - **crypto** `packages/crypto/src/sync.ts` (in the index):
    - `syncKeys(hk, sections)` gives `{slots, keys, idKey}`: each slot by HMAC, each section key and the id key by HKDF;
    - a section name is a lower-case word of up to 16 characters, and never `id`;
    - `sourceSid` and `guideSid` give 22-character household ids, which are valid source ids. The identity's text is the caller's to build (step 80d; see the file's header);
    - `newListId`, `sealSection` and `openSection` (`{v: 1, nonce, ct}`; the gzip is the caller's).
  - **Vectors:** `vectors.json`'s `sync` plus `syncListId`, checked in Node and on Chromium 68's vectors page: 562/562 in the page and in the worker.
  - **protocol:**
    - `@lablo/protocol/sync-limits` (schema-free): `SYNC_SECTIONS`, the caps, a 4 KB pull body (`SYNC_PULL_MAX_BYTES`, an addition to the ADR), `SYNC_REV_MAX`, the timings, the rate and the 180 days;
    - `@lablo/protocol/sync`: `syncEnvelopeSchema`, the pull and push requests and answers, `syncSlotId`, `syncRev`;
    - slots are maps of 32-byte ids, capped at 16 (`custom@slots`);
    - a push's `conflict` carries `rev` 0 when the slot is gone;
    - both entries are outside the index; `tvFields` and `householdFields` moved to `wire.ts`.
  - **Mutation:** 27/27 killed (`artifacts/mutate80b1.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80b2, the server.**

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md line 3796:** 80b2's text, and 80b1's notes just above it (line 3792).
2. **ADR-018 §C (line 52) and §D (line 57)** only.
3. **The wire you serve:** `packages/protocol/src/sync.ts` and `sync-limits.ts` (both short).
4. **The patterns to copy:**
   - `apps/web/src/server/licence.ts`:
     - `knownTv` (:265) and `listSeats` (:514): the seat proof, `readBody` with a body cap and a schema, `TV_CORS`;
     - `licenceRoute`, and the route file `apps/web/src/app/v1/licence/seats/route.ts` (POST plus OPTIONS preflight);
   - `apps/web/src/server/backup.ts`:
     - `backupBlobKey` (:59), `sweepBackups` (:91) and `putBackup` (:102): the blob store, the sweep, the deps;
     - `backupDeps` (:155) and `backupRoute` (:164).
   - `apps/web/src/server/rate-limit.ts` (`rateKey`).
5. **The schema:** `apps/web/prisma/schema.prisma`'s `Household` (:146) and `Seat` (:160). The latest migration is `20261204120000_household_seat_removals`.
6. **Runbook:** `docs/runbooks/web.md`'s "The backup" (:824) and "The licence routes" (:1040), for the shape of a new "Sync" section.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -3` shows this handover's commit, then `b883645` (the tick) and `0984256` (the work), all pushed;
   - `origin/main` is `26e81a5`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80b2, the server** (ADR-018 §C, §D):
   - **The table:** `SyncSlot` (`householdId`, `slot`, `rev`, `size`, `updatedAt`; key `(householdId, slot)`) and its migration, **applied locally only**. Production waits for step 34 (omar-checklist §6).
   - **The code:**
     - `apps/web/src/server/sync.ts` and the two routes `apps/web/src/app/v1/sync/pull/route.ts` and `/push/route.ts`;
     - the push writes the blob at `base + 1`, then a compare-and-set on the row, then deletes the old blob (or the new one on a conflict);
     - the household caps answer 413;
     - the sweep after 180 days;
     - the rate limits through `rateKey`;
     - runbook web.md "Sync".
   - **Tests:**
     - the proof's refusals: an unknown TV, another secret, a TV seated elsewhere or removed, another `auth` (401; an unknown household 404);
     - two pushes on one base give one `stored` and one `conflict` (two pg clients: memory `iptv-web-backend-gotchas`, `whileHeld`);
     - a failed blob write leaves the row;
     - the caps (413), the sweep;
     - `e2e/sync-api.spec.ts`: a no-plaintext run with real envelopes from 80b1's `sealSection`. It must join `changes.mjs`'s web list and `NOT_TV`, and the right Playwright project's `testMatch`. Read memory `iptv-ui-test-gotchas` leg 279 first: a new `-api` spec goes in both Playwright lists.
   - **Gates:** write the mutation list first, run the full gates (the suite, typecheck, lint, `e2e:web`), then the PR routine. Tick and log as usual.
   - **Done when:** standard done.
3. **If 80b2 finishes and the leg is still light,** go on to 80c (the merge in core, with fast-check). Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `b883645` (the tick) and `0984256` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `26e81a5` (PR #341). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` was last seen up in leg 317 (not checked since); 80b2 needs it. **Nothing is in production.**
- **Gitignored but present:**
  - `dist/`: built at `0984256`;
  - `apps/web/.next`: built at `177c50e`, so rebuild before `e2e:web`;
  - `artifacts/`: `mut-80b1.md`, `mutate80b1.py` and its output.
- **Nothing is running.**

## Verified vs not
- **Verified at `0984256`:**
  - the full suite (507 files, 14,767 tests), typecheck, lint, rights-names;
  - `build:tv`: no bundle grew (main 496.9 KB) and no core-js module came from the new files (the per-file probe at Chromium 68);
  - `verify:engines` (vectors 562/562) and `e2e/crypto-vectors.spec.ts`;
  - CI 10/10 on PR #341.
- **Not run this leg:** `e2e:web` (no web code changed).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (319):**
- **The mutation parser:** vitest's output lines carry ANSI codes, so strip them before matching `×` or `FAIL`. A name filter goes in with dots for spaces (`--testNamePattern=all.pass.in.Node`), never with `|`. Memory `mutation-script-windows`.
- **zod/mini records:**
  - a bad key reports `invalid_key@<record>.<key>`;
  - a cap needs `.check(z.refine(...))`, which reports `custom@<record>`;
  - the proof fields are in `wire.ts`.
  Memory `iptv-zod-protocol-gotchas`.
- **The sync wire for the server:**
  - parse the body with `readBody(request, SYNC_PULL_MAX_BYTES | SYNC_PUSH_MAX_BYTES, schema, TV_CORS)`;
  - `size` is the envelope's JSON bytes (the household cap is 2 MB together);
  - the row keeps no TV.

**Still true from earlier legs** (full lists: `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **Source ids are each TV's own** (`s1`…). Anything that crosses TVs maps them to household ids (ADR-018 §F).
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md). **Front addresses:** the next spec with a front takes `10.239.x`.
- **Race tests** hold rows from a second pg client (`whileHeld`). **Production values are never in `apps/web/.env`** (memory `iptv-web-backend-gotchas`).
- **Mutation:**
  - write the list first, with a passing control per group;
  - check each kill's assertion;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill);
  - a web mutant that breaks TypeScript's narrowing fails `next build` (a fake kill);
  - a reaped run leaves its mutant in place.
- **Editing:**
  - use Edit and Write only;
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
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). **The Samsung smoke is due this leg (320),** only if the TV answers by itself; skip it silently otherwise (memories `iptv-samsung-tv`, `iptv-tv-autonomous-muted`).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls (including the two 79d3 defaults and the "80" defaults);
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (80b2's `SyncSlot` joins them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
