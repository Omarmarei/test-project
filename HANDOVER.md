# Lablo IPTV: relay leg 391 opening prompt (written by leg 390, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-389:** every step up to 84e2 is merged. **PR #393 (84e2) merged in leg 390 as `1a3ec7d`**: CI was 10/10 after the rerun of two flakes. The repo is **PRIVATE** again (checked).
- **Leg 390 did Omar's "Lg tv is on, do pending lg steps"** (RELAY.md's TV rules, line ~26, now with a "Done in leg 390" note):
  - **78j's LG half passed.** A phone press moved the TV's focus in a median of 40 ms (longest 45 ms over 24 arrows). Typing from the phone's box filled a TV field.
  - **81h's LG half passed:** the picker from the header and from Settings, BACK keeping the viewer, favourites per viewer.
  - Both steps stay open for their Samsung halves.
  - 79f waits for step 34, which deploys the relay a phone network can reach.
  - 80i needs the Samsung.
  - The LG halves of 66g, 67e, 68g and 69g were already done.
  - Results: docs/spikes/results.md "From the LG TV (2026-12-07, leg 390)".
- **The LG work is finished: back to the plan's order. Your step is 84e3** (legal in French and Spanish).
- **Samsung smoke:** it was due at leg 390 and was skipped, because no Samsung was on the network. The next one is due at **leg 395**.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4751-4756:** step 84e3. Its "Since 84e1's legal half (leg 387)" bullet is the build recipe. Grep `84e3` if the lines moved.
2. **The files it names:**
   - `packages/protocol/src/legal-en.ts`: its shape, `englishLegal(k: LegalFacts)`, with type imports only;
   - `legal-ar.ts`;
   - `legal-common.ts`: `LegalLang` and `LEGAL_DRAFT_MARK`;
   - `legal.ts`: the assembly;
   - `apps/tv/src/i18n/fr.ts`, `es.ts`, `language-files.ts` (`withTexts`) and `language-files.lab.ts`;
   - `apps/web/src/legal/legal-lang.ts` (`legalLangOf`);
   - `e2e/about.spec.ts`: its fr-CA run pins English's legal text today. That pin must flip.
3. **Memory:**
   - **iptv-i18n-on-demand**, legs 383, 386-388:
     - the language files as functions of the facts;
     - a shared constant import makes a refused shared chunk;
     - the `LEGAL` store;
     - `LAB_SWAPS`;
     - `<APOS>`/`<NBSP>` markers in the web kit;
     - no raw U+00A0 in templates.
   - **iptv-legal-and-web-test-gotchas:**
     - import-free legal-common.ts;
     - the release gate reads every `legal*.ts`;
     - `--release` refuses the draft;
     - `legalLangOf`;
     - switch ids `<group>-<lang>`;
     - 'de' as the unknown language;
     - e2e:web also runs root e2e specs.
   - **iptv-research-doc-method / web-kit:** leg 388 drafted the web's catalogs with agents (`artifacts/web-kit/`, gitignored). Drafting the legal texts the same way is fine. They're drafts for counsel and the native reviewers (84h).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -4` shows the handover commit, then `bfe56a4`, `650d573`, `1a3ec7d`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Build 84e3 as its bullet says:**
   - tests first;
   - the TV's fr/es About;
   - the web's `/terms` and `/privacy` in fr/es with each draft mark in its own language;
   - e2e (about.spec's fr-CA/es run, the web's legal pages in fr/es);
   - mutation of the new logic;
   - docs (architecture.md, omar-checklist §3's counsel line if it names languages).
3. **Then `build:tv`.**
   - Watch the lazy files' budgets: settings.js was 173.6 of 200 KB.
   - The legal text rides each language's file. Check fr.js and es.js against the lazy budget.
4. **PR routine:**
   1. `scan.sh`;
   2. push while private;
   3. flip public, alone in its call;
   4. `gh pr create`;
   5. `poll.sh` in the background;
   6. merge on green, alone in its call;
   7. no run in progress;
   8. flip private, alone in its call;
   9. fetch, fast-forward, then the tick commit.
   - poll.sh and scan.sh are in `C:/Users/Omarm/.claude/jobs/2a4cb29c/tmp/`. Copy them to your job tmp.
5. **End as `handover`.** If you reach the context check mid-step, make a mid-step stop.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`1a3ec7d`) plus:
  - `650d573`: 84e2's tick and leg 389's handover;
  - `bfe56a4`: the LG results in RELAY.md and results.md;
  - leg 390's handover commit (HANDOVER.md).

  All are pushed. **No PR is open.** These commits ride with 84e3's PR.
- **Gitignored but present:**
  - `artifacts/390-tools/`: tv-forward.cjs, r78j.mjs, lanscan.py, notes, LG shots;
  - `artifacts/web-kit/`;
  - `artifacts/mutate84e2*`;
  - `apps/web/.next` (built from 84e2's code);
  - `dist/` from leg 390's `build:tv` of `71bd415`.
- **The main checkout** `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.
- **No servers are left running.** Leg 390 stopped the mock, ares-inspect, `next start`, wrangler and workerd by PID. Ports 8080, 9998, 3100 and 8790 are free.

