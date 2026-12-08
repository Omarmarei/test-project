# Lablo IPTV: relay leg 415 opening prompt (written 2026-12-09 by leg 414)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-413 did 87a1 to 87f1 (all merged).
- **Leg 414 (2026-12-09): 87f2 finished and merged.**
  - `528ffbe`: the reminders box on `/buy?h=&m=`, `RemindForm`'s focus fix, the e2e. `ffa4409`: three gap tests from the mutation run and an e2e step for a refused address.
  - PR #414 went 11/11 green on the first run and merged as `2137ede`. Main's ffmpeg run is green, and the repo is private again.
  - `ef09ee2` ticked 87f2 (RELAY.md line 5163) and added the progress row; this handover's commit follows it.
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md line 5181 (87g1)** and **lines 5000-5025** (step 87's design: line 20 covers the TV-store buyers, line 26 the budgets). Grep; don't read the whole file.
- **For 87g1:**
  - `packages/data/src/licence-service.ts`: `seats()` at ~540-580 is the shape to copy (it POSTs `{tvId, secret, householdId, auth}`); the handler table is at ~827.
  - `packages/data/src/licence.worker.ts`: the worker's handler.
  - `apps/tv/src/licence/screens/licence-page.ts:41`: `LICENCE_ACTIONS`.
  - `apps/tv/src/licence/screens/phone.ts:56`: `phoneLink(base, household, lang)` appends `&m=`.
  - The protocol is done (87f1): `mailLinkRequestSchema` and `mailLinkResponseSchema` (`{token, exp}`), plus `MAIL_LINK_TOKEN` in `packages/protocol/src/licence.ts:219-232`.
- **Memory:** iptv-tv-bundle-polyfills (budgets: licence worker 120 of 150 KB, `licence.js` 64 of 200, main.js tight), iptv-data-layer-test-gotchas, iptv-store-build-test-copy, mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` shows this handover's commit (`docs: leg 415 handover…`), then `ef09ee2`, then `2137ede` (the merge of PR #414).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **87g1 (TV: the link):**
   - `licence-service.mailLink()` posts to `/v1/licence/mail-link` and answers `{token, exp}`, or a refusal or 503 the way `seats()` reads them. Add its worker handler and a `mail` action in `LICENCE_ACTIONS`.
   - `phoneLink` appends `&m=<token>` when the TV has a live link. The server checks it for the household, so a stale one only means no box.
   - Put the budgets in the progress row. **Done when:** standard done (unit tests, `pnpm typecheck`, `pnpm lint`, mutation with controls, the TV bundle budgets, rights-names, scan, PR with 11 checks, merge, `git merge origin/main`, tick, row).
3. **Then 87g2** (TV: the screen) if the leg is light; otherwise hand over.
4. **CI and the merge:** the scripts are in `C:/Users/Omarm/.claude/jobs/2d66707d/tmp/` (`scan.sh <wt>`, `poll.sh <pr> 11`, `wait-runs.sh <run ids>`). Copy them to your job tmp.
   1. Run the scan.
   2. Flip the repo public, alone in its call, and read the visibility in a bounded loop.
   3. Push, open the PR, then confirm 11 checks in a bounded loop.
   4. Run `poll.sh` in the background.
   5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
   6. Wait for main's `ffmpeg packages` run (`gh run list --commit <merge sha>`).
   7. Flip the repo private, alone in its call.
   8. `git fetch`, then `git merge origin/main`. Tick, add a progress row, commit with `git commit -F`, and push while private.

## Verified vs not
- **Verified in leg 414 (green):**
  - web unit 1977, web DB 592, `pnpm typecheck`, `pnpm lint`, rights-names;
  - e2e remind.spec (15) and buy.spec, 33 together, after a fresh `build:web`;
  - `artifacts/mutate87f2.py` 50/50, each e kill checked against its intended assertion;
  - CI 11/11.
  - Screenshots looked right: the Arabic buy box at 320 px, the French `/remind` at 320 px.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak (after the mock's pacing fix), holding LEFT, a large guide, the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API).
- **Migrations:** none in 87f. `20261208120000_buyer_mail` has run only on local and CI test databases; production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 412:**
  - **The household's buy order body stays its three keys.** The box posts `{email, lang, t}` to `/v1/buyer/remind` as its own request.
  - **A dead link gets 404,** else 202 whoever the address belongs to.
  - **`mail-link` doesn't check for a licence.**
  - **The 48 h sweep** is in the daily job.
- **Leg 413:**
  - **`/remind` has no form where the server can't mail** (`sub.pressUnavailable`).
  - **A link of the wrong shape is `dead` at once,** with no request.
  - **`remind.confirm.dead` names no hour count.**
  - **The pages import `MAIL_LINK_TOKEN`** from `@lablo/protocol`.
- **Leg 414:**
  - **The buy box sits before the offers** (Buy leaves the page, and Paymentwall's way back drops `m`). It has its own heading (`buy.remindTitle`) and line (`buy.remindLine`: "Send it before you pay").
  - **No box on `?paid=1`.**
  - **The privacy line is `buy.privacy` while the box shows.**
  - **The phone pages' text fit is 412 and 320 px:** there is no "Larger text" on the web.

## Gotchas
- **From leg 414:**
  - **`ref.focus()` right after a `setState` that moves the element does nothing** (React hasn't committed). Focus in a `useEffect` keyed on the state (memory iptv-ui-test-gotchas, "Leg 414").
  - **Pages built without a browser need their e2e before mutation.**
  - **In e2e, mail links use the request origin:** regex the path out of `/dev/mail` text.
  - **`/v1/buyer/confirm` is idempotent:** a second press answers done.
  - **A TV in a household for web e2e:** remind.spec's `tvHome` (memory iptv-web-backend-gotchas, "Leg 414").
  - **Web mutation e mutants take 35-85 s each.**
  - **The scan flags `192.168.1.x` only in old handover notes** (accepted, as main has others).
- **From leg 413:**
  - **Races:** `racing()` wraps `client`, so another request runs between the look and the write. Prisma 7 raises P2002 and P2025 there.
  - **Household sweeps need `"householdId" IS NOT NULL`.**
  - **`.web` files run one at a time.**
  - **React static markup keeps `autoComplete` camelCase.**
  - **`artifacts/` is gitignored:** mutation scripts stay local.
  - **Patch scripts go in Write'd files.**
- **From leg 412:**
  - **Build French NBSP with `chr(0xA0)`** in Python patches.
  - **A new `LICENCE_LIMITS` key** breaks licence.web's pin. **A new `DailyCounts` field** needs its zero.
- **From legs 403-411:**
  - Every site page is `noindex`.
  - Split a stateless `…Body` from the hook shell for VNode tests.
  - Use `await expect(locator).toHaveAttribute(…)`.
  - `/dev/mail?to=` lists every mail to that address.
  - Seed `timestamp(3)` columns as UTC ISO text.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - remind.spec's cron tests are serial.
  - Mutation e groups leave `.next` from the last mutant: run `build:web` after.
  - A PR run outlives the private flip.
  - **Test commands:**
    - Web unit: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB: `pnpm test:web <name>.web`.
    - e2e: `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
    - TV unit tests: see memory iptv-data-layer-test-gotchas.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked: use bounded loops.
  - Never run prettier.
  - Commit through `git commit -F`.
  - French: U+00A0 before `:`, U+202F before `?`.
  - Keep the repo publish-safe: TEST-NET addresses, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Run heavy commands one at a time. Never edit sources while a mutation or e2e run is going.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts.
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.
  - Wait for the whole run, then `gh run rerun <run> --failed` once.
  - The TV e2e shards run only when TV files change (path filter). 87g1 will run them (about 15 min alone).

## Working rules
- **Git:**
  - Never call EnterWorktree. Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, on branch `relay/iptv-20261101-214120`.
  - The main checkout's `.wrangler/` is not ours.
  - Use a scoped `git add`, then `git diff --cached --name-only`.
  - The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
  - Don't push while a PR from this branch is open.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TVs:**
  - The LG only while it answers, muted after every launch.
  - The Samsung stays set aside until Omar says it's on.
  - Never ask Omar to act at a TV.

## Open decisions and gates
All of these are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms.
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider, and `CRON_SECRET` with the Cron Jobs page check.
- 84h's native reviewers: the French and Spanish drafts now also cover `remind.ask.*`, `remind.confirm.*`, `buy.remindTitle` and `buy.remindLine`.
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87g1, 87g2 and 87h (about 3-4 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
