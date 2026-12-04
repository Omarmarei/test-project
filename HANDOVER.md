# Lablo IPTV: relay leg 314 opening prompt (written by leg 313, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-312** did every step up to 79d2 (PR #335, merged as `af831eb`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 313 (this one):** 79d3's units and phone view, committed and green. The e2e, mutation, docs and PR are left.
  - `9bcd7a3`, **the units** (tests first, each red on the old code):
    - **protocol:** `add {n, payload}` (the pairing payload v1 without `m3u-file`) and `added {re, status, pin?}`;
    - **data:** `RelayService.answer` cuts only `results`/`lineup`;
    - **TV:** remote.js's new `apps/tv/src/remote/helper-add.ts`, routed by `helper-requests.ts`; the companion refuses a QR phone's `add`;
    - **phone:** `PHONE_ADD_TIMEOUT_MS` = 5 min; state's `add` tab (`RemoteAdd`, `EMPTY_ADD`, `addAfter`); the controller's `add(type, values)`.
  - `edfc94b`, **the view:** `apps/web/src/remote/HelperAdd.tsx`, the third tab "Add a source" in `HelperTvs.tsx`, RemotePage's `tvsActs.add`, words `helper.tabAdd` and `helper.add.*` in en and ar.
  - `7f47bdb`: RELAY.md's "Partial in leg 313" note and log row 313.
  - **main.js is unchanged** at 496.9 of 500 KB (Tizen). remote.js reaches Settings' `addSource` and `sourceAdded` through main's existing `settings: () => settingsOptions` getter. remote.js is 30.3 KB; the relay worker is 126.5 of 150.
- **Next:** finish 79d3: the e2e, mutation, docs, gates and the PR.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3733-3747:** the 79d3 line and its "Partial in leg 313" note. Its "Left, in order" list is your plan.
2. **RELAY.md line 3677:** 79d's e2e line. Read only its "79d3 an M3U link…" clause.
3. **The e2e to copy:** `e2e/phone-remote-api.spec.ts:2395-2506`, the 79d2 test "the helper's settings (step 79d2)". It shows the helper's connect, the tabs, `fits()` and the joins per locale.
4. **What you'll drive:**
   - `apps/web/src/remote/HelperAdd.tsx`. Test ids:
     - `add-type-xtream` and `add-type-m3u`;
     - the fields `add-server`, `add-username`, `add-password`, `add-playlist`, `add-epg`, `add-name`;
     - `add-form`, `add-send`;
     - `add-status`, whose `data-end` is `adding`, an end, or empty.
   - The tab is `tab-add`.
5. **Mock provider:** how earlier e2e add an M3U link or an Xtream login (grep `e2e/` for `playlist` and `m3u` in the pairing specs), and memory `iptv-mock-provider-gotchas` (Host-header URLs, per-test catalogs, one-connection accounts).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows `7f47bdb`, `edfc94b`, `9bcd7a3`, `5574bdb`, all pushed.
   - `origin/main` is `af831eb`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The e2e:**
   - Run `pnpm build:web` first, because `.next` is from `c02fa19`'s sources.
   - Put the new test after 79d2's, ending near `:2506`. **Its title needs "(step 79"** for the `tv-helpers` project. Run it in en and ar, with at most four joins a locale.
   - From `/h`'s "Add a source", an M3U link from the mock provider lands in the TV's Sources and the rail, while the TV shows nothing but the mark.
   - A wrong Xtream login shows `done.auth_failed`'s words.
   - Check `fits()` at 412 and 320 px on the tab. The tab row now has three tabs, so check that "Add a source" / "إضافة مصدر" fit at 320 px.
   - The 79c2, 79d1 and 79d2 e2e check the helper's tabs: update their "two tabs" lines to three.
   - Then count the busiest fixed minute of joins (memory `iptv-relay-workerd-gotchas`, leg 312). Move `artifacts/relay-e2e-wrangler.log` aside first.
3. **Mutation** (`artifacts/mutate79d3.py`): write the list first, as in the note's item 2, with a passing control per group.
4. **Docs:** ADR-017 and architecture.md "Built in step 79d3". Get the sizes from `pnpm build:tv`.
5. **Gates:** the full `pnpm test`, typecheck, lint, rights-names. Then the PR routine below. Then tick 79d3 and add the merge to log row 313/314.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - commits: `7f47bdb`, `edfc94b`, `9bcd7a3`, `5574bdb`, `6daed6d`, `c02fa19`, …; all pushed.
  - The branch lacks main's merge commits (`2cda718`, `af831eb`). That is harmless; **don't rebase.**
