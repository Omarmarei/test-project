# Lablo IPTV: relay leg 394 opening prompt (written by leg 393, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-393:** every step up to 84f1 is merged.
  - 84f1 (the TV's text fit in French and Spanish) went in as **PR #395, merge `b7f9e1c`**. CI run 47855849346 was green 11/11 on the first run. 84f1 is ticked.
  - Leg 393 split 84f into 84f1 (done) and **84f2: the phone remote page `/r` in French and Spanish** (open, yours).
- **The repo is PRIVATE** (checked after the flip back at leg 393's end).
- **CI has 11 checks now:** e2e runs in three shards (`verify (e2e 1/3)` to `(e2e 3/3)`). On PR #395 the shards took 10, 17 and 25 minutes of their 35-minute cap.
- **Omar's LG install request** (2026-12-07, leg 391's tab) is still open. In leg 393 (about 16:40), `ares-device` timed out and the scan of 192.168.1.x found no TV (the PC is 192.168.1.x). Nothing is installed.
- **Samsung smoke:** due at **leg 395**, not this leg.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md line 28:** the "Omar, 2026-12-07 (in leg 391's tab)" bullet, with the LG install recipe.
2. **RELAY.md step 84f:** grep `84f2.` for its bullet (about line 4793). Read 84f1's block just above it for what leg 393 did.
3. **`e2e/remote-page-api.spec.ts`** (2,338 lines; read only these):
   - the flows typed `lang: 'en' | 'ar'`:
     - `boxFlow` 349, `hitRows` 449, `searchFlow` 517;
     - `lineupOf` 649, `rowFits` 718, `lineupStart` 749;
     - `lineupBrowse` 764, `lineupMoves` 882, `lineupLists` 934;
     - `editFits` 1068, `editsFit` 1102;
     - `editGroups` 1146, `editChannels` 1223, `editNotes` 1311, `editHomeLists` 1365, `editListChannels` 1524, `editPicker` 1600;
     - `helperAddress` 2048, `helperStart` 2062, `helperFlow` 2075;
   - the fr-CA/es-US pad pairs at 1887-1888 (84e2's);
   - `test.describe('in Arabic')` at 2190.
4. **Memory:**
   - iptv-legal-and-web-test-gotchas, legs 375-391: how e2e:web runs this root spec (`remote` project), `test/markup.ts`, and "never use the code's helper as a test's oracle";
   - iptv-web-backend-gotchas: e2e:web's four servers and rate keys;
   - iptv-relay-workerd-gotchas;
   - iptv-text-fit-check, with leg 393's part on measuring;
   - iptv-repo-public-lablo;
   - gh-pr-checks-watch-race, with leg 393's 11 checks.

## Next steps, in order
1. **The LG install, first** (RELAY's bullet):
   1. Run `timeout 40 "<wt>/tools/tv/node_modules/.bin/ares-device.CMD" --system-info --device tv`.
   2. If that times out, run `timeout 120 python -I "<wt>/artifacts/390-tools/lanscan.py"`. It prints nothing when it finds nothing.
   3. If a TV turns up, run `ares-setup-device.CMD --modify tv --info "{'host':'<ip>','port':'9922'}"`.
   4. If the LG answers:
      - run `pnpm build:tv` on the latest green commit;
      - `ares-install --device tv` the store build, `dist/packages/com.lablo.iptv_0.1.0_all.ipk`;
      - `ares-launch` it once and check it starts;
      - mute it with `pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"`;
      - write the installed commit under the bullet.

      In your report, tell Omar:
      - **what works:** his own playlists and Xtream logins typed with the remote, the guide, the player, favourites, Settings and four languages, with no licence lock;
      - **what waits for step 34:** adding a source from the phone, the phone remote, backup, reports and buying;
      - **what he must do:** keep Developer Mode's "Remain Session" on (omar-checklist §4), or the TV removes the app.
   5. If it doesn't answer, carry on, and check again next leg.
2. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover's commit, then `d956ba6` (84f1's tick), then `b7f9e1c` (the merge);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
3. **84f2, the `/r` page in French and Spanish:**
   1. Widen each flow's `lang` from `'en' | 'ar'` to the four languages. Take the words from `translate(lang, …)`, and set the TV to another language.
   2. Run the flows that fit-check in fr-CA and es-US, beside the Arabic block.
   3. Fix what doesn't fit. Shorter words in `apps/web/src/phone/catalog-fr.ts` / `catalog-es.ts` (drafts until 84h) come first.
      - To measure strings before rewording, adapt `<wt>/artifacts/84f-tools/` (`cats.py` + `sweep.mjs` read the TV catalogs; `measure.mjs` measures any strings in Lablo Sans in Chromium). The web may use another font: check the phone page's CSS first.
4. **Mutation** for 84f2: write the list before any run, using `artifacts/mutate84f.py` as the template.
   - It has e2e by `-g <locale>.*<size>`, unquoted with no spaces;
   - an `OWN` check reads each kill's misfit box;
   - it skips XX:56-59.
5. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. wait about 20 s, then `gh pr create`;
   5. run `poll.sh` in the background (its threshold now says 11);
   6. merge on green with `--merge`, alone in its call;
   7. check that no run is in progress or queued;
   8. flip private, alone in its call;
   9. fetch and fast-forward;
   10. tick 84f2 (and 84f itself) with the PR and CI numbers, plus a progress-log row.

   poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/5566286f/tmp/`. Copy them to your job tmp.
6. **Then 84g** (listings and locale lists) if the leg is still light. Otherwise end as `handover`, or as a mid-step stop at the context check.

## What leg 393 changed (all merged in `b7f9e1c`)
- **The walk:** `e2e/text-fit.spec.ts` loops en-US, ar-SA, fr-CA and es-US at both sizes: eight runs, 3.5 min locally with 8 workers. Its new `headerRoom()` checks that `live-meta` keeps `HEADER_ROOM` (40 px) spare with Larger text. Measured room: en 169, ar 145, es 84, fr 79.
- **The live header:** `apps/tv/src/live/live.css` gives every header with Larger text the seven-button header's spacing. The titles are now `live.title` « En direct » / "En vivo".
- **The home tile:** `home.today` is a new key in en/ar/fr/es (French « Auj. »), used by `comingWhen` in `HomeScreen.tsx`. `follows.today` moved from `en.ts` to `en-settings.ts`, since settings.js alone reads it (en-licence.test's guard). home-screen.test has a French/Spanish test that loads the catalogs first.
- **Shorter words:** 36 fr/es lines in `fr.ts`/`es.ts` and 2 in `legal-fr.ts` (`aboutLine`, `privacyHint`). The list and limits are in `artifacts/84f-tools/words.py`.
- **CI:** `ci.yml` runs 3 shards (`--shard=N/3`). `test/ci-changes.test.ts`, `.github/scripts/changes.mjs` and `docs/runbooks/web.md` say so too.
- **omar-checklist:** a text-fit note for the native reviewers.

## Verified vs not
- **Verified in leg 393:**
  - text-fit 8/8, then the 4 Larger-text runs again with `headerRoom`;
  - the full unit suite: 535 files, 20,253 tests;
  - typecheck, eslint on the touched files, rights-names 6/6;
  - mutation 11/11 killed with 2 controls (the first run's 2 survivors died after `headerRoom`);
  - PR #395's CI, 11/11 on the first run.
- **Not verified:**
  - `pnpm build:tv` locally (CI's shards built it green);
  - fr/es strings in boxes the walk never reaches (measured, not walked);
  - the `/r` page in fr/es (84f2).
- **Migrations and deploys:** none. DoD stages 3 and 4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status).
  - A leading `sleep N; cmd` in one Bash call is blocked.
  - Run poll.sh with `run_in_background`, or wait in a bounded `for … grep -q … && break; sleep 10; done` loop.
- **AskUserQuestion in a running leg is cancelled by the watcher.** Write Omar's requests into RELAY.md and answer them in the report.
- **New in leg 393:**
  - A line-clamped Settings row hint reports `by: 38`: that's a hidden line's height, not the width it lacks.
  - Box widths:
    - row hints: 1127 px;
    - page intros (`.guides__intro`, one line): 1728 px, so at most about 1382 px at normal size;
    - About's rows with Larger text: 1155 px;
    - a tile caption: 232 px.
  - The walk can't see CSS that only adds slack: assert the room itself (as `headerRoom` does).
  - Never stage files while a mutation run has a mutant applied. Edits to non-TV files (ci.yml, RELAY.md) are fine meanwhile.
  - Pillow needs plain `python`: under `-I` it isn't found.
  - The full unit suite takes about 90 s wall time. Run it before each commit.
- **Web unit tests:**
  - strip React's `<!-- -->` before `test/markup.ts` reads text;
  - plain `apps/web/test/*.test.ts` files run under the ROOT vitest config.
- **Never use the code's own helper as a test's oracle.**
- **ares commands:** use `tools/tv/node_modules/.bin/ares-*.CMD`. Bare `pnpm exec ares-device` fails.
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier.
  - Never `cd` in a Bash call.
  - Patch scripts go in files (Write), with a placeholder for U+00A0; commit messages go through `git commit -F`.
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
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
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
- 84h's native reviewers, now with leg 393's note that 38 lines were shortened to fit.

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
- **Remaining build, about 6 legs:** 84f2 (1 leg), 84g, 85 and 86. Then Omar's gates (84h, 34, 46, 47). The cap is 500.
- **No secret to rotate.**
