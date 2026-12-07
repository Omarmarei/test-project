# Lablo IPTV: relay leg 383 opening prompt (written by leg 382, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in Arabic (RTL) and English, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-381:** every step up to 84a2 is merged (PR #387 = `a821108`).
- **Leg 382 (this one): 84b finished, merged and ticked.**
  - PR #388 = merge `7a27e3f`, covering the track languages (leg 381, `ecfbc3b`) and the keyboard's accents page (`4f4ca22`). 10/10 checks on the first run.
  - Mutation 38/38 for 84b (17 track, 21 keyboard).
  - Tick and log row: `1b63497`, pushed.
- **Your step: 84c, the fr-CA catalog.** Read RELAY.md **4666-4675** (the step), then **4585-4597** (step 84's formats and "Choices Omar can change": formal "vous", Quebec words, « » with U+00A0, the review mark the release build refuses).
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke** is next due at leg 385.

## What 84b built (so you don't re-derive it)
- Track languages ar, en, fr, es: Settings › Player (`TRACK_CHOICES`, `apps/tv/src/settings/player-settings.ts:78`), `trackPreferences` (`apps/tv/src/player/app-player.ts:73`: chosen audio, UI language, English, then Arabic), `RELAY_SUBTITLE_LANGS` (`packages/protocol/src/relay-frames.ts:128`), the phone helper's `helper.prefs.fr`/`.es`.
- The own keyboard's accents page (`packages/ui/src/focus/keyboard-layouts.ts`):
  - an "àé" key beside "ع" on the Latin page of a name or password field (`KeyAction`/`LayoutName` `accents`);
  - rows à á â æ ç è é ê ë / í î ï ñ ó ô œ ÿ / ù ú û ü ¿ ¡, then "abc" back;
  - `hasCapitals` (latin and accents) drives Shift for one capital;
  - `keyboard.accents` is in en.ts and ar.ts. **84c's fr.ts needs it too** (tsc checks every key).
  - fr and es open on the Latin page (`startLayout`, pinned by a test).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md **4666-4675** (84c) and **4585-4597** (84's choices). Not the whole step 84.
2. `apps/tv/src/i18n/ar.ts` (1,168 lines): the model for fr.ts. Read its head and a slice, not all of it.
3. `apps/tv/src/i18n/index.ts` around line 89 (`files`), `loaded.ts`, `english.ts`; `tools/build/src/lazy-files.ts` around line 58 (`APP_LAZY`). Verify these pointers first: they come from the plan.
4. `apps/tv/src/i18n/catalogs.test.ts` (plurals `one`/`many`/`other`), `languages.test.ts`.
5. Memory: **iptv-i18n-on-demand** (catalog loading, `pickedLocale`, French spaces), **parallel-review-agents-stall**, **iptv-store-build-test-copy** (a new lazy file in `APP_LAZY`, one loading-screen id per lazy file).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows nothing but gitignored files.
   - `log --oneline -3` is `<this handover's commit>`, `1b63497`, `7a27e3f`.
   - `origin/main` is `7a27e3f`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Draft fr.ts** in three parts with up to three background agents (en.ts; en-settings.ts; en-licence + en-remote + en-viewers), then assemble it in en's key order.
   - `FR: Catalog<MessageKey>`: every key, so tsc checks it.
   - Formal "vous", Quebec words (*courriel*), « » with U+00A0. Build U+00A0 with `String.fromCharCode(0x00a0)` or the raw character, never a backslash-u escape in Write/Edit.
   - Plurals give `one`, `many`, `other`.
   - Save each agent's draft to a file as it lands.
3. **Wire it:**
   - `files.fr` and `{ file: 'fr.js', only: ['apps/tv/src/i18n/fr.ts'] }` in `APP_LAZY`;
   - `'fr'` in `LANGUAGES` and `RELAY_APP_LANGS`;
   - the review mark and its release-build refusal (like `LEGAL_DRAFT` in `tools/build/src/legal-gate.ts`);
   - check `BuyScreens.tsx:126`'s Arabic-only line for French.
   - Each unit test that loads French sets `LOADED.fr` and restores it.
4. **Tests:** every key present; an e2e where a `fr-CA` TV starts in French; `catalogs.test.ts` plurals. Write the mutants first (`artifacts/mutate84c.py`; copy the runner from `artifacts/mutate84b.py`).
5. **Checks:** full unit suite, typecheck, lint, rights-names, e2e (language, onboarding, anything the new language touches), `pnpm build:tv` sizes (fr.js under 200 KB, main.js under 500).
6. **The PR routine** (Working rules), then tick 84c with its log row.
- 84c is large (about 1,150 keys). If the context check comes first, make a mid-step stop: commit the green parts, and write what is left under 84c in RELAY.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`7a27e3f`) plus:
  - `1b63497` (the 84b tick);
  - this leg's handover commit.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84b.py` and `mutate84b-out/` (and 84a1, 84a2's);
  - `artifacts/font-accents.ts`: checks Lablo Sans's two Latin faces for a list of characters (`pnpm --dir <wt> exec tsx artifacts/font-accents.ts`; edit its `lower`). Useful if French text brings a new character;
  - `dist/tv`: built from `4f4ca22`'s code;
  - `apps/web/.next` (83c2's).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84b: done.** Merged, CI 10/10.
  - Unit 15,805; typecheck; lint; rights-names; the scan.
  - e2e: keyboard 3/3 (en-US, ar-SA, en-XA); text-fit 4/4; player-settings and player-media's track test (leg 381).
  - main.js 480.3 of 500 KB (Tizen), settings.js 195.0 of 200.
  - Mutation 38/38.
- **Not checked:** no real TV (option C).
- **Migrations and deploys:** none. `PairSession.platform` and `Subscriber` still join step 34's production migrations (Omar's word). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **The keyboard's unit tests address keys by position** (`keyAt(4, n)`). The "àé" key moved Space, the TV-keyboard key and Done one along on the Latin page. e2e finds Done as the last key of the last row.
- **A Playwright `click()` on a missing key waits out the whole 120 s test.** Put `expect(key).toBeVisible()` first so a mutant fails in 5 s.
- **Still true:**
  - Check each kill at its own test and assertion (a dev-server flake once passed for a kill).
  - A preload's mutant survives on the dev server unless the file comes late (`page.route` delay) or the first screen's `dir` is checked.
  - Write the home-LAN address as `192.168.1.x` in tracked files.
  - A cross-language pick is asynchronous: wait per screen with `remote.go`.
  - New onboarding titles need `translate="no"`.
  - Widening `Language`: use `pickedLocale` / `languageTag`, never "the other language".
  - French spaces are U+00A0; build them with `String.fromCharCode(0x00a0)`.
  - Fake kills: grep the output for `error TS`. The runner matches names by prefix.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Never `cd` in a Bash call: use `--dir` and absolute paths. Patch scripts go in files (Write), not heredocs.
  - Commit messages via `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
  - poll.sh (10 checks) and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/c6a3373c/tmp/` (or `f332ca84/tmp/`).
