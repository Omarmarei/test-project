# Lablo IPTV: relay leg 323 opening prompt (written by leg 322, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-321** did every step up to 80c (sync's merge in core, `@lablo/core/sync-merge`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 322 (this one):**
  - **80d is split** into 80d1, 80d2 and 80d3 (RELAY.md lines 3810-3844). The shared rules are written under 80d.
  - **80d1 is done: PR #344, merged as `68c303f`** (10/10 on the first run). It is ticked, with "For 80d2" and "For 80d3" notes.
- **What 80d1 built:** `packages/data/src/sync-sections.ts` (508 lines), not yet imported by anything:
  - `SyncIds` (`{sources, lists, guides}`: this TV's ids to the household's), `householdKey(key, ids)`, `localKey(key, ids)`;
  - `representable(section, id, ids)`: a household item this TV can hold. A pending item (source or list unmapped) stays in the base and is never tombstoned here;
  - `sectionValues(profile, section, ids)`: items' fields and registers' values in household ids, without `t`;
  - `applySection(profile, section, doc, ids, {itemOf})` returns `{profile, ids}`. A list from another TV comes in under its `lid` (added to the returned ids). This TV's entries without a household id keep their places (`withKept`: each after the entry it followed). The pool is what the lists hold;
  - `SECTION_LAYOUTS` (fav, watch, recent) with data's `MAX_*`;
  - ids: `f:<key>`; `l:<lid>`, `ln:<lid>` (name), `lo:<lid>` (its keys in order), `m:<lid>:<key>`, `lists` (the lists' order); `p:<key>`; `s:<key>`; `c:<key>`;
  - kept on the TV, never sent: a favourite's `missingSince` and `src`, a recent channel's catalog `item` (an apply finds new ones through `itemOf`; a channel it can't find waits);
  - recent never tombstones (channels leave by the cap).
  - **ADR-018 §G** has a "Settled in step 80d1" list (line 114).
  - **Tests:** `packages/data/src/sync-sections.test.ts` (33). Two fast-check properties: the round trip, and idempotence (it also checks an apply sends back no more than the household's live entries). **Mutation:** 43/43 (`artifacts/mut-80d1.md`, `artifacts/mutate80d1.py`).
  - **`packages/data` gained `fast-check` ^4.10.2** as a dev dependency.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d2** (lineup, settings, parental, sources, and the id map).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3810-3844:** 80d's shared rules, 80d1's tick with "For 80d2" and "For 80d3", then 80d2's and 80d3's text.
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`:
   - §A's table (line 23: what each section holds);
   - §B's source identity (around line 50);
   - §F (line 83);
   - §G's "Settled in step 80d1" (lines 114-120).
3. **`packages/data/src/sync-sections.ts` lines 1-195:** the header, the types, `SECTION_LAYOUTS`, the key helpers, `representable` and the two entry points. Read one section's pair as a model, e.g. watch (lines 376-437). Skip the rest.
4. **For the work itself, only as needed:**
   - lineup's types: `channel-edits.ts` lines 15-35 (`ChannelEdit`), `favourite-lists.ts` lines 28-29 and 86-125 (`GroupRef`, `groupId`, `hiddenGroupsOf`, `groupOrderOf`), `epg-overrides.ts` lines 1-30 (`EpgPin {epgSrc, channel}`), and `epg-sources.ts` lines 41-75 and 107-125 (`UserGuide`, `GuideWithoutLink`, `epgOffsetsOf`). A guide ref is `u~<id>` for a user guide, or `<src>:xmltv` / `<src>:tvg<n>` for a source's own;
   - settings: `follows.ts` lines 20-45 (`Follow {text, remind?}`, `MAX_FOLLOWS` 10), `prayer.ts` lines 37-100 and 173-235, and `hijri.ts` lines 20-60;
   - parental: `parental.ts` lines 18-60 (`ParentalDoc {salt?, hash?, adult?, groups?: GroupLock[]}`);
   - sources: `profile.ts` lines 84-112 (`SourceRecord`, `SourceWithoutLogin`) and the `backupLogins` field (line ~315); `packages/crypto/src/sync.ts` lines 1-35 (the identity text and `sourceSid`, `guideSid`, `newListId`; `SYNC_ID_CHARS` 22);
   - `packages/protocol/src/sync-limits.ts`: `SYNC_SECTIONS`, `SYNC_DOC_VERSION`, `SYNC_KEEP_DAYS`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -3` shows this handover's commit, then `f3e2081` (the tick) and `ac242df` (the work), all pushed;
   - `origin/main` is `68c303f`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 80d2** in `sync-sections.ts` (a sibling module only if the file passes about 900 lines). Size it first: four sections plus the id map may be more than a leg. If so, write a split into RELAY.md before building. Suggested: 80d2a for lineup, settings and parental; 80d2b for sources and `syncIds`.
   - Extend `SectionName`, `SECTION_LAYOUTS` and `representable` for each new kind.
   - Rewrite guide refs and group refs. A ref of an unmapped source stays local and keeps its place (`withKept`).
   - `sourceIdentity(source)` (ADR-018 §B: Xtream `base` lower-cased scheme and host, port and path as given, `\n`, user; M3U the whole link; a file `file\n<name>`). `syncIds(...)` takes the HMACs as functions (data stays crypto-free in this module).
   - A source without its login matches a household `sources` entry by type, server and name. Logins and links go only while `backupLogins` isn't `false`. A file source is never added elsewhere. Adding a source from another TV is 80f's.
   - Keep both properties (round trip and idempotence) over every section. Soak them once at 10,000 runs.
   - Write the mutation list first.
   - Gates: the full suite, typecheck, lint, rights-names. Run `build:tv` only if a TV bundle imports the module.
   - Then the PR routine. Tick and log as usual.
3. **If that finishes and the leg is still light,** go on. Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `f3e2081` (the tick) and `ac242df` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `68c303f` (PR #344). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80d1.md`, `mutate80d1.py` and `mutate80d1-out/`, plus 80c's and 80b2's files.
- **Nothing is running.**

## Verified vs not
- **Verified at `ac242df`:**
  - the full suite (509 files, 14,840 tests), typecheck, lint, rights-names;
  - mutation 43/43, and the properties soaked once at 10,000 runs each;
  - CI 10/10 on PR #344;
  - query worker 117.8 of 150 KB (`test/query-worker-bundle.test.ts`, unchanged by 80d1).
- **Not run this leg:** `build:tv`, `verify:engines`, `test:web` and `e2e:web` (no TV or web code changed; CI ran its jobs).
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is next due at leg 325, only if the TV answers by itself.

## Gotchas and lessons
**This leg (322):**
- **Round-trip property first.** `applySection(p, docOf(sectionValues(p)))` must equal `p`. It found two ordering bugs: this TV's lid-less lists, and its unsendable members, moved behind the household's. Fixed by `withKept`. Idempotence: apply twice equals apply once (ids included). Memory `iptv-data-layer-test-gotchas`, leg 322.
- **`packages/data` had no fast-check;** it does now. A new dev dependency: edit package.json, then `pnpm install --offline` (3 lockfile lines).
- **A guard no test can reach survives mutation.** `end < 3` in `swapSource` needed a map holding `''` and `s` to show. Either test it with a contrived map, or delete it.
- **Worker-friendly code in sync-sections:**
  - no `.split(`, `Map`, `Set` or `new RegExp`, and no `parseContentKey` (its JSON.stringify brings a polyfill): keys are cut with `indexOf` and `slice`;
  - own-property reads (`own`, `put`, `Object.create(null)` tables), so `constructor` and `__proto__` ids are safe;
  - object spread of the profile is fine (profile.ts already uses it in the workers).
- **For 80d3:** decide where the diff runs only after measuring the query worker (117.8/150 KB) with sync-sections plus `stampAfter` in it. If it doesn't fit, a fallback that keeps the edit's time: the write's transaction records the sections touched and the time, and the sync worker diffs later, stamping with that time.
- **For 80f:** apply `fav` before `recent` (recent reads the lists' ids fav adds). An apply must re-read the profile in its own transaction (an edit can land between the merge and the apply).

**Still true from earlier legs** (full lists: `git show fee3be7:HANDOVER.md`, `git show 4bbac5c:HANDOVER.md`, `git show 4889bbb:HANDOVER.md`):
- **fast-check takes a new seed every run:** soak new properties once (a temporary `*-soak.test.ts` with `numRuns` ×20 to ×100, `-t properties`, then delete it).
- **`noUncheckedIndexedAccess`:** write `for…of` and own-property lookups in packages from the start; run `npx tsc --noEmit -p packages/<pkg>/tsconfig.json` right after the first green test run.
- **Source ids are each TV's own** (`s1`…). Anything that crosses TVs maps them to household ids (ADR-018 §F).
- **For 80e** (from 80b2 and 80c):
  - a 401 means the seat is gone (forget the sync state);
  - `conflict` with `rev` 0 means the slot was swept (push on base 0);
  - 413 means the push is refused whole;
  - `clampStamps` before the merge, `pruneTombstones` before the push;
  - check `v` before `mergeSection`.
- **Never import `playwright.web.config.ts` in a unit test:** its `web-db` import throws in CI's unit job.
- **Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.**
- **`toMatchObject({ problems: {} })` matches any object;** use `toEqual`.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete its rows first.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **Mutation:**
  - write the list first, with a passing control per page; run pages of about 15 in the foreground (about 2 s a mutant here);
  - check each kill's assertion (`artifacts/mutate80d1-out/*.txt`, the `×` lines);
  - strip ANSI codes before matching `×` or `FAIL`;
  - a new file shows no `git diff`: check that the source was restored by running its tests green after the run;
  - a quoted `-g` under `cmd /c` finds no tests (a fake kill), and a reaped run leaves its mutant in place.
- **Editing:**
  - use Edit and Write only (never a heredoc or inline script to change a file);
  - commit messages go through `git commit -F` (a job-tmp file or `- <<'EOF'`);
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - a data-only PR still runs all 10 checks (about 21 minutes this leg);
  - poll in bounded loops. `poll.sh <pr> <tries>` lived in the job tmp, so write it again: `gh pr checks <pr> --repo Omarmarei/Lablo --json bucket --jq '[.[].bucket] | group_by(.) | map("\(.[0])=\(length)") | join(" ")'` every 20 s while the output has `pending`;
  - `rerun --failed` works only after the whole run ends.
- **The secrets scan's LAN-address hit** (192.168.1.x, in an old handover's note) is already on main (`git log origin/main -S"<value>"`): no new exposure.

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
