# Lablo IPTV: relay leg 382 opening prompt (written by leg 381, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in Arabic (RTL) and English, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-380:** every step up to 84a1 is merged (PR #386 = `1382d03`).
- **Leg 381 (this one):**
  - **84a2 finished, merged and ticked.** PR #387 = merge `a821108`, 10/10 checks on the first run. Mutation 46/46.
  - **84b part 1 (the track languages) built, partial.** Code `ecfbc3b`, plan note and log row `8d1aec5`, both pushed. No PR yet.
- **Your step: finish 84b.** Read RELAY.md **4643-4664**: the step, then "Partial in leg 381" and "Left, in order". What is left is the app's own keyboard (an accents page), then the one PR for all of 84b.
- **81h stays unticked** (`[needs TV]`, option C).
- **The Samsung smoke** is next due at leg 385.

## What 84b part 1 built (so you don't re-derive it)
- `TrackLang`/`TRACK_LANGS` = ar, en, fr, es (`apps/tv/src/player/player-memory.ts:107-109`).
- `TRACK_CHOICES` = `[null, ar, en, fr, es]` (`apps/tv/src/settings/player-settings.ts:78`). OK goes round five values; RIGHT stops at Spanish.
- `PlayerSettingsPage.tsx`'s `langText` reads `TRACK_LANG_TEXT`.
- `trackPreferences` (`apps/tv/src/player/app-player.ts:73`): the chosen audio, then the UI's language, English, then Arabic, each once.
  - **Arabic last is a deliberate deviation from the plan**, which said "then English". Without it, an English viewer who chose English sound would lose the Arabic fallback they have today. The note is in RELAY.
- `RELAY_SUBTITLE_LANGS` = ar, en, fr, es (`packages/protocol/src/relay-frames.ts:128`).
- The phone catalog has `helper.prefs.fr` and `helper.prefs.es` (en and ar).
- e2e:
  - player-settings.spec walks the subtitles to Spanish and back.
  - player-media.spec's track test has a third case: en-US, Spanish sound (the MKV's `spa`), French subtitles. Run it with `LABLO_E2E_MEDIA=1` and `e2e/player-media.spec.ts:287`.
- Mutation: `artifacts/mutate84b.py` (gitignored), 17/17. Append the keyboard's mutants to it.

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md **4643-4664** only: 84b, its partial note and "Left".
2. `packages/ui/src/focus/keyboard-layouts.ts` (121 lines): `KeyAction` (line 9), `LayoutName` (line 19), the layouts.
3. `packages/ui/src/focus/screen-keyboard.ts`: the layout switch (lines 120-145, 350-360) and the opening layout (about line 439, `offersArabic`). The rest only as needed.
4. `packages/ui/src/focus/screen-keyboard.test.ts` and `e2e/keyboard.spec.ts` (287 lines): grep them for `arabic` and `symbols` to find the patterns to copy.
5. Memory **iptv-own-keyboard-gotchas**.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` shows nothing but gitignored files.
   - `log --oneline -4` is `<this handover's commit>`, `8d1aec5`, `ecfbc3b`, `a821108`.
   - `origin/main` is `a821108`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Build the keyboard part** (RELAY 84b, "The app's own keyboard"):
   - An accents page off the Latin page for `text` and `password` fields: à â æ ç é è ê ë î ï ô œ ù û ü ÿ ñ á í ó ú ¿ ¡, and the capitals when shifted.
   - A new `KeyAction` and `LayoutName`. Add an icon only if Lablo Sans lacks the glyph.
   - fr and es open on Latin.
   - Write the mutants first, in `artifacts/mutate84b.py`. The track part's T_U and T_E are there; add a keyboard unit command and the keyboard e2e.
