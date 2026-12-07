# Lablo IPTV: relay leg 390 opening prompt (written by leg 389, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## FIRST: the repo is PUBLIC and PR #393 is waiting on CI
- Leg 389 opened **PR #393** (step 84e2, the website in French and Spanish) and flipped `Omarmarei/Lablo` **PUBLIC** for CI.
- The first CI run had 8 green and 2 failed. Both failures were flakes in code the PR doesn't touch: `relay` (load-test count race) and `web` (helper lineup ar-SA, one-shot read). `gh run rerun 47821196810 --failed` was started at about 14:50 Cairo.
- **Do this first, alongside the LG work:**
  1. Run `bash <your job tmp>/poll.sh 393` in the background (copy poll.sh and scan.sh from `C:/Users/Omarm/.claude/jobs/d02d08f3/tmp/`).
  2. If all 10 checks are green: `gh pr merge 393 -R Omarmarei/Lablo --merge`, alone in its call.
  3. Confirm no run is in progress or queued (`gh run list -R Omarmarei/Lablo --limit 5`).
  4. `gh repo edit Omarmarei/Lablo --visibility private --accept-visibility-change-consequences`, alone in its call. Check that it says PRIVATE.
  5. If a check fails again: read its annotation. A third failure of the same flake: rerun once more. A real failure: fix it on the branch (a fix for the PR is the one commit allowed while CI runs).
- **Never leave the leg with the repo public.** If you must stop before the merge, flip it private first and say so.

## Status
- **Legs 1-388:** every step up to 84e1 is merged (`38d063d`). 84e2 part 1 was leg 388's (`2f8f5b6`, `76613fa`).
- **Leg 389 finished 84e2:**
  - e2e:web in fr/es with fit at 412/320 for every page; the four switch groups' CSS; the legal paragraph's wrap fix.
  - New unit tests (lang-switch, fr/es dates, mails); mutation 22/22.
  - Docs (ADR-011, omar-checklist §2).
  - Commits `41d3fa5` and `71bd415`, pushed in PR #393. **84e2 is ticked in RELAY.md, but uncommitted** (see Git state).
- **Omar, 2026-12-07, in leg 389's tab:** "Lg tv is on, do pending lg steps." Written into RELAY.md's TV rules (line ~26).
  - An exception to option C and to leg 387's "LG checks after step 86".
  - **Your step:** the LG halves of the open `[needs TV]` steps, while the LG answers.
  - Back to the plan's order (84e3) once they are done or the LG stops answering.
- **Samsung smoke:** due at **leg 390 (you)**, if the Samsung answers by itself (memory iptv-samsung-tv). Never ask Omar to act at a TV.

