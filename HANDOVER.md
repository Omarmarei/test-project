# Lablo IPTV: relay leg 359 opening prompt (written by leg 358, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-357** did every step up to 81f (merged as PR #372, `3c4ffb8`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 358 (this one): 81g refined and split in four; 81g1 and 81g2 built and committed.** They are pushed on the relay branch, but no PR yet: their PR goes with 81g4's.
  - **81g1** (`6c83f0a`): a backup with "Include logins and links" off now strips viewers 2-5's `data.channels` too (`viewerWithoutLogins` in `packages/data/src/logins.ts`).
  - **81g2** (`6d46958`): the sync merge's **scopes** (`packages/core/src/sync-merge.ts`). An id `<kind>:<scope>/<rest>` is that scope's when the layout has `scoped`; a scope is 1-16 of `[a-z0-9]` (a viewer id), with no `:` before its `/`.
    - Its items count against the scoped caps, each scope apart.
    - Its lists join by name only within the scope, and the base's default list counts per scope.
    - `SECTION_LAYOUTS` (sync-sections.ts) gives fav, watch and recent `VIEWER_CAPS` as scoped caps. The other sections have no scopes, because settings' followed texts may hold `/`.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked. The next Samsung smoke is due at leg 360.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4215-4231:** 81g's refinement and the split. 81g3 is line 4230.
2. `packages/data/src/sync-sections.ts`:
   - the header (lines 1-45: the ids per section);
   - `SECTION_LAYOUTS` (about line 92);
   - `representable`, `sectionValues`, `applySection` (about lines 150-210);
   - then `favValues`/`applyFav`, `watchValues`/`applyWatch`, `recentValues`/`applyRecent` as you change them.
3. `packages/data/src/sync-sources.ts` lines 105-170 (`syncIds`: `lists`, `joined`).
4. `packages/data/src/sync-state.ts`:
   - line 279 and line 361 (the `representable` calls);
   - lines 400-440 (`SECTION_FIELDS`, which needs `viewers` for fav, watch and recent).
5. `packages/data/src/sync-run.ts` lines 25-40, 170-185 and 270-300 (`syncIds` and `applySection` in a run).
6. `packages/data/src/viewers.ts` lines 230-260 (`viewersOf`, `readViewer`) and 435-472 (`asViewer`, `fromViewer`).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -4` shows this handover's commit, `6d46958` (81g2), `6c83f0a` (81g1), `5cddf0f`.
   - `origin/main` is still `3c4ffb8`. The relay branch is pushed. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 81g3 (viewers' items in fav, watch and recent).** RELAY line 4230 has the done-when. The design, from the refinement:
   - **The prefix goes right after the kind:**
     - fav: `f:<vid>/<key>`, `l:<vid>/<lid>`, `m:<vid>/<lid>:<key>`, `ln:`/`lo:<vid>/<lid>`, and the lists' order `lists:<vid>/`. That order's **value holds scoped gids** (`<vid>/<lid>`).
     - watch and recent: `p:`, `s:`, `c:<vid>/<key>`.
     - The main viewer's ids don't change.
   - **Values:** main's, as today, plus for each viewer 2-5 `sectionValues(asViewer(doc, vid), section, idsFor(vid), its scoped part of the base, unscoped)`, then scoped.
   - **Apply:** split the household doc by scope. Main's part applies as today. Each viewer's part, unscoped, applies to `asViewer(doc, vid)`, and the result goes back through `fromViewer`.
   - **Per-viewer list ids:** `ids.lists` keys a viewer's list as `<vid>/<local id>`, because a viewer's local list ids may equal main's. `syncIds` makes lids for every viewer's lists. The merge's `joined` comes back scoped (`<vid>/<lid>` → `<vid>/<lid>`).
   - **A viewer this TV doesn't have:** `representable` is false, so its items stay pending (kept in the base, never tombstoned).
   - **`data.prefs` never syncs:** the main viewer's player choices are each TV's, so a viewer's are too.
   - **Measure `build:tv` after it.** The sync worker is at **145.6 of 150 KB**. If 81g3 + 81g4 can't fit, that's a decision for Omar (raise the worker budget, or cut something), never a silent budget edit. End the leg needs-you with options.
3. **Then 81g4:** the `viewers` section (RELAY 4226's bullet), the e2e in en and ar with two TVs, mutation with its list written first, and **one PR for 81g1-81g4** under the PR routine.
4. **After 81g:** 81h is `[needs TV]` (option C: leave it unticked). Then Phase 18 (RELAY, grep `### Phase 18`).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `6d46958` (81g2), `6c83f0a` (81g1), `5cddf0f`, `4d4853e`, `3c4ffb8` (= origin/main).
  - Nothing uncommitted.