- **origin/main** is `af831eb`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` at `20261204120000_household_seat_removals` (unchanged). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma`;
  - `apps/web/.next` (built from `c02fa19`'s sources: **stale**, rebuild before the e2e);
  - `dist/` (`pnpm build:tv` at `9bcd7a3`'s sources);
  - `artifacts/`: `build-313a.log`, plus leg 312's logs and scripts.
- **Nothing is running.**

## Verified vs not
- **Verified on `edfc94b`:**
  - the touched suites: protocol, data's relay-service, apps/tv's remote/ and lazy/, all of apps/web/test, relay-bodies;
  - the full typecheck, lint on the changed files, rights-names;
  - `pnpm build:tv` sizes on `9bcd7a3`.
- **Not yet:** the full `pnpm test`, `pnpm build:web`, any e2e of the add, mutation, docs, CI.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (313):**
- **remote.js can read any `SettingsOptions` field with zero main.js bytes** through main's `settings: () => settingsOptions` getter. Only widen the types in `remote.ts` and `helper-requests.ts` (memory `iptv-tv-bundle-polyfills`, leg 313).
- **The loader has no overall time limit.** Only a panel's login is bounded (`PANEL_LOGIN_MS`, 10 s), so the phone's add waits a chosen 5 minutes. Past that it says "Still adding on your TV" (`long`). The TV answers once, at the load's end, with `pin` from `askPin`.
- **Sources › Add has no licence-lock check**, so the helper's add has none either. The lineup and search do check it.
- **The controller test's `setup` takes `extra.timers`.** A test can hold the timers and fire the one with `ms === PHONE_ADD_TIMEOUT_MS`.
- **`.phone__tabs` is three columns by default.** The `--2` class is no longer used on `/h`; the CSS rule is still there.

**Still true from earlier legs** (full lists: `git show 6daed6d:HANDOVER.md`, `git show a275372:HANDOVER.md`):
- **Relay join limits:**
  - The relay's join limiter counts fixed epoch minutes, so count those, not only `joins.py`'s sliding 60 s.
  - A new helper e2e needs "(step 79" in its title.
- **A reaped e2e mutation run leaves its mutant in place:** `git restore` the file, then go on in the foreground.
- **Never push to an open PR's branch after its CI has run on a private repo.** The push reruns CI, and a private repo's jobs are refused for billing.
- **A new remote.js option must also be forwarded** by `createRemoteFileHost` (`apps/tv/src/lazy/remote-file.ts`).
- **Phone layout:**
  - `phoneFits` wants 48 px buttons, so use `aria-pressed` buttons, not radios.
  - The TV's `<html lang>` keeps the region (`ar-US`): match `^ar-`.
- **On a TV with a parental PIN, "Allow" asks the PIN first.**
- **Editing:**
  - use Edit and Write only, or a Python patch script with `newline=""`;
  - commit messages go through `git commit -F - <<'EOF'`;
  - use absolute paths;
  - in Write/Edit, a backslash-u escape may turn into the raw character, so use `String.fromCharCode`.
- **e2e:web:**
  - never edit sources while e2e runs;
  - run relay specs with `--workers=2`, by `file:line` (grep the line first), after `pnpm build:web`.
- **Mutation:** write the list first; check each kill's assertion; run `pnpm build:web` after web mutants.
- **CI:**
  - caps: web 15 min, e2e throttled 15, e2e 1/2 and 2/2 25 each;
  - `rerun --failed` works only after the whole run ends.
- **Shell:** foreground `sleep` is refused (`timeout N tail -f /dev/null`); Python needs `-X utf8`; there is no `jq`; never run a bare `git stash`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
- **PR routine:**
  1. run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`);
  2. flip public with the exact command alone in its Bash call, then wait 25 s;
  3. push, then `gh pr create`;
  4. wait 30 s, then confirm 10 checks;
  5. merge on green (merge commit, branch kept);
  6. flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets; no addresses except TEST-NET and 2001:db8::; no personal data; no rights-holder names; no vendor SDKs or their test keys. Never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TVs:** the Samsung smoke runs every 5th leg (**next: 315**), only when the TV answers by itself. 79f is `[needs TV]`.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new from this leg. 79d3 used two defaults he may want otherwise; add them to its §2 "79d" calls when you write the docs:
- the phone's add waits **5 minutes**;
- the helper's form has **one guide link**, as the TV's own form does; the pairing page has four.

Still waiting: §2's "79d" calls and the earlier ones, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