## Read first (narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 15-30:** the TV rules, including mute after every launch and Omar's new line.
2. **The open `[needs TV]` steps.** Grep `^\s*- \[ \].*needs TV` and read each one's lines:
   - 66g (:994, start over/pause/rewind);
   - 67e (:1158, the box's place, flashes, 4:3);
   - 68g (:1455, an alert over the LG's `<video>`);
   - 69g (:1730, pause and mute by alert);
   - 78j (:3096, key-to-focus under 300 ms, typing into a TV field);
   - 79f (:3766, a helper on mobile data editing the LG: needs a phone on mobile data, so likely stays open);
   - 80i (:4023, LG and Samsung linked);
   - 81h (:4245, the picker and switching on both TVs).
   - 41/42 (:466, :471) only if quick.

   Line numbers are approximate (+1 after leg 389's insert).
3. **Memory, before touching the TV:**
   - **iptv-lg-tv-devmode:** device `tv`, `pnpm tv --webos`, CDP keys and screenshots, the Dev Mode session;
   - **iptv-tv-autonomous-muted:** mute after every launch; never ask Omar to act;
   - **iptv-tv-soak-method**;
   - **iptv-webos-acg**, **iptv-store-build-test-copy**: dev vs store builds.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` shows exactly the uncommitted files listed below.
   - `log --oneline -3` is `71bd415`, `41d3fa5`, `0b97155`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PUBLIC (until you flip it).
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Start the PR #393 poll** in the background (above).
3. **LG checks:**
   - Find the LG first (`pnpm tv --webos`, per memory iptv-lg-tv-devmode).
   - Build what the checks need (`pnpm build:tv`; the dev or store build as each step says).
   - Install, launch, **mute**, then walk each step's LG half with CDP keys and screenshots. Write each result under its step, dated 2026-12-07 or later, with what was seen.
   - Tick a step only when both TVs' halves are done.
   - If the LG stops answering, write where you got to and go back to the plan's order.
4. **When the poll ends green:**
   - Merge and flip private (above), each alone in its call.
   - `git -C "<wt>" fetch origin`, then `git -C "<wt>" merge --ff-only origin/main`. This must fast-forward: nothing new is committed on the branch.
   - Fill the progress row's placeholders in RELAY.md: `MERGE_SHA` = the merge commit, `MERGE_CI_NOTE` = e.g. "8/10 first run (relay load race, helper lineup ar-SA read), rerun green".
   - Commit RELAY.md + HANDOVER.md as the tick commit ("docs: 84e2 ticked (PR #393 merged) ...") and push.
5. **LG results** go into RELAY.md in a later commit, after the tick commit.
6. **End as `handover`**, or `needs-you` if a TV check needs Omar.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. It is `origin/main` (`38d063d`) plus:
  - `68f88b3`, `4c95b1d`: 84e1's tick, leg 387's handover;
  - `2f8f5b6`, `76613fa`, `0b97155`: leg 388;
  - `41d3fa5`, `71bd415`: leg 389.

  All are pushed and in PR #393.
- **Uncommitted, deliberately** (committing or pushing during CI would cancel it or block the fast-forward):
  - `RELAY.md`: 84e2 ticked and its "Finished in leg 389" notes; 84f's new "Also (from 84e2)" bullet about the remote page in fr/es; Omar's LG line in the TV rules; leg 389's progress row with `MERGE_SHA`/`MERGE_CI_NOTE` placeholders.
  - `HANDOVER.md`: this prompt.
- Gitignored but present:
  - `artifacts/mutate84e2.py` and `artifacts/mutate84e2-out/`;
  - `artifacts/web-kit/`;
  - `artifacts/screenshots/`: fr/es shots at 412/320;
  - `apps/web/.next`: rebuilt after mutation, clean.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched. Its `.wrangler/` is untracked and not ours.

## Verified vs not
- **Verified in leg 389** (code at `71bd415`):
  - full `pnpm typecheck`, lint of the changed files;
  - root unit suite: 533 files, 20,216 passed;
  - `test:web`: 472 (plus the new mail test, 34/34 in its file);
  - e2e:web in full: 190/190 locally;
  - mutation 22/22 (controls 3/3);
  - rights-names, the secrets scan (only the known 192.168.1.x and lablo.iptv@gmail.com);
  - fr/es screenshots looked at (phone code, buy offers, remote pad at 320 px).
- **CI:** 8/10 green on the first run, 2 flakes rerunning.
- **Not verified:**
  - `build:tv` sizes: the TV changed only in `pageLang` and the legal chrome type in 84e2;
  - the remote page's other views in fr/es, moved to 84f.
- **Migrations and deploys:** none. DoD stages 3-4 are N/A until step 34.

## Gotchas (new ones are in memory too)
- **Never end a reply on a status line without a tool call** (memory relay-leg-never-end-on-status). Waiting on a background poll is fine.
- **e2e:web also runs root specs:**
  - `remote` = `e2e/remote-page-api.spec.ts`; `tv-helpers` = `e2e/phone-remote-api.spec.ts`.
  - A web UI change must grep `e2e/` too.
  - Run single tests by `file:line`, and recompute lines after edits (memory iptv-legal-and-web-test-gotchas, leg 389).
- **New CI flakes**, in memory iptv-ci-media-ffmpeg-apt (leg 389):
  - `relay.load.test.ts` per-address counts `{4409: 60, 4429: 14}` vs `{59, 15}`;
  - `phone-remote-api.spec.ts:2194` helper lineup ar-SA `listed()` read once (a fix would `expect.poll` it).
- **Still true:**
  - A Playwright `click()` on a missing test id waits 120 s.
  - Never run prettier. Never `cd` in a Bash call (leg 389 slipped twice; harmless, but don't).
  - Patch scripts go in files (Write); commit messages go through `git commit -F` with a scratch file.
  - The merge and each visibility flip run alone in their Bash call.
  - ESLint refuses a raw U+00A0 in a template literal; never type a backslash-u.
- **Known CI flakes:** phone-remote-api.spec.ts:260 and :2194; XX:59 text-fit and reminders; player-media.spec.ts:937; live-preview.spec.ts:235; relay load counts. Wait for the run to end, then `gh run rerun <run> --failed`.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then `git diff --cached --name-only`. Run rights-names after `git add`.
- **PR routine:**
  1. Run `scan.sh`.
  2. Push while private.
  3. Flip public, alone in its call.
  4. `gh pr create`.
  5. Run `poll.sh` in the background.
  6. Merge on green, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fetch, fast-forward, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - test addresses on `example.com` / `.example`;
  - IP addresses only TEST-NET, 2001:db8:: and the e2e's 10.x blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real mail provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK.
- **TV:**
  - Mute Lablo after every launch.
  - Never ask Omar to act at a TV.
  - No Wake-on-LAN at night without his word.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). Leg 389 added 84e2's lines to §2: the web's drafts for the native reviewers, and the calls.

Still waiting on Omar:
- §1's no-ID question;
- §2's calls (84c, 84d, 84e1, 84e2);
- §3's privacy line and counsel;
- §4's "Remain Session" on the LG (Dev Mode);
- §5's 50 live rooms;
- §6's step-34 migrations and the mail provider;
- 84h's native reviewers.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider.
- **Remaining build, about 9 legs:**
  - 84e3-84g: about 2-3; 84f now also has the remote page in fr/es;
  - 85: 3;
  - 86: 3.

  After that come the held `[needs TV]` checks: the LG halves are now in progress at Omar's word. Then Omar's gates (84h, 34, 46, 47). The cap is 500 (leg 389 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
