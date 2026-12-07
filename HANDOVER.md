# Lablo IPTV: relay leg 375 opening prompt (written by leg 374, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-373:** every step up to 82e merged (PR #380 = `87474dc`); 82f built in the harness (`41f73af`).
- **Leg 374 (this one): 82f finished, merged and ticked.** PR #381 merged as `faea882` (CI 10/10 first attempt); tick commit `cf3891c`, pushed.
  - **Pins:** `test/engines-looks.test.ts` (9 tests) pins the harness's looks to tokens.css, to the app's own player memory (the seeds both ways), to live-state's rows and grid, to the logo CSS, the compact guide and the probe's selectors. The root `tsconfig.json` got `"jsx": "react-jsx", "jsxImportSource": "preact"`.
  - **Walk tests** in onboarding.test.ts: `lookSteps`, look failures, the compact guide, `seedProfile` (error and success paths).
  - **Chromium 68:** the first run stopped the English walk at the first look (Arabic faces never load on a screen with no Arabic text). Fixed with `WalkStep.fonts` / `fontsSettled(fonts, scripts)`: English looks wait for Latin only. The second run: all 44 runs as expected; `seed-css-no-themes` caught by the light and contrast looks' colours.
  - **Mutation 53/53** (`artifacts/mutate82f-list.py`, list first; s08 survived as predicted and got a test).
  - Memory index MEMORY.md compacted from 20.3 KB to 16.3 KB (long lines' old text kept at the end of their topic files).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: step 83, growth links (web), 3 legs. Refine it first.**

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4485-4503** (step 83: 83a landing page, 83b share and rate, 83c email opt-in, and its "Refine first against" list).
2. docs/PLAN-2.md **§6.13** (line 423 on, "Growth links (#13, web): 3 legs"); read only that section.
3. The files 83's refine list names, narrowly (grep before reading whole files):
   - `apps/web/src/app/` (the routes there; is there a `/` page yet?);
   - `apps/web/src/phone/` (the success screen and the catalog);
   - `apps/web/next.config.ts` (the CSP);
   - `apps/web/test/web-db.ts` and `database.web.test.ts` (the guard tests on `email`);
   - `packages/protocol/src/legal.ts`.
4. Memory:
   - **iptv-web-backend-gotchas** (Next 16, Prisma 7, e2e:web's servers, CSP lists, the phone page);
   - **iptv-legal-and-web-test-gotchas**;
   - **iptv-rights-names-rule**;
   - **iptv-research-doc-method** only if the refinement needs store-link facts.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` clean; `log --oneline -3` shows the leg-374 handover commit, then `cf3891c` (tick), `faea882` (merge);
   - `origin/main` is `faea882`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The Samsung smoke is due at this leg (375)**, only if the TV answers by itself (memory iptv-samsung-tv: rescan :8001 on the hotspot); skip it and say so if it is silent. Never ask Omar to act at the TV.
3. **Refine 83 against the code**, then write the refinement under 83 in RELAY.md (what exists, what each of 83a-83c changes, its tests). Points to settle:
   - 83a: the stores' links as a config list (no store IDs exist yet: Samsung Partner and LG Seller are on Omar's checklist), en/ar with RTL, the privacy note's text from legal.ts or its page;
   - 83b: Web Share with a copy-link fallback; "Rate Lablo" picks the store by the TV's platform word (where does the phone page learn it?);
   - 83c: a `Subscriber` table is a **schema change**: write the Prisma migration and test it locally (e2e:web's database) only. Production migrations are step 34's and need Omar's word. The provider sits behind an interface with a fake. The guard tests allow `email` only in that table, and legal.ts must say so (the legal text may need counsel: check omar-checklist §3 before writing privacy wording).
4. **Build 83a** (likely one leg), then 83b and 83c in later legs. Each sub-step: tests, typecheck, lint, the related e2e:web specs, PR routine, merge on green, tick.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed, equal to origin/main plus the tick and handover commits.
- Commits: the leg-374 handover commit, `cf3891c` (tick 82f), `faea882` (= origin/main, merge of PR #381), `714cb7d`, `f9e5a3c`, `dcb3b49`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `dist/` (built at 82f's code, which changed no bundle); `artifacts/engines/` (82f's Chromium 68 shots, `onboarding-chrome68-*-look-*.png`, `*-guide-compact.png`); `artifacts/mutate82f*`.

## Verified vs not
- **Verified:** 82f on Chromium 68 (both platforms, both languages, `--self-test`); units, pins, typecheck, lint; mutation 53/53; CI 10/10.
- **Not yet:** step 83 (nothing started). Real TVs (option C).
- Migrations and deploys: none. DoD stages 3-4 are N/A until step 34.

## Gotchas (this leg's are in memory too)
- **Root test/ imports (leg 374):** a root test importing app modules that reach `@lablo/ui` (live-state, guide-state, appearance, player-memory) needed JSX in the root tsconfig (now there). The root has no `@lablo/ui` dependency: import `../packages/ui/src/index`.
- **Old-engine walk fonts (leg 374):** a measured screen with no Arabic text never loads an Arabic face on 68. A new measured step reached by relaunch should name the scripts it draws (`WalkStep.fonts`).
- **Mutation (leg 374):** unit-only mutants run ~5 s each: pages of 15-20 per foreground call. List a mutant even when you predict it survives; a survivor means a missing test.
- **Mutation lessons (leg 372):** check that the mutant's branch runs; mutate to a wrong *valid* value; read the fixtures while writing the list. Runner shape: `artifacts/mutate82f-list.py` builds `mutate82f.py` from `mutate82c3.py`'s head and tail (`python -I -X utf8 artifacts/mutate82f.py patterns | run <prefixes>`). For e2e:web mutants see `mutate82e-list.py` and memory mutation-script-windows (web mutants need `build:web`).
- **test/engines-onboarding.test.ts:193 pins guide-state.ts's `GUIDE_VISIBLE` line word for word**, and literals in GuideGrid.tsx, e2e/guide-grid.ts, LiveApp.tsx, live-state.ts. test/engines-looks.test.ts pins `testId="channels"` (twice in LiveApp.tsx), VirtualGrid's `data-columns`/`z-vgrid` markup, ListRow's class names, tokens.css's theme selectors, ListRow.css/live.css logo widths and themes.spec.ts's `COLOURS` lines. Never refactor those expressions.
- **Sizes after 82e (Tizen):** main.js 477.9 of 500, settings.js 194.0 of 200 (tight), en-settings.js 25.4. 82f changed no bundle; 83 is web-only (apps/web), so TV budgets should not move.
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. For each: `gh run rerun <run> --failed` after the run ends; read the failed shard with `gh run view <run> --log-failed > file`, grep `✘` and `Error:`. A web-touching PR runs the `web` job (not skipped as in #381).
- **CI times at PR #381:** e2e 1/2 15 min, 2/2 25 min (cap 35), engines 14 min (the looks added ~3), unit 4, lint 2.
- **Python patch scripts** go in job tmp via Write. Heredocs only for plain memory text.
- **Still true:** pictures on `--color-plate`, text over a picture `--color-on-scrim`; worker code has no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread; never run prettier; commit messages via `git commit -F` with a job-tmp file; the merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/445afbe0/tmp/scan.sh` and `poll.sh` into your job's tmp (`C:/Users/Omarm/.claude/jobs/e06b3132/tmp/` has them too). The crypto test vectors' base64 is expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. Wait ~20 s, run `poll.sh <n>` in the background, and confirm 10 checks (skipped ones count).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:** no secrets or personal data; addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237); no rights-holder names; never call Paymentwall's or Cloudflare's API, or a real email provider's; never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action (a deploy, a production migration such as 83c's `Subscriber` table) needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none.

Choices inside the plan that Omar can change (from 82f): the looks are seeded, not keyed through the Appearance rows; four looks with the layouts spread over the themes; English looks wait for Latin faces only; one extra self-test seed (CI's engines job went from 11 to 14 min). Earlier ones (82c-82e) are in RELAY.md.

Still waiting on Omar: §2's calls, §3's privacy line and counsel, §5's 50 live rooms per address, §1's no-ID question, §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **Remaining build:** 83, growth links (3 legs); 84, French and Spanish (8); 85, paid-app texts; 86, regression and the release build. About 45 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 374 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
