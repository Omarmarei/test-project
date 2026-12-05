# Lablo IPTV: relay leg 324 opening prompt (written by leg 323, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-322** did every step up to 80d1 (sync's `fav`, `watch`, `recent` sections). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 323 (this one):**
  - **80d2 is split** into 80d2a and 80d2b (RELAY.md lines 3835-3852).
  - **80d2a is done: PR #345, merged as `735d15f`** (10/10 on the first run). It is ticked, with "For 80d2b" notes (lines 3841-3850).
- **What 80d2a added** to `packages/data/src/sync-sections.ts` (now 893 lines, still imported by nothing):
  - `lineup` (lines 620-798): `e:<key>` a channel edit (`missingSince`, `src` stay on the TV), `h:<sid>:<name>` a hidden group, `o:<key>` an EPG pin with its guide ref rewritten; the registers `groupOrder` (`<sid>:<name>` strings) and `cleanNames`. A channel number two edits hold goes to the edit changed last (lesser household id at a tie), the same on every TV; this TV's unsendable edits yield theirs;
  - `settings` (lines 799-845): `w:<text lower-cased>` a follow (its "Remind me of all" stays on the TV); the registers `prayer`, `hijri`, `prayerOff`;
  - `parental` (lines 846-893): the registers `pin` and `adult`, each group's choice an item `g:<sid>:<kind>:<name>` (not ADR §A's one register: a lock for a source this TV lacks would be lost);
  - `householdGuide` / `localGuide` (lines 186-209): `u~<guide>` through `ids.guides`, `<src>:xmltv` / `<src>:tvg<n>` through `ids.sources`, `''` stays `''`;
  - `representable(section, id, ids, item?)` (line 223): with the item's fields, a pin's guide and a show's episode must map too;
  - `sectionValues(profile, section, ids, base?)` (line 256): order registers (`groupOrder`, fav's `lists` and `lo:<lid>`) keep the base's entries this TV can't map, each after the entry it followed (`withPending`, line 284), so an apply never reads as an edit;
  - ADR-018 §A's parental row and §G "Settled in step 80d2a" (line 121); omar-checklist §2 gained two reversible calls.
- **Tests:** `sync-sections.test.ts` 62 (1,039 lines; properties from line 822). There are three fast-check properties: round trip, idempotence, and "after an apply, the values with the doc as base equal the doc's own wherever this TV can hold it". The generator has two id maps: `IDS` (this TV) and `OTHER` (another TV, which lacks a source this TV has and has one this TV lacks). Mutation 58/58 (`artifacts/mut-80d2a.md`, `artifacts/mutate80d2a.py`).
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.
- **Next: step 80d2b** (the `sources` section and the id map).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3810-3860:** 80d's shared rules, 80d2's text, 80d2a's tick and its "For 80d2b" notes, 80d2b's and 80d3's text.
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`:
   - §A's table (line 23);
   - §B's source identity (around line 50);
   - §F (line 83: what a source's entry carries, logins only while "Include logins and links" is on, a source without its login matched by type, server and name, a file source never added elsewhere);
   - §G's "Settled in step 80d1" and "Settled in step 80d2a" (lines 114-132).
3. **`packages/data/src/sync-sections.ts`:**
   - lines 1-300: the header, the types, `SECTION_LAYOUTS`, the helpers, `representable`, the entry points, `withPending`, `liveItems`;
   - one section as a model: lineup's `lineupValues` and `applyLineup` (lines 639-798) show refs, `withKept` and pending items.
4. **For the work itself:**
   - `profile.ts` lines 84-112: `SourceRecord`, `SourceWithoutLogin` (Xtream `base`, M3U `origin`), `m3u-file`;
   - `profile.ts` line 320: `backupLogins?: false`;
   - `profile.ts` lines 222-235: `guides`, `epgOffsets`;
   - `epg-sources.ts` lines 50-75 (`UserGuide`, `GuideWithoutLink`) and 107-125 (`isEpgOffset`, `epgOffsetsOf`);
   - `logins.ts` lines 47-137 (`linkOrigin`, `withoutLogins`: how the backup strips logins and links);
   - `packages/crypto/src/sync.ts` lines 1-95 (`sourceSid`, `guideSid`, `newListId`, `SYNC_ID_CHARS` 22). Data stays crypto-free: `syncIds` takes the HMACs as functions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files;
   - `log --oneline -5` shows this handover's commits (`docs: leg 323 handover…`, three of them), then `8e0ec1c` (the tick) and `27f5180` (the work), all pushed;
   - `origin/main` is `735d15f`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 80d2b.**
   - **Where:** a sibling module, since `sync-sections.ts` is at 893 lines. Suggested: `sync-sources.ts` for `sourceIdentity` and `syncIds`, with the `sources` section's values and apply where they fit best. Move the shared helpers to a small internal module if both need them, and keep sync-sections' public API.
   - **Wire it in:** add `sources` to `SectionName`, `SECTION_LAYOUTS`, `representable` and both dispatches.
   - **`sources` holds** `sources`, `guides` and `epgOffsets`:
     - items by sync id: a source `<sid>`, a guide `<guide sid>`;
     - `epgOffsets` keys are guide refs: rewrite them with `householdGuide` / `localGuide`. An offset of a guide this TV lacks stays local here and is pending the other way (like a pin's guide).
   - **What an entry carries:** type, name, server (Xtream `base`; M3U origin via `linkOrigin`), plus the login or link only while `backupLogins !== false`.
   - **Applying:** a source without its login matches a household entry by type, server and name. Adding a source from another TV is 80f's, so 80d2b's apply only maps and updates sources this TV has. A file source is never added elsewhere.
   - **`sourceIdentity(source)`** (ADR §B):
     - Xtream: `base` with the scheme and host lower-cased and the port and path as given, then `\n`, then the user;
     - M3U: the whole link;
     - a file: `file\n<name>`.
   - **`syncIds(...)`:** this TV's ids to the household's, with the HMACs passed in. A list gets a random `lid` (passed in too). Record the merge's `joined`.
   - **Size it first.** If it's more than one leg, write a split into RELAY.md before building.
   - **Tests:**
     - keep the three properties over all seven sections (extend `profileArb` with sources, guides and offsets; `OTHER` already lacks a source each way);
     - soak them once at 10,000 runs (temporary `*-soak.test.ts` copy, `-t properties`, then delete it);
     - write the mutation list first.
   - **Gates:** the full suite, typecheck, lint, rights-names. Run `build:tv` only if a TV bundle imports the module.
   - Then the PR routine. Tick and log as usual.
3. **If that finishes and the leg is still light,** go on to 80d3. Otherwise hand over.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's three commits on `8e0ec1c` (the tick) and `27f5180` (the work), all pushed.
  - The branch lacks main's merge commits; that is harmless. **Don't rebase.**
- **origin/main** is `735d15f` (PR #345). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` may be up; the development database `lablo` has the `SyncSlot` migration. **Nothing is in production.**
- **Gitignored but present:**
  - `apps/web/.next`: built at `9eb9296`'s sources;
  - `dist/`: built at `0984256` (no TV source changed since);
  - `artifacts/`: `mut-80d2a.md`, `mutate80d2a.py`, `mutate80d2a-out/`, plus 80d1's, 80c's and 80b2's files.
- **Nothing is running.**

## Verified vs not
- **Verified at `27f5180`:**
  - the full suite (509 files, 14,869 tests), typecheck, lint, rights-names;
  - mutation 58/58;
  - the three properties soaked once at 10,000 runs each;
  - CI 10/10 on PR #345.
- **Not run this leg:** `build:tv`, `verify:engines`, `test:web` and `e2e:web` (no TV or web code changed; CI ran its jobs). The query worker's size (117.8 of 150 KB) is unchanged, since nothing imports sync-sections yet.
- **Migrations and deploys:** none this leg. `20261205090000_sync_slot` is still on the development database only. Definition of Done items 3-4 are N/A until step 34.
- **The Samsung smoke** is due at leg 325, only if the TV answers by itself.

## Gotchas and lessons
**This leg (323):**
- **The third property is 80d3's safety net.** After an apply, `sectionValues(profile, s, ids, doc)` must equal the doc's content wherever `representable(s, id, ids, fields)` holds. It needs the other TV generated with its own id map, or pending entries never occur. Two traps it guards:
  - a register holding refs (an order) loses what this TV can't map at an apply, and the next push would erase it for every TV: `withPending` puts it back;
  - a ref inside an item's fields (a pin's guide, a show's episode, and for 80d2b an offset's guide) must make the item pending.
  - Memory `iptv-data-layer-test-gotchas`, leg 323.