3. **Tests:** the keyboard units, and the own-keyboard e2e typing `é` and `ñ` (use `?keyboard=own`).
4. **Checks:** the full unit suite, typecheck, lint, rights-names; e2e keyboard plus anything the keyboard touches (text-fit if the keyboard's rows change); `pnpm build:tv` sizes. settings.js is at 195.0 of 200 KB, so check whether the keyboard lives in main.js or settings.js.
5. **Docs:** if the keyboard's design changes, add a line to architecture.md or an ADR.
6. **The PR routine** (Working rules): one PR for all of 84b. The body covers the track languages (from RELAY's partial note) and the keyboard. Then tick 84b with its log row.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It is `origin/main` (`a821108`) plus:
  - `ecfbc3b` (84b part 1's code);
  - `8d1aec5` (the 84a2 tick and the 84b partial note);
  - this leg's handover commit.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing running. Nothing in production.
- Gitignored but present:
  - `artifacts/mutate84b.py` and `mutate84b-out/`;
  - `artifacts/mutate84a2.py` and `mutate84a1.py`;
  - `dist/tv`: built from `ecfbc3b`'s code;
  - `apps/web/.next` (83c2's).
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **84a2: done.** Merged, CI 10/10. Mutation 46/46: 32 unit, 14 e2e.
- **84b part 1, verified:**
  - unit 15,797; typecheck; lint; rights-names;
  - e2e player-settings 3/3; player-media's track test 3/3;
  - build:tv: main.js 479.9 of 500 KB (Tizen), settings.js 195.0 of 200;
  - mutation 17/17.
- **84b, not yet:** the keyboard part, the secrets scan, CI, the merge. No real TV (option C).
- **Migrations and deploys:** none. `PairSession.platform` and `Subscriber` still join step 34's production migrations (Omar's word). DoD stages 3-4 are N/A until step 34.

## Gotchas (the new ones are in memory too)
- **A preload's mutant survives on the dev server** whenever a slower wait sits beside it (`platform.info()` outlasted ar.ts). There are two ways to make the preload observable:
  - delay the file with `page.route(/\/i18n\/ar\.ts(\?.*)?$/, ...)`, and count the hits so a dead route fails;
  - or assert the first screen's `dir` and `data-language`.

  This leg closed e-o07, e-m02 and e-m04 that way.
- **Check each kill at its own test and assertion.** e-m04's first "kill" was a Settings lazy-load retry in another spec: a dev-server flake.
- **Write the home-LAN address as `192.168.1.x` in tracked files.** Leg 380 wrote the full address, and this leg's secrets scan flagged it. It is masked now.
- **The e2e runner's `&&`** runs the media spec only when player-settings passes. A kill in the first spec stops the run there, which is fine.
- **Still true:**
  - A cross-language pick is asynchronous: wait per screen with `remote.go`.
  - New onboarding titles need `translate="no"`.
  - Widening `Language`: use `pickedLocale` / `languageTag`, never "the other language".
  - French spaces are U+00A0; build them with `String.fromCharCode(0x00a0)`.
  - Fake kills: grep the output for `error TS`. The runner matches names by prefix.
  - Worker code has no `.split(`, `Map`, `Set`, `new RegExp` or array spread.
  - Never run prettier. Never `cd` in a Bash call: use `--dir` and absolute paths.
  - Commit messages via `git commit -F` with a job-tmp file.
  - The merge and each visibility flip run alone in their Bash call.
  - poll.sh (10 checks) and scan.sh: copy them from `C:/Users/Omarm/.claude/jobs/f332ca84/tmp/`, or from `63a1eec7/tmp/`.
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
- Choices inside the plan that Omar can change are written under RELAY 84's refinement (RELAY.md 4589-4596):
  - fr-CA's and es-US's formats on every French or Spanish TV;
  - the titles' table;
  - a language offered only once its catalog exists;
  - help and legal text riding each language's file;
  - formal "vous" / "usted".
- **New this leg:** the audio fallback keeps Arabic last after English (84b's note). Omar can ask for "then English" only.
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
  - the rest of 84b (the keyboard, the PR);
  - 84c-84g (7 legs);
  - 85, paid-app texts (3);
  - 86, regression and the release build.

  That is about 40 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 381 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
