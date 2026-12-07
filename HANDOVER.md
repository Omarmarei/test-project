# Lablo IPTV: relay leg 393 opening prompt (written by leg 392, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-392:** every step up to 84e3 is merged. 84e3 (legal in French and Spanish) went in as **PR #394, merge `fc429a3`**, CI run 47838878925 green 10/10 on the first run. 84e3 is ticked.
- **The repo is PRIVATE** (checked after the flip back at leg 392's end).
- **Leg 392 started 84f** with a mid-step stop (unticked):
  - `712777f` holds the green part: test alerts take French and Spanish words, and text-fit.spec.ts has its words in four languages. Its loop still runs en-US and ar-SA only.
  - `4659cc8` holds the tick and 84f's misfit list in RELAY.md.
  - Both are pushed on `relay/iptv-20261101-214120`. **No PR is open.**
- **Omar's LG install request** (2026-12-07, leg 391's tab) is still open. In leg 392 the LG didn't answer at 15:59 or about 16:25. `ares-device` timed out, and two LAN scans found no TV, LG or Samsung. Nothing is installed.
- **Samsung smoke:** due at **leg 395**.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md line 28:** the "Omar, 2026-12-07 (in leg 391's tab)" bullet, with the LG install recipe.
2. **RELAY.md step 84f, lines 4775-4788:**
   - the "Started in leg 392" block, with the misfit list by language and size;
   - the "Also (from 84e2)" bullet about the `/r` remote page.
3. **`e2e/text-fit.spec.ts`:**
   - lines 104-150: `CATALOG`, `prayerCard`, `LONG_LABEL` and the loop with its "Step 84f adds..." comment;
   - the misfit checker in `e2e/text-fit.ts`.
4. **Memory:**
   - iptv-text-fit-check, with leg 392's part;
   - iptv-css-pipeline-gotchas;
   - iptv-i18n-on-demand, with leg 392's part;
   - iptv-repo-public-lablo;
   - gh-pr-checks-watch-race.

## Next steps, in order
1. **The LG install, first** (RELAY's bullet):
   1. Run `"<wt>/tools/tv/node_modules/.bin/ares-device.CMD" --system-info --device tv`, wrapped in `timeout 40`.
   2. If that times out, run `python -I "<wt>/artifacts/390-tools/lanscan.py"`. If it finds the TV, run `ares-setup-device.CMD --modify tv --info "{'host':'<ip>','port':'9922'}"`.
   3. If the LG answers:
      - run `pnpm build:tv` on the latest green commit;
      - install the store build, `dist/packages/com.lablo.iptv_0.1.0_all.ipk`, with `ares-install --device tv`;
      - `ares-launch` it once and check that it starts;
      - mute it with `pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"`;
      - write the installed commit under the bullet.

      In your report, tell Omar:
      - **what works:** his own playlists and Xtream logins typed with the remote, the guide, the player, favourites, Settings and four languages, with no licence lock;
      - **what doesn't:** adding a source from the phone, the phone remote, backup, reports and buying all wait for step 34;
      - **what he must do:** keep Dev Mode's session alive (Developer Mode app › "Remain Session", omar-checklist §4), or the TV removes the app.
   4. If it doesn't answer, carry on, and check again in the next leg.
2. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `4659cc8`, then `712777f`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
3. **84f, the TV half:**
   1. Add `{ locale: 'fr-CA', tag: 'fr' }` and `{ locale: 'es-US', tag: 'es' }` to text-fit.spec.ts's loop, where the comment is.
   2. Run `pnpm exec playwright test e2e/text-fit.spec.ts -g fr-CA --project=chromium --reporter=line` from bash, then the same with `-g es-US`. A run takes 2.1 min; there are two per language.
   3. Fix the misfits listed under 84f:
      - **Look at `live-meta` first.** At Larger text, "11 chaînes" is cut by 124 px and "11 canales" by 76, on every live screen, while English's "11 channels" fits. That looks like a layout limit, not a wording one.
      - **Then the Settings hints and intros:**
        - the report hint, 225-291 px;
        - the prayer hint, 145-167;
        - helpers, 170-188;
        - reminders, 26-525 at Larger text;
        - parental, 73-163;
        - follows, 122;
        - backup's lines.
      - **Then the rest:**
        - the guide tile's "Aujourd'hui 17 h 45", 16 px;
        - Spanish's licence-link button, 35 px.
      - Shorter French and Spanish catalog words are the first fix: those catalogs are drafts until 84h. Keep English and Arabic green: `-g en-US` and `-g ar-SA`, 2 passed each in leg 392.
   4. Check the fixed screens by eye in `artifacts/screenshots/text-fit/fr-*` and `es-*`.
4. **84f's rest:**
   - Decide CI's text-fit: a third e2e shard (ci.yml's matrix plus `--shard=N/3`), or a job of its own. The eight runs take about 24 min alone. Measure on CI.
   - The `/r` remote page's flows in fr and es: RELAY's "Also" bullet.
   - Possibly the next leg's work if the context check comes first.