- **Known CI flakes:** phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the branch except a fix for that PR. Building the next step uncommitted is fine (memory iptv-relay-overlap-ci).
- **PR routine:**
  1. Run `scan.sh <wt>` on `origin/main..HEAD`.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its call.
  4. Check it says PUBLIC (write the PR body meanwhile), then `gh pr create`.
  5. Run `poll.sh <n>` in the background.
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fetch, fast-forward to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - test addresses on `example.com` / `.example` only;
  - IP addresses only TEST-NET, 2001:db8:: and the e2e's 10.x blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real mail provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md).
- Choices inside the plan that Omar can change are written under RELAY 84's refinement (RELAY.md 4589-4597):
  - fr-CA's and es-US's formats on every French or Spanish TV;
  - the titles' table;
  - a language offered only once its catalog exists;
  - help and legal text riding each language's file;
  - formal "vous" / "usted".
- **From leg 381:** the audio fallback keeps Arabic last after English (84b's note). Omar can ask for "then English" only.
- **From leg 382 (a call, reversible):** the accents page is a separate page behind an "àé" key, not a long press. It has the plan's 23 characters only; apostrophe and hyphen stay on the symbols page.
- **From leg 380:** an English TV's viewer who picks Arabic waits for ar.js before the disclaimer (ADR-011). Omar can ask for a spinner.
- **Still waiting on Omar:**
  - §1's no-ID question;
  - §2's calls;
  - §3's privacy line and counsel (now also legal text in French and Spanish, 84e3);
  - §5's 50 live rooms per address;
  - §6's step-34 migrations and the mail provider;
  - 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build:**
  - 84c-84g (about 7 legs; 84c and 84d may take two each);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 40 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 382 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
