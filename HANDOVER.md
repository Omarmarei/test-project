# Lablo IPTV: relay leg 392 opening prompt (written by leg 391, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-390:** every step up to 84e2 is merged (PR #393, `1a3ec7d`). The repo is **PRIVATE** (checked at leg 390's end; leg 391 never flipped it).
- **Leg 391 built 84e3 (legal in French and Spanish) and stopped mid-step at the context check.** Commit `175e678` holds the code; `bfb7652` holds the RELAY.md notes. Both are pushed. **No PR is open.** 84e3 stays unticked.
- **Omar asked in leg 391's tab (2026-12-07):** "Can we deploy the app to lg tv so i can use it in the next weeks and test everything? So i can open it from apps in lg without needing u." The LG didn't answer (`ares-device` timed out, and lanscan found no TV), so nothing was installed. It is now a standing first job: see "Next steps" 1.
- **Samsung smoke:** due at **leg 395**.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md, the "Omar, 2026-12-07 (in leg 391's tab)" bullet near line 28:** the LG install recipe.
2. **RELAY.md, step 84e3 (grep `84e3. **Legal`):** its "Built in leg 391" block. Its "Left, in order" list is your work.
3. **`artifacts/mutate84e3.py`'s docstring:** it is gitignored but present.
4. **Memory:**
   - iptv-lg-tv-devmode;
   - mutation-script-windows;
   - iptv-legal-and-web-test-gotchas (leg 391's part);
   - iptv-repo-public-lablo;
   - gh-pr-checks-watch-race.

## Next steps, in order
1. **The LG install, first** (RELAY's bullet):
   1. `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`.
   2. If that times out, run `python -I artifacts/390-tools/lanscan.py`, then `ares-setup-device --modify tv` to the address it finds.
   3. If the LG answers:
      - run `pnpm build:tv` on `175e678` or later (the store build `dist/packages/com.lablo.iptv_0.1.0_all.ipk`);
      - `ares-install --device tv`;
      - `ares-launch` it once and check it starts;
      - mute it;
      - write the installed commit under the bullet.

      In your report, tell Omar:
      - **what works:** his own playlists and Xtream logins typed with the remote, the guide, the player, favourites, Settings and four languages, with no licence lock (`PRODUCTION_API_BASE` is unset);
      - **what doesn't:** adding a source from the phone, the phone remote, backup, reports and buying all wait for step 34;
      - **what he must do:** Dev Mode's session must stay alive (Developer Mode app › "Remain Session", omar-checklist §4) or the TV removes the app.
   4. If it doesn't answer, carry on, and check again in the next leg.
2. **Check the state:**
   - `git -C "<wt>" status --short` shows only this leg's HANDOVER commit's leftovers, so it is empty;
   - `log --oneline -3` shows the handover commit, then `bfb7652`, `175e678`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
3. **`pnpm test:web`:** the `*.web.test.ts` group, not run in leg 391.
4. **Mutation:** `python -I -X utf8 artifacts/mutate84e3.py run <names>`. Its 43 patterns all match (36 unit, 2 about.spec, 2 store build, 1 web e2e, 3 controls).
   1. Run `control-u`, then the u mutants by prefix in foreground pages of about 8.
   2. Run `control-e e-`.
   3. Run `b-`, then `pnpm build:tv`.
   4. Run `control-w w-`, then `pnpm build:web`.
   5. Check each kill's own assertion in `artifacts/mutate84e3-out/`. A survivor gets a test.
5. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. `gh pr create`;
   5. `poll.sh` in the background;
   6. merge on green, alone in its call;
   7. no run in progress;
   8. flip private, alone in its call;
   9. fetch and fast-forward;
   10. tick 84e3 with the PR and CI numbers, plus a progress-log row.

   poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/2a4cb29c/tmp/`. Copy them to your job tmp.
6. **Next step: 84f** (text fit in four languages, and the remote page in fr/es).
7. **End as `handover`.**

## What 84e3 changed (commit `175e678`)
- **Protocol:**
  - `legal-fr.ts` (`frenchLegal`) and `legal-es.ts` (`spanishLegal`): drafts from the English in the TV's words.
  - `LegalLang` covers four languages.
  - Each language has its own `LEGAL_DRAFT_MARK`: « Ébauche pour révision juridique » and "Borrador para revisión legal".
  - `LegalChrome.colon`: French's is U+00A0 followed by ":".
  - `legal.ts` assembles four texts and exports `LEGAL_LANGS`.
  - The subpath exports and eslint's allow-list include the new files.
- **TV:**
  - fr.ts and es.ts re-export their legal text.
  - `withTexts`' `legal` is now required.
  - `APP_LAZY` adds `LEGAL_FR` and `LEGAL_ES`.
- **Web:**
  - `legalLangOf(lang)` returns `lang`.
  - LegalPage and HomePage use `chrome.colon`.
- **Release gate:** `DRAFT_PHRASES` covers every language, case-insensitive. The Arabic placeholders had been missed since 40d.
- **Tests:**
  - legal.test, legal-gate.test, lazy-files.test, languages.test and about-page.test;
  - new `apps/web/test/legal-page.test.ts`;
  - home.test;
  - e2e: about.spec (new es-US run), tv-bundle, and the web's legal, home and buy specs.
- **Docs:** ADR-011 "Legal text in French and Spanish"; omar-checklist §2 and the new §3 line, which lists the doubtful words for counsel and the reviewers.

## Verified vs not
- **Verified in leg 391:**
  - typecheck and lint;
  - the full unit suite: 535 files, 20,243 passed;
  - rights-names 6/6;
  - `build:tv`: fr.js 78.6 and es.js 76.4 of 200 KB, settings.js 173.7, main.js 480.7 (Tizen) and 468.6 (webOS);
  - TV e2e 29/29: About in en-US, ar-SA, en-XA, fr-CA and es-US, plus tv-bundle, language and help;
  - `build:web`, then e2e:web legal, home and buy (42 in all after the home.spec fix);
  - the longest French TV page has room to spare.
- **Not verified:**
  - `test:web`;
  - mutation;
  - CI;
  - fr/es at Larger text (84f).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status).
- **AskUserQuestion in a running leg is cancelled by the watcher,** even after Omar types into the tab. Leg 391's question was cancelled. Write his request into RELAY.md and answer it in the report.
- **Web unit tests:**
  - strip React's `<!-- -->` before `test/markup.ts` reads text;
  - plain `apps/web/test/*.test.ts` files run under the ROOT vitest config, and `*.web.test.ts` under `test:web`.
- **Never use the code's own helper as a test's oracle:** the web e2e used `legalLangOf`.
- **TV `Button` VNodes:** read their `testId` and `label` props.
- **legal.test caps a section at 620 characters.** French runs 15-20% over English.
- **ares commands:** `pnpm --filter @lablo/tools-device exec ares-<cmd>`. Bare `pnpm exec ares-device` fails.
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier.
  - Never `cd` in a Bash call.
  - Patch scripts go in files (Write); commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal (use `${NB}`); never type a backslash-u.
  - Run single e2e tests by `file:line`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names, never call Paymentwall, Cloudflare or a mail provider, never deploy.
- **Known CI flakes:**
  - phone-remote-api.spec.ts:260 and :2194;
  - relay load counts;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937;
  - live-preview.spec.ts:235.

  Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths. The session's own folder is the main checkout: don't touch it. Its `.wrangler/` is not ours.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar.
- **Production:** nothing before step 34.
- **TV:**
  - Mute Lablo after every launch.
  - Never ask Omar to act at a TV, beyond telling him about "Remain Session" for his own use.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question;
- §2's calls;
- §3's counsel, now with 84e3's fr/es drafts;
- §4's "Remain Session" (needed for the LG install to last);
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers.

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **TV checks still open:**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - 41/42's long runs.
- **Remaining build, about 8 legs:** 84e3's finish, 84f, 84g, 85 and 86. Then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
