# Lablo IPTV: relay leg 416 opening prompt (written 2026-12-09 by leg 415)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-414 did 87a1 to 87f2 (all merged).
- **Leg 415 (2026-12-09): 87g1 finished and merged.**
  - `b1f7ea9`: the licence worker's `mailLink()`, the engine's `licenceMailLink`, the hosts' `mailLink`, "Buy on your phone" adding `&m=<token>` to its QR. `e760478`: `householdBody` checks the TV key and the household separately (closed a mutation survivor).
  - PR #415 went 11/11 green on the first run and merged as `e94379f`. Main's ffmpeg run is green, and the repo is private again.
  - `42b5a32` ticked 87g1 and added the progress row. This handover's commit follows it.
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md lines 5188-5189 (87g2 and its pointers)** and **lines 5000-5030** (step 87's design: the "TV-store buyers" line, the budgets). Grep; don't read the whole file.
- **For 87g2 (TV: the screen):**
  - `apps/tv/src/licence/screens/phone.ts`: `createPhone` (its QR through `encodeQr`, the screen push, `LICENCE_PHONE_SCREEN`) is the shape to copy for `screens/mail.ts`.
  - `apps/tv/src/licence/screens/BuyScreens.tsx:276`: `PhoneScreenView`, the model for `MailScreen.tsx`.
  - `apps/tv/src/licence/screens/licence-page.ts`: `LICENCE_ACTIONS` at line 41, `licenceActions` at line 112, the `onSelect` switch at ~line 310.
  - `apps/tv/src/licence/screens/LicencePage.tsx:19`: `BUTTONS`.
  - `apps/tv/src/licence/screens/licence.ts:101`: the screens list. `LicenceScreens.tsx:37`: the screen switch.
  - `apps/tv/src/licence/screens/household.ts`: `HouseholdHost.mailLink?()` gives `LicenceMailLinkResult`, which is `{ok: true, token, exp}` or `{ok: false, failure}`.
  - Words: `apps/tv/src/i18n/en-licence.ts` (~line 153, next to `licence.phone*`), plus `ar.ts`, `fr.ts` and `es.ts`.
  - Tests that pin things: `licence-page.test.ts:79` (`LICENCE_ACTIONS`), `e2e/text-fit.spec.ts` (~line 930, the licence-phone screen's text fit), `e2e/licence-phone-api.spec.ts` (the real API: the pattern for the TV-to-phone e2e).
- **Memory:** iptv-tv-bundle-polyfills, iptv-ui-test-gotchas ("Leg 415" at the end), iptv-text-fit-check, iptv-store-build-test-copy, mutation-script-windows, iptv-i18n-on-demand.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -3` shows this handover's commit (`docs: leg 416 handover…`), then `42b5a32`, then `e94379f` (the merge of PR #415).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **87g2 (TV: the screen).** A big step: plan a mid-step stop.
   - **The row:**
     - "Get reminders by email": the `mail` action in `LICENCE_ACTIONS` (moved here from 87g1), a `BUTTONS` entry, and `licenceActions`.
     - It shows only for a TV on a Lablo code with a pass: `view.household`, `state === 'licensed'`, and `ends !== null`.
     - It breaks the `LICENCE_ACTIONS` pin and any test that counts the page's buttons.
   - **The screen** (`screens/mail.ts` + `MailScreen.tsx`):
     - It asks `host.mailLink()` and shows the QR of `<base>/remind?t=<token>&lang=<pageLang>`, the address line, and Back/Close.
     - A failure gets a line: `refused`, `unknown` and `status` (a 503 is a server that can't mail yet), or `network`.
     - Check the URL with `qrFits`: a 51-character base gives `/remind?t=` + 101 + `&lang=xx`, so it fits easily.
   - **Words ×4:** "courriel" in French, "correo electrónico" in Spanish. French: U+00A0 before `:`, U+202F before `?`. The French and Spanish texts are drafts for 84h's reviewer.
   - **Text fit** at both sizes, en/ar/fr/es (memory iptv-text-fit-check).
   - **The TV e2e:**
     - Real API (`-c playwright.web.config.ts --project=tv`, after a fresh `pnpm build:web`, Docker Postgres up).
     - Path: the QR's link opened on a phone, an address sent, then the confirm mail at `/dev/mail?to=`.
     - Add the new spec to both `playwright.*.config.ts` lists (the `chromium` testIgnore and the web `tv` testMatch).
     - "Press these keys" for Omar's checklist, if the step's design asks for it.
   - **Then the standard done:** unit, `pnpm typecheck`, `pnpm lint`, mutation with controls, budgets, rights-names, scan, PR (11 checks), merge, `git merge origin/main`, tick, row.
3. **Then 87h** (texts and docs, 1-2 legs).
4. **CI and the merge:** the scripts are in `C:/Users/Omarm/.claude/jobs/faf27a2c/tmp/` (`scan.sh <wt>`, `poll.sh <pr> 11`, `wait-runs.sh`). Copy them to your job tmp.
   1. Run the scan.
   2. Flip the repo public, alone in its call, and read the visibility in a bounded loop.
   3. Push, open the PR, then confirm 11 checks in a bounded loop.
   4. Wait in bounded foreground loops of about 9.5 minutes each (`gh pr checks … --json bucket`). CI took about 23 min, with `web` the longest at 20 min.
   5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
   6. Wait for main's `ffmpeg packages` run.
   7. Flip the repo private, alone in its call.
   8. `git fetch`, then `git merge origin/main`. Tick, add a progress row, commit with `git commit -F`, and push while private.

## Verified vs not
- **Verified in leg 415 (green):**
  - the whole unit suite (544 files, 20,595), `pnpm typecheck`, `pnpm lint`, rights-names;
  - e2e `licence-phone-api.spec.ts` (en and ar, real API) and `licence-phone.spec.ts` (stand-in);
  - `artifacts/mutate87g1.py` 25/25, 4 controls;
  - CI 11/11 (relay skipped by the path filter).
- **Budgets (Tizen):** main.js 481.2 of 500 KB (webOS 469.1), licence.js 64.4 of 200, licence worker 121.2 of 150, query worker 146.0 of 150, sync worker 153.0 of 160, settings.js 173.8 of 200.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak (after the mock's pacing fix), holding LEFT, a large guide, the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API).
  - The buy QR's `&m=` on a real TV: not yet, because TV checks wait until the build-out is done.
- **Migrations:** none in 87g1. `20261208120000_buyer_mail` has run only on local and CI test databases; production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 415:**
  - **The buy QR asks the mail link at every showing,** after the create and the id. The Buy screen stays busy meanwhile.
  - **Any failure means the plain link,** with no line: the purchase matters more than the box.
  - **A 503 reads as `status`:** no separate "unavailable" failure.
  - **The `mail` action moved to 87g2** with its row, screen and words.
  - **Step 34's API base must be 51 characters or fewer** (RELAY step 34 notes it): the QR holds 213 bytes.
- **Leg 414:**
  - **The buy box sits before the offers.** It has its own heading and line.
  - **No box on `?paid=1`.**
  - **The privacy line is `buy.privacy` while the box shows.**
  - **The phone pages' text fit is 412 and 320 px.**
- **Leg 413:**
  - **`/remind` has no form where the server can't mail.**
  - **A link of the wrong shape is `dead` at once.**
  - **The pages import `MAIL_LINK_TOKEN`** from `@lablo/protocol`.
- **Leg 412:**
  - **The household's buy order body stays its three keys.**
  - **A dead link gets 404,** else 202.
  - **`mail-link` doesn't check for a licence.**
  - **The 48 h sweep** is in the daily job.

## Gotchas
- **From leg 415:**
  - **A worker fetch that the e2e stand-in answers with 404 logs no `trackErrors` console error,** so a new worker route needs no stand-in answer unless a test reads it.
  - **Root e2e specs run against the real API under `-c playwright.web.config.ts --project=tv`,** with the TV on the vite dev server: no `build:tv`, but `build:web` must be fresh.
  - **Mutation `m` group** (main.tsx wiring): run the real-API e2e, about 20-40 s a mutant.
  - **A ternary that already returns null makes a later null check redundant:** mutation finds it. Write the checks one after another instead.
- **From leg 414:**
  - **`ref.focus()` right after a `setState` that moves the element does nothing:** focus in a `useEffect` instead.
  - **In e2e, mail links use the request origin:** regex the path out of `/dev/mail` text.
  - **A TV in a household for web e2e:** remind.spec's `tvHome`.
  - **Web mutation e mutants take 35-85 s each,** and they leave `.next` from the last mutant: run `build:web` after.
  - **The scan flags `192.168.1.x` only in old handover notes** (accepted, as main has others).
- **From leg 413:**
  - **Races:** `racing()` wraps `client`. Prisma 7 raises P2002 and P2025 there.
  - **`.web` files run one at a time.**
  - **`artifacts/` is gitignored:** mutation scripts stay local.
- **From leg 412:**
  - **Build French NBSP with `chr(0xA0)`** in Python patches.
- **From legs 403-411:**
  - Every site page is `noindex`.
  - Split a stateless `…Body` from the hook shell for VNode tests.
  - Use `await expect(locator).toHaveAttribute(…)`.
  - `/dev/mail?to=` lists every mail to that address.
  - Never import a server module that pulls in `db.ts` into an e2e spec.
  - remind.spec's cron tests are serial.
  - A PR run outlives the private flip.
  - **Test commands:**
    - Web unit: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB: `pnpm test:web <name>.web`.
    - Phone e2e: `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>`, after `pnpm build:web`.
    - TV unit: `pnpm --dir <wt> exec vitest run apps/tv/src/...`.
    - TV e2e (stand-in): `pnpm exec playwright test --project=chromium e2e/<spec>`.
- **Still true:**
  - Never end a reply on a status line without a tool call.
  - Foreground `sleep` chains are blocked: use bounded loops.
  - Never run prettier.
  - Commit through `git commit -F`. Patch scripts go in Write'd files or `python -I -X utf8 -` heredocs, with `newline=''`.
  - French: U+00A0 before `:`, U+202F before `?`.
  - Keep the repo publish-safe: TEST-NET addresses, example.com, no rights-holder names.
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Run heavy commands one at a time. Never edit sources while a mutation, e2e or full unit run is going.
- **Known CI flakes:**
  - XX:59 text-fit and reminders; relay load counts.
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161.
  - Wait for the whole run, then `gh run rerun <run> --failed` once.
  - The TV e2e shards run when TV files change, about 13-14 min each.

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
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider, `CRON_SECRET` with the Cron Jobs page check, and now an API base of 51 characters or fewer (87h should add this one to the checklist).
- 84h's native reviewers: the French and Spanish drafts now also cover `remind.ask.*`, `remind.confirm.*`, `buy.remindTitle`, `buy.remindLine` and 87g2's TV words.
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider, `CRON_SECRET` and a short API domain.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. 87g2 and 87h (about 3 legs).
  2. Step 34 (his).
  3. The Samsung checks, when he says it's on.
  4. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
