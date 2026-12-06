# Lablo IPTV: relay leg 349 opening prompt (written by leg 348, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-347** did every step up to 81c1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 348 (this one): 81c2 partial, committed as `b190f4c` on the relay branch and pushed. No PR yet.** The context check came while the e2e ran, so the leg stopped mid-step.
  - **Built (all green locally):** the "Who's watching?" picker in startup.js.
    - Engine: `viewer()` and `setViewer(id, pin?)` in `apps/tv/src/data/engine.ts` (beside `unlock`/`checkPin`).
    - `apps/tv/src/startup/who.ts` (`createWho`): tiles from `viewersOf`; the focus on the stored viewer once `viewer()` answers (nothing taken before: `ready`); a pick on the stored viewer ends at once; another calls `setViewer(id)`: `ok` reads `profile()` again, `pin` opens the picker's own `createParental` pad whose `checkPin` is `setViewer(asked, pin)` (`wrong`/`wait` stay on the pad, anything else goes on and reads the profile again), `no-viewer` or a failure starts as stored. Back starts as stored (ignored while `busy`). Fewer than 2 readable viewers: `done` at once.
    - `apps/tv/src/startup/WhoApp.tsx` (`WhoApp`, `WhoView`, `viewerMark`) and `who.css`. An unnamed viewer's circle shows its place number (not "V" for every "Viewer n"); a named one its first letter in capitals.
    - The 8 viewer colours are `--color-viewer-0..7` in `packages/ui/src/styles/tokens.css` (dark letter at 4.5:1, `test/ui-tokens.test.ts`). `focusClass` is now exported by `@lablo/ui`.
    - Words: `apps/tv/src/i18n/en-viewers.ts` (`viewers.pickTitle`, `viewers.defaultName`, `viewers.kids`) and Arabic in ar.ts; `openStartup` calls `addEnglish(EN_VIEWERS)` and gives `createWho`/`WhoApp`.
    - main.tsx: `startWith(into, profile, restored, toSources, toGuides, asked = false)` applies memory and the appearance first, then, when not `asked`, the start goes home and the raw `doc.viewers` length is over 1, calls `whoStart(into, profile, go)` (loadStartup → createWho → WhoApp; a failed load calls `go(profile)`), which starts again with `asked = true`.
  - **A shared chunk, fixed:** `viewersOf` pulled data's viewers.ts → parental.ts, which settings.js holds, so the build refused a shared `parental.js`. who.ts imports `@lablo/data/viewers` (new export in packages/data/package.json and eslint's data allow-list), and `LAZY_COPIES` (tools/build/src/bundle.ts) gives startup.js its own `viewers.startup.ts` and `parental.startup.ts` (the second's `from` is the first copy's id). Both ids are in startup.js's `APP_LAZY` line.
  - **Sizes:** main.js 494.7 → **495.2 KB** on Tizen (483.1 on webOS): **4.8 KB left** for 81c3-81f. startup.js 5.2 → 10.9 KB of 200.
  - **Tests:** who.test.ts (18); startup-file.test.ts (+1: the picker and its words); en-licence.test.ts (startup.js's part); lazy-files and bundle tests (the copies); ui-tokens (the colours); tv-data-engine (+1: viewer/setViewer through the worker); remote-file.test.ts (now expects its own parts, not `ENGLISH`). e2e `e2e/who.spec.ts` (en-US and ar-SA): one viewer asks nothing; three ask with the focus on the stored one and every word in its box; Back keeps the viewer; a pick shows that viewer's favourites and the next start's focus is on it; kids free from an adult; kids to adult asks the PIN (Back on the pad, wrong, right); Larger text on the picker and its pad (`misfits` at both sizes); startup.js aborted starts as stored.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: finish 81c2** (mutation, docs, PR, tick), then 81c3 if the leg is still light.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4117-4125**: 81c2's "Done when" and leg 348's notes, with the "Left, in order" list.
2. **For the mutants:** `apps/tv/src/startup/who.ts` (~190 lines), `apps/tv/src/startup/WhoApp.tsx` (~130), main.tsx's `startWith` and `whoStart` (grep `whoStart`), `e2e/who.spec.ts` (~200). Don't reread the rest.
3. **For the docs:** `docs/adr/ADR-014-settings-loaded-on-first-open.md` from line 37 ("The start's screens"), and `docs/architecture.md` line 3837 (§4 item 10).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `b190f4c`, `ca8e0a4`.
   - `origin/main` is `122ac5e`. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - `dist/` is built at `b190f4c`'s code (the copies included). Rebuild (`pnpm build:tv`, ~2 min) only after a source change.
2. **Mutation, list written first** (`$CLAUDE_JOB_DIR/tmp/mut-81c2.mjs`, the pattern below). Planned mutants:
   - Unit (who.test.ts, startup-file, tv-data-engine): `viewers.length < 2` → `< 1`; drop `!ready.peek() ||` in `pick`; `to.id === stored.peek()` → `false`; Back's `if (!busy.peek())` dropped; `parental.ask(reread)` → `reread()`; the pad mapping keeping `wait` (→ `answer.result === 'wrong' ? 'wrong' : 'ok'`); `else if (answer.result === 'ok') reread(); else finish(profile)` → `else reread()`; `stored.value = viewers[at]!.id` → `= id`; `nav.top.focus(WHO_ZONE, at)` removed; `finish(read ?? profile)` → `finish(profile)`; `finish`'s `!disposed` dropped; `viewerMark`'s surrogate check; WhoView's `{ n: i + 1 }` → `{ n: i }`; `addEnglish(EN_VIEWERS)` removed; engine `setViewer`'s pin pass-through → `{ id }`.
   - e2e (who.spec.ts, whole spec each, both locales): main's `!asked &&` dropped (the picker comes again after a pick); `appearance.setLargeText` moved after the picker; `go(picked)` → `go(profile)`; the fallback `() => go(profile)` → `() => undefined`; WhoApp's `loadLanguage(...)` → `loadLanguage('en')`; `who.nav.setDir(...)` removed.
   - CSS-only slack (who.css's ellipsis) can't be killed by a short name: say so rather than list it.
   - A comment-only control. e2e mutants need `pnpm build:tv` only for tv-bundle; who.spec runs on the dev server.
3. **Docs:** ADR-014's "The start's screens": the picker joins startup.js, and the copies (why: a module of data both lazy files import is a shared chunk). architecture.md §4 item 10: sizes (main 495.2/483.1, startup.js 10.9) and the picker.
4. **The PR routine** (below), then after the merge: `git merge --ff-only origin/main`, tick 81c2 in RELAY with its line ("Done in leg 349: PR #… as …"), and a log row.
5. **81c3** only if this leg is still light (Settings' row and the live header's button, both starting the app again on the address without `restored=1`: a small helper beside `restartUrl` in `apps/tv/src/data/params.ts`). main.js has 4.8 KB.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `b190f4c` (81c2's code, tests, RELAY notes and log row 348), `ca8e0a4` (leg 347's handover), `b8adac3`, `122ac5e` (PR #365's merge).
- **origin/main** is `122ac5e`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` is up; both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `b190f4c`'s code), `apps/web/.next`, `artifacts/` (screenshots `who-en.png`, `who-ar.png`, `who-large-*.png`).
- **Nothing is running.**

## Verified vs not
- **Verified locally at `b190f4c`:** typecheck, lint on the changed files, the TV build's budgets, all 15,212 unit tests, rights-names; e2e who.spec (2) and the start specs (44: backup, resume, tv-bundle, parental, episode-resume, settings-loading, onboarding, licence-reinstall, backup-code). Screenshots checked by eye (en and ar, both sizes).
- **Not yet:** mutation, docs, CI (no PR), the secrets scan, the engines job (startup.js now carries the copies; CI's `engines` walks the backup start on Chromium 68).
- **Not started:** 81c3, 81d-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (348):**
- **A data module in a second lazy file is a shared chunk** named after it ("startup.js imports parental.js"). Fix with a package subpath plus `LAZY_COPIES`, chaining a copy's own imports (memory `iptv-store-build-test-copy`, leg 348).
- **A new English part touches five places** (memory `iptv-i18n-on-demand`, leg 348). A lazy-file test must expect `{...EN, ...its parts}`, never `ENGLISH`.
- **Larger text in an e2e without Settings:** `restartWith(page, { player: { options: { largeText: 'on' } } }, url)` (memory `iptv-text-fit-check`, leg 348).
- **Preact's `translate` is a boolean** (`translate={false}`), not `"no"` (tsc refuses the string).
- **`import type` for a value used only as `typeof`** (ESLint's consistent-type-imports flags `import { ENGLISH }`).
- **The test-title apostrophe trap bit again** in lazy-files.test.ts: a single-quoted title can't hold `'s`.
- **No real names in tests:** this leg used "Quill", "Zed", "Kid" and the Arabic word نجم.
- **main.js grows with every engine method** (DataEngine is a class: no tree-shaking of methods). 81c2 cost 0.5 KB, more than the 0.3 KB estimated.
- **The mutation script pattern** (from leg 347; the file went with its job):
  - Mutants are `[label, file, old, new, kind, tests]` with an exact-once check, written back in `finally`.
  - Unit mutants run vitest with `--reporter=json --outputFile=…` and read `assertionResults`.
  - e2e mutants run `npx.cmd playwright test <spec> --project=chromium` (a whole spec each) and read the `N) [chromium] › …` lines.

**Still true from earlier legs** (full lists: `git show 43f04a7:HANDOVER.md`, `git show 0f42aad:HANDOVER.md`):
- **The query worker is 139.4 of 150 KB, and the sync worker has about 5 KB left for 81g.** settings.js is 190.9 of 200 KB. Measure early.
- **A worker's size follows every module it imports.** Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
- **Main must not import `viewers.ts`'s readers** (bytes): main reads the raw `doc.viewers` length; startup.js has its own copy.
- **`?restored=1` stays in the address after a restore**, and a plain `location.reload()` would show "Welcome back" again. 81c3's restart must navigate to the address without it.
- **The last channel (`player.last`) is the TV's own, not a viewer's.** For a kids viewer the resume check goes through the worker's kids locks.
- **A lazy file's fallback is tested in the dev server** with `page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (r) => r.abort())`, filtering "Failed to load resource" from `trackErrors`.
- **`profile()` serves the active viewer's view** (`asViewer`); viewer data from `viewersOf`/`eachViewer` are copies (`toEqual`).
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit, test files included.
- **Your TVs asks a set parental PIN first.** **The rail draws one chip per favourites list.**
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. TV e2e: `npx playwright test e2e/<spec> --project=chromium`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts` and `relay-check.test.ts` have each failed once under the full suite's load. Rerun one alone before chasing it.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~17-25 min).
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh`: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc (this leg slipped once, on an empty placeholder). Multi-line patches go in a python script written with Write (`newline=""`). Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`. Backslash-u escapes in Write/Edit become raw characters.
- **Prettier isn't a gate.** Lint is ESLint (`pnpm lint`).
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). **The next Samsung smoke is due at leg 350**, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