## Verified vs not
- **Verified in leg 390:**
  - PR #393's CI 10/10 (rerun), merged;
  - the repo private;
  - the worktree fast-forwarded;
  - `build:tv` of `71bd415` green (main.js Tizen 480.7 / webOS 468.6 of 500 KB; settings.js 173.6 of 200; query worker webOS 146.0 of 150);
  - the LG checks above;
  - rights-names after `git add` (6/6);
  - no new LAN address in the added lines (the results use "this PC's address").
- **Not verified:** nothing pending from leg 390.
- **Migrations and deploys:** none. DoD stages 3-4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status).
- **The TVs:**
  - The LG is at a new LAN address. Leg 390 set `ares-setup-device --modify tv` to it.
  - To reach the TV's phone remote with no deploy, use SSH reverse forwards (memory iptv-lg-tv-devmode, leg 390).
  - Don't probe the TVs in 84e3: option C is back in force until Omar says a TV is on again.
- **TaskStop doesn't end** the mock, ares-inspect, `next start` or wrangler's workerd (wrangler respawns it). Stop the PIDs on the ports.
- **Publish-safe:**
  - IP addresses only from TEST-NET, 2001:db8:: and the e2e's 10.x blocks (next free 10.237);
  - no rights-holder names;
  - test addresses on example.com / .example;
  - never call Paymentwall, Cloudflare or a real mail provider; never deploy.
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier.
  - Never `cd` in a Bash call.
  - Patch scripts go in files (Write); commit messages go through `git commit -F`.
  - ESLint refuses a raw U+00A0 in a template literal; never type a backslash-u.
  - Run single e2e tests by `file:line`.
- **Known CI flakes:**
  - phone-remote-api.spec.ts:260 and :2194 (helper lineup ar-SA read once);
  - relay load counts;
  - XX:59 text-fit and reminders;
  - player-media.spec.ts:937;
  - live-preview.spec.ts:235.

  Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:**
  - Never call EnterWorktree.
  - Use `git -C "<wt>"` and absolute paths.
  - Scoped `git add`, then `git diff --cached --name-only`, then rights-names.
  - The merge and each visibility flip run alone in their Bash call.
  - **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TV:**
  - Mute Lablo after every launch and restart.
  - Never ask Omar to act at a TV.
  - No Wake-on-LAN at night without his word.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). Still waiting on Omar:
- §1's no-ID question;
- §2's calls (84c, 84d, 84e1, 84e2);
- §3's privacy line and counsel (84e3's fr/es drafts join it);
- §4's "Remain Session" on the LG;
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers.

## Carry-forward reminders for Omar
- **Most urgent in [docs/omar-checklist.md](docs/omar-checklist.md):**
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **TV checks still open:**
  - the Samsung halves of 66g, 67e, 68g, 69g, 78j, 81h and 80i;
  - 79f after step 34;
  - 41/42's long runs.

  The LG's part of the list is done.
- **Remaining build, about 8 legs:**
  - 84e3-84g: about 2-3; 84f also has the remote page in fr/es;
  - 85: 3;
  - 86: 3.

  Then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 390 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
