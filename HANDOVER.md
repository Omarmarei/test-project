# Lablo IPTV: relay leg 445 opening prompt (written 2026-12-10 ~20:20 Cairo by leg 444)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1` since the 2026-12-10 rewrite): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it. The private docs (`research/`, `store/payments-questions.md`) live there too; pull before editing, commit with the no-reply address, push its `main` directly.
- **Commit IDs and PR numbers written before 2026-12-10 are the archive's:** map one with `grep ^<old id> "D:/Claude Code PlayGround/Lablo-docs/rewrite/commit-map.txt"`. PR numbers here restart at #1 (#3 is the latest, merged).

## Your step: RELAY step 91, the Arabic blocklist card test made deterministic (then step 90)
Read RELAY.md lines 5756–5761 (step 91) and nothing else of the plan until step 91 is done. Then step 90 (lines 5762–5800: Phase 23, "One and Home", decision 20; 90a plans it).
- The test: `e2e/config-blocklist-play.spec.ts` lines 40–95 (the helpers: `configFresh`, `serveBlocklist`, `blockedCard`) and 161–178 (the Arabic test). It fails in CI at line 85 (`player-refused` never appears) with `data-plays` 1 already true; passes on `gh run rerun <id> --failed` and 9/9 locally.
- The path: the test hook's `refreshConfig` (`apps/tv/src/test-hook.ts:252`, `config.refreshNow()`), the engine's reload (`apps/tv/src/data/engine.ts:769`: `queryClient.call('reloadConfig').catch(ignore)`), the query worker's `reloadConfig` (`packages/data/src/query-service.ts:593`), and the player's check (`packages/player/src/controller.ts` near 155–157: "A rejection blocks nothing (the blocklist is then unknown)", and `checkBlocklist` at 477).
- **Unverified hypotheses (leg 444, not checked):** under CI load the `blocked` call to the query worker rejects or times out, and the controller then lets the play through (no card); or the `reloadConfig` call fails and `.catch(ignore)` keeps the old blocklist. Read a failing CI trace first: the e2e artifact of a failed run on the archive (PR #429) or this repo's PR #1 (`gh run list -R Omarmarei/test-project --branch ci/history-guard`, then `gh run download`), if the traces are kept.
- Also seen once: `e2e/reminders.spec.ts:90` (ar-SA, the focus).
- **Done when** (RELAY 91): `--repeat-each=20` green under the reproduced load; an app fix's own test fails on the old code; two later CI runs with no rerun of it. One path in: any app fix keeps every play going through `PlayerController.play` and its blocklist check.

## What leg 444 did
- **Step 89 done** ("Afterglow", decision 19): the third PR, **#3** (89g1, 89g2, 89h), CI 15/15 on the first run (no flake), **merged on Omar's word as `5b888ea`**, Vercel success, seen live on lablo.net at 412 px in en and ar (`artifacts/444-tools/live-shots.mjs <outdir>`, sheet `artifacts/444-tools/live-sheet.png`): home, `/p`, `/r`, `/h` all 200, root `site phone` (home `site landing`), pill fields 52 px, no sideways scroll; the live CSS carries the tab track, the 248 px disc, `isolation:isolate`, the `blur(30px)` glow. The tabs and pad render only once a TV is paired; e2e pins them. 89g1, 89g2, 89h, 89g and 89 ticked.
- **Omar's new standing rule (2026-12-10, on PR #3): "Yes, merge, and always merge without my confirmation."** Written into `CLAUDE.md` (Merge policy, Definition of done 4), RELAY 89 and memory. Every PR now merges on green CI without asking, even though a merge to `main` deploys lablo.net; check the deploy live after. Still his word each time: production migrations, production data writes, destructive DB actions, and a production deploy that is not a merge to `main`.
- **RELAY:** step 91 added (before step 90); decision 20's "Evidence" bullet now points at Lablo-docs (`research/pricing-2026-12/proposal.md`, `sources/00-licence-code-map.md`, `research/06-pricing.md`), as side session iptv-34 asked (paths checked).
- **GitHub outage:** from ~19:07 to ~19:17 Cairo, `POST …/pulls` answered HTTP 500 on every repo of the account (githubstatus.com green); `gh repo edit --visibility` answered 500 but took effect. The repo went private meanwhile; a probe that creates nothing found the API back (memory `gh-api-500-pr-create.md`).
- Commits: `1fe72f8` (step 91, decision 20's evidence; in PR #3), `9fd45d5` (step 89 ticked, the merge rule in CLAUDE.md and RELAY), then this handover's commit. Unit tests run for these docs-only commits: rights-names, ci-changes, secrets-scan (CI ran the rest on #3).

## Git state to expect
- `<wt>` clean at this handover's commit, on top of `9fd45d5`, which sits on `5b888ea` (main's merge of #3). Pushed to `origin/relay/iptv-20261101-214120`. `origin/main` = `5b888ea`; the branch is 2 commits ahead (docs only: `9fd45d5` and the handover).
- The repo **PRIVATE**; no PR open; `git -C "<wt>" config core.hooksPath` = `.githooks`.
- Before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.

## CI and the merge (every PR from now on)
1. **Scan:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (no output, exit 0 = clean).
2. Push while private; flip public **alone in its Bash call** (`gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`; on a 500, check `gh repo view Omarmarei/test-project --json visibility`); `gh pr create -R Omarmarei/test-project --body-file …`; wait ~20 s; poll `gh pr checks <N> -R Omarmarei/test-project --json name,bucket --jq …` in a bounded background loop (15 checks: 13 Actions with skips, Vercel's 2).
3. **Green:** `gh pr merge <N> -R Omarmarei/test-project --merge` **alone in its call, while still public** (the ruleset checks `gate` only while public); confirm `gh api repos/Omarmarei/test-project/pulls/<N> --jq .merged`; then flip private alone in its call. A known flake: `gh run rerun <id> --failed` once, then merge.
4. If the merge touched `apps/web`: `gh api repos/Omarmarei/test-project/commits/<sha>/status` until Vercel is success (about 1 minute), then a live check on lablo.net.
5. Fetch, `merge --ff-only origin/main`, tick, commit, push while private.

## Decisions taken (don't re-argue)
- **2026-12-10, Omar:** "always merge without my confirmation" (above). The history rewrite into `test-project` (iptv-34).
- **Step 89:** the low findings of 89h stay listed for a later polish step if Omar wants one; the fields' line stays 1.63:1 until he asks (he didn't take the point up when he said merge).
- **Decision 20:** One (1 TV, US$12.99) and Home (5 TVs, US$24.99), paid once, replace the pass and the lifetime; RELAY Phase 23, step 90. The study's suggestions aren't his decisions.
- **Decision 18:** every merge to `main` deploys production; migrations additive and each needs his word; free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net. **Domains:** `lablo.net`, the relay `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **New (leg 444):** a GitHub API outage can look like a flake: probe with `POST repos/Omarmarei/Lablo-docs/pulls -f head=no-such-branch-444 …` (500 = down, 422 = back; it creates nothing). Never leave the repo public while waiting.
- **New (leg 444):** `apps/web` live check without a paired TV: `node "<wt>/artifacts/444-tools/live-shots.mjs" <outdir>` (en and ar, home `/p` `/r` `/h`, styles in its JSON), `python artifacts/444-tools/montage.py <dir> <out.png> <shots…>` for one sheet. Scripts under `artifacts/` resolve the worktree's `node_modules`.
- Foreground `sleep` in Bash is refused: wait with `run_in_background` and an `until` loop.
- `apps/web/test/helper-tvs.test.ts` calls `/r`'s and `/h`'s components as plain functions: effects go in `RemotePage.tsx`.
- Git Bash rewrites `/path` arguments for Windows programs: `MSYS_NO_PATHCONV=1`. `python -I` ignores `PYTHONIOENCODING`: `sys.stdout.reconfigure(encoding="utf-8")`.
- `pnpm --dir apps/web start` (port 3100) survives TaskStop: find the listener, `taskkill /T /F`.
- **No `jq` in Git Bash:** `gh … --jq`. Never run prettier; `git commit -F`; no `cd X && …` compounds; never end a reply on a status line without a tool call or a background task running.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` (code changes), eslint on the touched files, rights-names after `git add`, `git diff --cached --name-only`.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161 (step 91), reminders.spec.ts:90 (once); under load phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, licence-phone-api.spec.ts:107.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **The LG:** goes to standby without warning; mute Lablo after every launch; ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`: read them only in commands that print names and shapes.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production migrations, production data writes and SQL writes need Omar's word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The fields' line** (1.63:1, below WCAG's 3:1): open, his call if he wants it stronger.
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV); record its answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake.
- **Pricing (decision 20) is step 90.** He enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` (checklist item "The prices (decision 20)").
- **Step 89:** the mark is provisional until he gives a logo; the French and Spanish words are drafts for the reviewers; Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Paymentwall's reply; when it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer; the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 445 is next, 56 left.