- **Keep the other TV's data realistic:** a recent channel's list must be one of its own lists (the test's `sent(q)`). Otherwise the property flags a case that can't happen.
- **`toEqual` ignores keys whose value is `undefined`.** A mutant that kept an extra change-less edit survived a `Record<key, number>` tally. Assert an ordered array of `[key, field…]` tuples instead.
- **A `gh pr checks` poll can answer "error connecting to api.github.com".** Leg 323's poll script stopped on it (it waited only while the output had `pending`). Make the loop continue unless the output starts with a bucket (`case "$out" in *pending*|""|error*|*connecting*) wait ;; esac`); CI itself wasn't affected.

**Still true from earlier legs** (full lists: `git show 55079c1:HANDOVER.md`, `git show fee3be7:HANDOVER.md`, `git show 4bbac5c:HANDOVER.md`):
- **Worker-friendly code in sync-sections:**
  - no `.split(`, `Map`, `Set`, `new RegExp` or `parseContentKey`: cut keys with `indexOf` and `slice`;
  - own-property reads (`own`, `put`, `Object.create(null)` tables);
  - object spread of the profile is fine.
- **For 80d3:** measure the query worker (117.8/150 KB) with sync-sections plus `stampAfter` before deciding where the diff runs. Registers need no `representable`: a register absent from the values counts as unchanged.
- **For 80f:**
  - apply `fav` before `recent` (recent reads the lists' ids fav adds);
  - an apply re-reads the profile in its own transaction.
- **fast-check takes a new seed every run:** soak new properties once.
- **`noUncheckedIndexedAccess`:** write `for…of` and own-property lookups in packages; run `npx tsc --noEmit -p packages/<pkg>/tsconfig.json` right after the first green test run.
- **Source ids are each TV's own** (`s1`…). Anything that crosses TVs maps them (ADR-018 §F).
- **For 80e:**
  - a 401 means the seat is gone;
  - `conflict` with `rev` 0 means the slot was swept;
  - 413 means the whole push is refused;
  - `clampStamps` before the merge, `pruneTombstones` before the push;
  - check `v` before `mergeSection`.
- **Never import `playwright.web.config.ts` in a unit test.** Never edit `apps/relay/wrangler.e2e.json`, TV sources or web sources while an e2e runs.
- **Test credentials live in the mock fixture only** (CLAUDE.md).
- **A new table with a FK to `Household`:** every web test file that wipes `Household` must delete its rows first.
- **`.github/scripts/changes.mjs` is SHARED:** a PR that touches it runs every CI job.
- **The next API-only e2e front block is 10.238.x.**
- **Mutation:**
  - write the list first, with a passing control per page; run pages of about 15 in the foreground (about 2 s a mutant);
  - check each kill's assertion (`artifacts/mutate*-out/*.txt`);
  - a reaped run leaves its mutant in place: check the source with `grep -c "A control"` and a green run.
- **Editing:**
  - use Edit and Write only (never a heredoc or inline script to change a file);
  - commit messages go through `git commit -F` (a job-tmp file or `- <<'EOF'`);
  - use absolute paths;
  - Python needs `-I -X utf8`;
  - foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - a data-only PR still runs all 10 checks (about 20-30 minutes);
  - poll in bounded loops. The poll script lived in the job tmp, so write it again: `gh pr checks <pr> --repo Omarmarei/Lablo --json bucket --jq '[.[].bucket] | group_by(.) | map("\(.[0])=\(length)") | join(" ")'` every 20 s until the output has no `pending` AND reads as buckets (`pass=…`). An error line ("error connecting to api.github.com") or an empty answer is no result: keep polling (leg 323's poll stopped on one);
  - `rerun --failed` works only after the whole run ends.
- **The secrets scan's only hit** is 192.168.1.x, in an old handover's note. It is already on main (`git log origin/main -S"<value>"`): no new exposure.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks (6 for docs only; `skipping` counts);
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no personal data; no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis); no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is due at leg 325, only if the TV answers by itself (memories `iptv-samsung-tv`, `iptv-tv-autonomous-muted`).

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added two reversible calls to §2's "80" list:
- a follow's "Remind me of all" stays on each TV;
- a channel number two TVs gave at once goes to the channel changed last.

Still waiting:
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
