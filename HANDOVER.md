# Lablo IPTV: relay leg 376 opening prompt (written by leg 375, 2026-12-07)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America. **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-374:** every step up to 82f merged (PR #381 = `faea882`).
- **Leg 375 (this one): step 83 refined, 83a done, merged and ticked.**
  - **Refined:** RELAY.md lines 4492-4494 (what exists, choices Omar can change) and a "Builds" list under each of 83a, 83b, 83c.
  - **83a, the landing page `/`:** `apps/web/src/app/page.tsx`, `apps/web/src/home/HomePage.tsx` and `home.css`, `apps/web/src/server/store-pages.ts` (`storePages(env)` from `LABLO_STORE_TIZEN`/`LABLO_STORE_WEBOS`, https only, else null), `home.*` words in `apps/web/src/phone/catalog.ts`, `page('/', phoneCsp(null))` in next.config.ts. Runbook web.md's env table and omar-checklist's step-34 list name the two env vars.
  - **Tests:** `apps/web/test/home.test.ts` (11), the header tests in phone-catalog.test.ts and remote-origin.test.ts name `/`, e2e `apps/web/e2e/home.spec.ts` (5). The e2e:web server gets `E2E_STORE_ENV` (Samsung's page only, `apps/web/test/web-db.ts`).
  - **Mutation 27/27** (`artifacts/mutate83a-list.py`: 23 unit, 4 e2e). Full unit suite 15,669. PR #382 merged as `0ac72d9` (CI 10/10 first run; `web` 15 min). Tick commit `f811520`, pushed.
  - **Samsung smoke (due at 375):** skipped. The PC is on home Wi-Fi (192.168.1.x) and the TV is silent at 10.50.231.x (`000`, exit 28).
- **81h stays unticked** (`[needs TV]`, option C: the TV checks wait until the build-out is done).
- **Next: 83b, share and rate.** Then 83c, the email opt-in (may split into 83c1 server and 83c2 pages).

## Read first (narrow: memory relay-leg-context-budget)
1. RELAY.md lines **4485-4528** (step 83: the refinement at 4492-4494, 83b at 4506-4515, 83c at 4516-4528). Don't read the whole file.
2. For 83b, only these places:
   - `packages/protocol/src/pairing.ts` lines 95-130 (`PAIR_STATUSES`, `pairStatusRequestSchema`, `pairProgressResponseSchema`); `wire.ts:65-67` (`PLATFORMS`, `platform`); `packages/protocol/src/samples.ts:329-331` (the pair.status samples).
   - `packages/data/src/pair-service.ts` lines 98-104 (`PairServiceOptions`), 280-295 (`status()`: the hand-built body `'{"status":"' + status + '"}'`), 412-420 (`pairHandlers`). The pair worker (`pair.worker.ts:15`) is built with only a transport, so the platform has to come from the caller: `apps/tv/src/pairing/pair-state.ts:233` (`to.status(status)`). The licence code gets it from `build.platform` (`apps/tv/src/licence/licence-schedule.ts:368-371`).
   - `apps/web/src/server/pair.ts` lines 288-300 (`pairProgress`) and 350-369 (`pairStatus`); `apps/web/prisma/schema.prisma` lines 27-54 (`PairSession`).
   - `apps/web/src/phone/PhonePage.tsx` lines 520-550 (`ProgressView`'s done view); `apps/web/src/phone/state.ts` lines 34-46 and 90-100 (the `done` view); `apps/web/src/app/p/page.tsx` (29 lines: the page passes props, and will pass `storePages()`).
   - `apps/web/src/server/store-pages.ts` (32 lines) and `apps/web/e2e/phone.spec.ts`: grep its done-view tests first.
3. Memory:
   - **iptv-web-backend-gotchas** (grep "migration", "Prisma", "e2e:web");
   - **iptv-legal-and-web-test-gotchas** (leg 375's section);
   - **iptv-tv-bundle-polyfills** (83b touches TV code: main.js 477.9 of 500);
   - **iptv-zod-protocol-gotchas** (protocol changes reach the TV workers).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean, and `log --oneline -3` shows the leg-375 handover commit, then `f811520` (tick), then `0ac72d9` (merge).
   - `origin/main` is `0ac72d9`, and `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The Samsung smoke is not due** (next at 380).
3. **Build 83b** as RELAY 4506-4515 says:
   - **Protocol:** an optional `platform` on the status request and on the progress's `done`. Add samples with it, without it, and with a bad one.
   - **TV:** `status(status, platform)` through the handlers; the body built by hand (no `JSON.stringify` in TV code); the platform from the build. Check the budgets after `pnpm build:tv`.
   - **Server:** a nullable `PairSession.platform`, through a Prisma migration (`pnpm --dir apps/web exec prisma migrate dev --name pair_platform` against the local Docker database only; never `migrate deploy`). `pairStatus` writes it and `pairProgress` returns it. Production migrations are step 34's and need Omar's word.
   - **Phone:** on `ok` and `joined` only. "Share with family": `navigator.share`, then the clipboard ("Link copied"), then a selectable link. "Rate Lablo": that platform's store page from `storePages`, passed by `/p`; with no platform or no page for it, no button. Words in en and ar.
   - **Tests:** unit tests (protocol, pair-service, the route, state.ts); e2e phone.spec.ts with a stubbed `navigator.share`, the copy fallback, and rate per platform (the e2e server has Samsung's page only; LG's case is "no button"). Also the text fit at 412 and 320.
   - Then mutation (list first), typecheck, lint, the full unit suite, the related e2e:web specs, the PR routine, merge on green, and the tick.
4. **83c** in later legs: a `Subscriber` table, routes, the `MailSender` fake, the form on `/`, the guard test and legal.ts. Read 4516-4528 first.

## Git state to expect
- Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. It equals origin/main plus the tick and handover commits.
- Commits: the leg-375 handover commit, `f811520` (tick 83a), `0ac72d9` (= origin/main, merge of PR #382), `04f6b11` (83a), `0dc789f`.
- Nothing uncommitted. No PR open. The repo is PRIVATE. Nothing is running. Nothing is in production.
- The main checkout `D:/Claude Code PlayGround/IPTV` was never touched (its `.wrangler/` is untracked and not ours).
- Gitignored but present: `apps/web/.next` (a clean build of `0ac72d9`'s web code); `artifacts/screenshots/home-*.png`; `artifacts/mutate83a*` (the list, the runner, `mutate83a-out/`).

## Verified vs not
- **Verified:** 83a's page on `next start`, en and ar, at 412 and 320 px. I looked at `home-en-412.png` and `home-ar-320.png`. Units, header tests, typecheck, lint, rights-names, mutation 27/27, CI 10/10.
- **Not yet:** 83b and 83c. Real TVs (option C). No store has a page for Lablo, so production `/` will show both TVs as "Coming soon" until step 34 sets the env.
- Migrations and deploys: none. DoD stages 3-4 are N/A until step 34. 83b's and 83c's migrations are local only until then.

## Gotchas (this leg's are in memory too)
- **apps/web unit tests have no DOM:** use `renderToStaticMarkup` and the tree reader in `apps/web/test/home.test.ts` (`parse`, `El`).
- **A new page in next.config's `pageHeaders`:** update phone-catalog.test.ts' `headersWith` AND remote-origin.test.ts' source list.
- **e2e:web locally:** after a plain `pnpm build:web`, run `pnpm e2e:web --project=phone <specs> --workers=2` WITHOUT `LABLO_E2E_R2_ACCOUNT_ID`. With it, legal.spec.ts expects an R2 origin the build lacks.
- **Web e2e mutants take ~20 s each** (Turbopack caches `next build`). The runner's command is `pnpm -s build:web && pnpm -s e2e:web --project=phone <spec> ...`. Rebuild afterwards: `.next` keeps the last mutant.
  - The runner matches names by prefix: `run c` also runs `control-e`. Name groups so prefixes don't collide, or pass full names.
- **The e2e `requests` fixture** fails any test that asks another origin for anything, so never click a store link: check its `href`.
- **A protocol change reaches the TV's workers:** no zod in workers (schema-free subpaths); the pair worker's body is built by hand.
- **Known CI flakes:** web's phone-remote-api.spec.ts:260; XX:59 text-fit and reminders; player-media.spec.ts:937. For each, wait for the run to end, then `gh run rerun <run> --failed`. A PR that touches TV code (83b does) runs the e2e shards and the engines too (e2e 1/2 ~15 min, 2/2 ~25, engines ~14).
- **Python patch scripts** go in job tmp via Write. Heredocs only for plain memory text.
- **Still true:**
  - pictures on `--color-plate`, text over a picture `--color-on-scrim`;
  - worker code has no zod, `.split(`, `Map`, `Set`, `new RegExp` or array spread;
  - never run prettier;
  - commit messages via `git commit -F` with a job-tmp file;
  - the merge and each visibility flip run alone in their Bash call.

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, then check `git diff --cached --name-only`. Run rights-names (`pnpm --dir <wt> exec vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR.
- **PR routine:**
  1. Secrets scan on `origin/main..HEAD`: copy `C:/Users/Omarm/.claude/jobs/366ad7e9/tmp/scan.sh` and `poll.sh` into your job's tmp (also in `C:/Users/Omarm/.claude/jobs/445afbe0/tmp/`). The crypto vectors' base64 and test URLs on `store.example` are expected.
  2. Push while the repo is private.
  3. `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`, alone in its Bash call.
  4. Check the visibility says PUBLIC, then `gh pr create`.
  5. Run `poll.sh <n>` in the background and confirm 10 checks (skipped ones count).
  6. On green, `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
  7. Confirm no run is in progress or queued.
  8. Flip private, alone in its call.
  9. Fast-forward the relay branch to the merge commit, then make the tick commit.
- **Publish-safe repo:**
  - no secrets or personal data;
  - addresses only TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (next free 10.237);
  - no rights-holder names;
  - never call Paymentwall's, Cloudflare's or a real email provider's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action (a deploy, or a production migration such as 83b's `PairSession.platform` and 83c's `Subscriber`) needs Omar's one-word OK.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added one line: step 34's `LABLO_STORE_TIZEN` and `LABLO_STORE_WEBOS`, to set once each store lists the app.

Choices inside the plan that Omar can change (RELAY 4494):
- the store links are env config;
- a TV with no store page shows "Coming soon";
- the landing page reuses legal.ts's sentences;
- 83b's platform rides the TV's status POST;
- share sends the landing page's address;
- unsubscribe deletes the row.

Still waiting on Omar: §2's calls, §3's privacy line and counsel (83c's privacy section will be draft text added there), §5's 50 live rooms per address, §1's no-ID question, and §6's step-34 migrations.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **Remaining build:** 83b and 83c (about 2-3 legs); 84, French and Spanish (8); 85, paid-app texts; 86, regression and the release build. That is about 43 legs, plus 10-15 for the held TV checks. The cap is 500 (leg 375 of 500).
- **The relay watcher took a stale report at leg 360.** The suggested fix is in memory relay-stale-report-kills-leg; it's Omar's call.
- **No secret to rotate** is pending from this run.