- **origin/main** is `3c4ffb8`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Gitignored but present:**
  - `dist/`, built at 81g2's code;
  - `artifacts/mutate81f.py` and its `-out/` (a runner template: copy it for 81g's mutation in 81g4).
- **Nothing is running.** Nothing is in production.

## Verified vs not
- **Verified locally:**
  - 81g1 and 81g2: the full suite (15,409 passed), typecheck, lint on the changed files, `build:tv` with every budget ok, rights-names.
  - 81g2's tests: 5 examples and 2 property tests (scoped caps, orphans, joins per scope; default lists made apart in two scopes end one per scope), plus scoped ids in the idempotence property.
- **Not yet:**
  - CI for 81g1 and 81g2 (their PR goes with 81g4's);
  - mutation for 81g (planned in 81g4);
  - anything on a real TV (option C).
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (358):**
- **The merge caps and joins by kind, for the whole section.** That's why viewers' items needed scopes (81g2). A scoped id only counts as scoped in a layout with `scoped`. Never give `scoped` to `settings` (`w:ac/dc` would read as scope `ac`).
- **Lids are base64url** (`newListId` in packages/crypto/src/sync.ts) and content keys start `<letter>:`, so neither can look scoped.
- **The idempotence property's `docArb` now draws scoped ids too.** A merge change that breaks the fixed point with scopes shows up there.
- **Sizes after 81g2** (memory `iptv-tv-bundle-polyfills`): **sync worker 145.6** (4.4 KB left), backup 127.5, query 142.5, main.js 496.9 (unchanged), startup.js 27.0.
- **Don't `cd` in Bash.** This leg did once by mistake; the session's folder moved to `packages/data/src` in the worktree. Harmless, but keep to absolute paths.

**Still true from earlier legs** (full lists: `git show 5cddf0f:HANDOVER.md`, `git show 9b6fb21:HANDOVER.md`):
- **A field added to `ViewerData` must also be read in `dataOf`** (viewers.ts). Otherwise `eachViewer` drops it.
- **An e2e seed with a value set hides the "nothing set" path.** Seed one viewer with none.
- **Overlapping the next step with CI works** (memory `iptv-relay-overlap-ci`).
- **CI flakes** (memory `iptv-ci-media-ffmpeg-apt`): `sync-tvs-api.spec.ts:511`, text-fit at XX:59, `telemetry.spec.ts:423`. Each passed on `gh run rerun <run> --failed` once the run had ended.
- **`lockState()` waits for every catalog.** Never read it before the first paint; `profile()` is cheap and carries `kids`. `LockState.kids` and `LoadedProfile.kids` are optional: read them as `=== true`.
- **Pages under `apps/tv/src/startup/` never import `apps/tv/src/settings/*`.**
- **Mutation:** check each kill's assertion; e2e mutants run the whole spec; never edit sources while e2e or mutation runs.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Never run prettier.**
- **Load flakes:** `test/tv-data-engine-extras.test.ts`, `relay-check.test.ts`.
- **CI:**
  - A TV PR shows 10 checks and takes about 20 min.
  - Poll with a job-tmp `poll.sh` in the background (60 s rounds; done when 6+ checks and none pending). There's no `jq` or `rev` on this PC.
  - Artifacts upload on failure only, kept 3 days.
- **Editing:** Edit and Write only. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused.
- **No real names in tests** (Quill, Zed, Kid, نجم). Write no home-LAN addresses.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again (leg 357's copy: `C:/Users/Omarm/.claude/jobs/b498b2ae/tmp/scan.sh`, with `poll.sh` beside it). It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait about 25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** 79f, 80i and 81h wait (option C). Samsung smoke every 5th leg, only if the TV answers by itself.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. One may come: the sync worker's 150 KB budget, if 81g3 + 81g4 don't fit in 4.4 KB. Still waiting:
- §2's calls;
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
