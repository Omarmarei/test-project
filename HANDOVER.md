# Lablo IPTV: relay leg 444 opening prompt (written 2026-12-10 ~16:50 Cairo by leg 443)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**The run was paused after leg 443 for side session iptv-34's history rewrite** (Omar's "Fresh repo", then "Go", 2026-12-10). **Done by iptv-34; it resumed the run.** What changed for you:
- **The repo is `Omarmarei/test-project`** (Omar renamed the fresh repo from `Lablo` so the public page doesn't name the product; About and README say "test project"). `origin` is `https://github.com/Omarmarei/test-project.git`. **Flip with** `gh repo edit Omarmarei/test-project --visibility public|private --accept-visibility-change-consequences` (the exact allow rules; never the old name). Never create a repo named `Lablo`.
- **The old repo is `Omarmarei/Lablo-archive`**: private, archived (read-only), with PRs #1 to #429. **PR numbers restart at #1 here** (#1: the history guard and the media fix; #2: the rename; both merged).
- **Every commit ID changed** (every commit kept): the 8 moved docs are gone from history, Markdown's private LAN addresses are masked (`192.168.1.x`), the Gmail commits have the no-reply address. IDs written before today (RELAY.md, this file, notes) are the archive's: map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. Leg 443's `2095396` is the archive's ID. Tag `v1` moved to `e67c6e1` (same code).
- **Your branch**: rebuilt on the new history, with the new `main` merged in (`48b2754`, typecheck and `pnpm test` 555 files green); pushed. `main`'s ruleset (PR only, merge commits, `gate` required) is active.
- **Vercel** follows the new repo (Omar reconnected it; `af1c9db` and `440f395` deployed, lablo.net 200).
- **A worse flake:** `e2e/config-blocklist-play.spec.ts:161` (Arabic, the blocked-server card never appears; the play was asked) failed 4 times on 2026-12-10 (the old repo's PR #429, then twice in a row on this repo's PR #1) and passed on reruns; `e2e/reminders.spec.ts:90` (ar-SA, focus) once. `gh run rerun <run> --failed` gets past them for now; **add a RELAY step to make the blocklist card test deterministic** after the third PR.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1`: never move or delete it (outside iptv-34's rewrite).
- Everything that waits on Omar is in [Lablo-docs/omar-checklist.md](https://github.com/Omarmarei/Lablo-docs/blob/main/omar-checklist.md) (local clone `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`): link it, don't copy it. The private docs (`research/`, `store/payments-questions.md`) live there too; edit, commit with the no-reply address and push its `main` directly.
- **Your step: the third PR** (89g+89h) of step 89 (the website's look "Afterglow", decision 19). All its work is built, green and pushed; only the PR, its CI, Omar's merge and the live check are left. RELAY.md: read lines 5729–5754 (89h's block, the last bullet says what is left) and nothing else of step 89 unless the PR needs it.

## What leg 443 did
- **89h, the whole site checked** (commit `2095396` before the rewrite, pushed while private):
  - `web-design-guidelines` over all of `apps/web/src` by three read-only reviewers. **Fixed:** the home page's privacy link (`.landing .home__back`) hover; `/h`'s add form moves the focus to its first problem on a refused send, as `/p` does (in `RemotePage.tsx`); phone.css: Delete/Forget hover, the helper's plain `div` rows lose the pointer and hover (`button.phone__hit` only), `.phone__title` and `.phone__shelf-title` wrap a long name (`overflow-wrap: anywhere`);
  - **left, all low**, listed in RELAY 89h (numbers in the phone words not grouped, `<html lang>` on `?lang=`, `:active` states, `100dvh`, `translate="no"` on pills and names, some words, the remote's tab `aria-controls`, the lineup's uncapped rows);
  - `ui-ux-pro-max` 1–3 and contrast (`artifacts/443-tools/contrast.py`): every text token at least 5.75:1, the colour keys at least 4.19:1. **One open point for Omar** (RELAY 89h): a field's line is 1.63:1, below WCAG 1.4.11's 3:1; a stronger line changes the look, his call;
  - weight (`artifacts/443-tools/weight.py <origin> <paths…>`, run with `MSYS_NO_PATHCONV=1`): home 8 scripts as the baseline, fonts 36/22/12.5 KB, hero 108 KB; `/p` +0.2 KB script, CSS 23 KB (6 KB gzipped). The shared runtime is 788 KB (Next 16's growth, not step 89's);
  - a guard in `apps/web/test/site.test.ts`: no stylesheet but tokens.css gives a custom property a colour of its own (the four copied blocks are gone);
  - docs: runbook web.md "The site's look, 'Afterglow' (step 89)", architecture.md "Built in step 89";
  - **green:** eslint, `pnpm typecheck`, `pnpm test` (555 files, 21,026 tests), `build:web`; e2e:web `phone` + `remote` 169/169, `tv-helpers` 18/18, `tv` phone-remote-api + relay-no-plaintext 17/17; mutation 3/3 for the guard and 3/3 for the e2e checks, controls passed (`artifacts/443-tools/mutate-guard.py`, `mutate89h.py`, logs in `mut/`).
- **Git at the pause:** `<wt>` clean at this handover's commit on top of `2095396`; pushed to `origin/relay/iptv-20261101-214120`; the repo **PRIVATE**; **no PR of ours open**; nothing on `origin/main` that the branch lacked.

## Next steps, in order
1. **Check the state after iptv-34's switch:**
   - `git -C "<wt>" remote -v` points at the new `Omarmarei/test-project`; `git -C "<wt>" status --short` is empty; `log --oneline -5` shows this handover's commit and leg 443's "feat(web): step 89h, the whole site checked" (new IDs);
   - `gh repo view Omarmarei/test-project --json visibility` says PRIVATE; `git -C "D:/Claude Code PlayGround/Lablo-docs" status --short` is empty;
   - the pre-push hook is on (`git -C "<wt>" config core.hooksPath` says `.githooks`; set it once if the clone is new);
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. If the worktree was recreated, `pnpm install` first, and the gitignored `artifacts/` and `.cache/` may be gone (then `pnpm build:web` and the specs below rebuild the shots).
2. **Merge `origin/main`** into the branch (`git -C "<wt>" fetch`, then `merge origin/main`, a merge commit), unless iptv-34 already rebuilt the branch on the new main.
3. **The third PR** (89g+89h), as in "CI and the merge" below. Its needs-you gives Omar:
   - the screenshot paths: `artifacts/441-tools/sheets/` (p1–p7, r1, h1-helper: the frame and forms), `artifacts/442-tools/sheets/g1-pad.png`, `g3-crop.png`, `g5-crop.png` (the remote's controls, `/h`), `artifacts/screenshots/helper-add-*` and `phone-*`;
   - **the 3 riskiest changes:** (1) the phone pages' root is `site phone`, so base.css (fonts, focus ring, taps) now acts on `/p`, `/r` and `/h`; (2) phone.css largely rewritten (the tab track, the 248 px glass disc, the glow on the pad's `::before` with `isolation`), and `tabsShare` now measures inside the track; (3) `/h`'s focus moves on a refused add (a new effect in `RemotePage.tsx`);
   - the open point on the fields' 1.63:1 line (one question, his call), and that the low findings are listed in RELAY 89h for a later polish step if he wants one.
4. **After his merge:** the live check, then tick 89g1, 89g2, 89h and 89g (see "CI and the merge" 4–5). Then step 89 is done and **step 90** (decision 20, One and Home) is next.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar via iptv-34:** the history rewrite into a fresh repo; the relay pauses for it; iptv-34 resumes the run.
- **Leg 443:** the guidelines' low findings are recorded, not fixed (none is the look's); the hovers and the rows' cursor are not pinned by tests (no meaning in their colours).
- **Leg 442:** the digits stay 1–9 in three rows and 0 under 8 (step 78b1); the tabs 48 px, all one weight; the glow on the pad's `::before`, the pad `isolation: isolate`.
- **Leg 441:** frameless phone views; the root `site phone`; the pills share the brand's line at 412; the brand on the phone pages is not a link.
- **Leg 440:** a step-89 sub-step in a PR stays unticked until Omar's merge and the live check; the legal pages keep the document's own "Contact:" line.
- **Leg 438:** no "Draft for counsel" on the website; the TV keeps it.
- **Leg 436 accepted deviations:** sentence case; `outline: none` on a focus-taking title; no `overscroll-behavior` and no safe-area padding.
- **Decision 19:** "Afterglow" in three PRs. #426 and #427 are merged; 89g+89h is the third, merged on Omar's word only. **Vercel skips PR previews:** give him screenshot paths.
- **Decision 20:** One and Home, paid once (RELAY "Phase 23", step 90 after step 89). The study's suggestions aren't his decisions.
- **Decision 18:** every merge to `main` deploys production; migrations stay additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net`; the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 443):** `apps/web/test/helper-tvs.test.ts` calls `/r`'s and `/h`'s components (`Connected`, `HelperAdd`, the rows) as plain functions, so a hook in them throws in `pnpm test` while lint, typecheck and e2e pass: put effects in `RemotePage.tsx`.
- **New (leg 443):** Git Bash turns a `/path` argument into `C:/Program Files/Git/path` for Windows programs: `MSYS_NO_PATHCONV=1` before `python weight.py https://lablo.net / /p`. `python -I` ignores `PYTHONIOENCODING`: a script prints non-ASCII only after `sys.stdout.reconfigure(encoding="utf-8")`.
- **New (leg 443):** `pnpm --dir apps/web start` (port 3100) survives TaskStop on Windows: find the listener (`Get-NetTCPConnection -LocalPort 3100`), check its command line, `taskkill /T /F` it.
- **Commit IDs:** after the rewrite, an ID quoted in RELAY or memory is the old repo's; look it up in iptv-34's map in Lablo-docs before using it.
- **Context:** look at shots through `artifacts/440-tools/crops.py <out> <top> <bottom> <shots…>`, not the full sheets; `artifacts/442-tools/sheets.py <shots> <out> [group…]` builds sheets (groups g1-pad … g5-helper).
- **CSS weight against base.css:** the two files load in no fixed order. A rule that must beat `.site …` needs two classes.
- **The remote's specs live in the root `e2e/`:** e2e:web's `remote` project runs remote-page-api; `tv-helpers` and `tv` run phone-remote-api (the helper's add test is `tv-helpers`); pass `--project=<name>`, file names after. The `phone` project runs all of `apps/web/e2e` at Pixel 7 (110 tests).
- **Mutation:** a spec-only mutant runs on the last CSS mutant's build, so read each kill's own failing line; save clean copies before a background run; `build:web` after the last mutant (done by leg 443).
- **Desktop shots:** copy `artifacts/440-tools/zz-desktop-440.spec.ts` into `apps/web/e2e/`, run it, then delete it. **Never commit it.**
- **No `jq` in Git Bash:** use `gh … --jq`.
- **`SiteFooter` never goes into a `'use client'` page.**
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` pass; eslint on the touched files; rights-names after `git add`; check `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161; under load: phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, and licence-phone-api.spec.ts:107 (passes alone).
- **Still true:** never end a reply on a status line without a tool call (or a background task running); never run prettier; `git commit -F`; never call Paymentwall for real; no `cd X && …` compounds.
- **The LG:** it goes to standby without warning. Mute Lablo after every launch. Run ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.

## CI and the merge (the third PR)
- The pre-push hook scans every push; CI's `gate` decides the merge (`main`'s ruleset: pull requests only, merge commits only, no force-push, `gate` must pass). iptv-34 may have changed these for the new repo: check its note.
1. **Scan first:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output and exit 0 = clean); anything it prints: fix it as `docs/runbooks/repo-guards.md` says.
2. **Open the PR:** push while private; flip the repo public alone in its Bash call; `gh pr create --body-file`; wait ~20 s, then confirm the Actions checks (13) plus Vercel's 2; poll with `gh pr checks <N> --json name,bucket --jq …` in bounded loops.
3. **When CI is green:** check no peer run is queued (`gh run list -R Omarmarei/test-project --limit 5`); flip private, alone in its call; end the leg as needs-you with step 3's screenshot paths, the 3 riskiest changes and the open point.
4. **Merge only on his word:** `gh pr merge <N> -R Omarmarei/test-project --merge`, alone in its call; `gh api repos/Omarmarei/test-project/commits/<sha>/status` (about 40–66 s); check `/p`, `/r`, `/h` and the home page live on lablo.net (the new phone.css: `site phone` root, the tab track, the disc).
5. **After the merge:** fetch, then `merge --ff-only origin/main`; tick 89g1, 89g2, 89h and 89g (and 89 when its Definition of Done holds); commit and push while private.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The fields' line** (1.63:1, below WCAG's 3:1): his call, with the third PR.
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV). Record its answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (decision 20) is step 90.** He enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES`.
- **Step 89:** the mark is provisional until he gives a logo; the French and Spanish words are drafts for the reviewers; Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Paymentwall's reply. When it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer; the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 444 is next, 57 left.