5. **Mutation** for the fixes: write the list before any run, using `artifacts/mutate84e3.py` as the template.
6. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. `gh pr create`;
   5. poll;
   6. merge on green, alone in its call;
   7. check that no run is in progress;
   8. flip private, alone in its call;
   9. fetch, then rebase or fast-forward;
   10. tick 84f with the PR and CI numbers, plus a progress-log row.

   poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/b8ad11a7/tmp/`. Copy them to your job tmp.
7. **End as `handover`**, or as a mid-step stop at the context check.

## What leg 392 changed
- **`712777f`:**
  - `apps/tv/src/test-hook.ts`:
    - `TestWords` takes optional `fr`/`es`;
    - `pick` gives a French or Spanish UI its own words, else the English.
  - `test-hook.test.ts`: a new test loads both catalogs first.
  - `LabloTestWords` in `e2e/lablo-test.d.ts` and `apps/tv/src/env.d.ts`.
  - `e2e/text-fit.spec.ts`:
    - `CATALOG` for `Tag`;
    - the prayer card in four languages, with times `22 h 59` and `10:59 p.m.` (no-break spaces);
    - `FULL` and `LONG_LABEL` for fr/es;
    - the Picture word per language;
    - `(tag === 'ar' ? AR : ENGLISH)` replaced by `CATALOG[tag]`.
- **`4659cc8`:**
  - RELAY.md: 84e3's "Finished in leg 392" block and its tick;
  - 84f's "Started in leg 392" block;
  - the LG bullet's leg 392 note;
  - progress-log row 392.

## Verified vs not
- **Verified in leg 392:**
  - `test:web`: 18 files, 473 passed;
  - the 84e3 mutation: 40/40 killed, 3 controls survived, each kill checked against its own assertion;
  - PR #394's CI, 10/10;
  - for `712777f`: test-hook 19/19, typecheck, eslint on the touched files, rights-names 6/6, and text-fit en-US 2/2 and ar-SA 2/2.
- **Not verified:**
  - the full unit suite after `712777f` (only test-hook was run);
  - fr/es text fit, which is red until 84f's fixes;
  - CI for `712777f`.
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status). To wait on CI, use a bounded foreground loop: `gh pr checks N --json bucket --jq` plus `sleep 60`, up to 9 rounds.
- **AskUserQuestion in a running leg is cancelled by the watcher.** Write Omar's requests into RELAY.md and answer them in the report.
- **New in leg 392:**
  - **`appI18n('fr-CA')` reads English in a TV unit test until `await loadLanguage('fr')`.** Vitest preloads Arabic only, so a fr/es assertion without the load passes on English.
  - **A mutant that makes fr.ts also re-export legal-es dies in `build:tv`'s shape check** ("a lazy file may import only main.js"). That is a real guard.
  - **The relay branch:** after a merge, a local commit made during CI must be rebased onto `origin/main`'s merge commit (`git rebase --autostash origin/main`). A fast-forward isn't possible then.
- **Web unit tests:**
  - strip React's `<!-- -->` before `test/markup.ts` reads text;
  - plain `apps/web/test/*.test.ts` files run under the ROOT vitest config, and `*.web.test.ts` under `test:web`.
- **Never use the code's own helper as a test's oracle.**
- **legal.test caps a section at 620 characters.**
- **ares commands:** use `tools/tv/node_modules/.bin/ares-*.CMD`. Bare `pnpm exec ares-device` fails.
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier.
  - Never `cd` in a Bash call.
  - Patch scripts go in files (Write); commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal (use `${NB}`); never type a backslash-u.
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
- §3's counsel, with the fr/es legal drafts;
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
- **The LG install** waits for the TV to be on and on the network.
- **TV checks still open:**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - 41/42's long runs.
- **Remaining build, about 7 legs:** 84f (1-2 legs), 84g, 85 and 86. Then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
