# Lablo IPTV: relay leg 417 opening prompt (written 2026-12-09 by leg 416)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-415 did 87a1 to 87g1 (all merged).
- **Leg 416 (2026-12-09): 87g2 partial.** The context check stopped it after the code and the e2e were green, before the mutation run and the PR.
  - `421dd6c`: the screen, the row and the words. `03666e7`: the e2e, text fit, the shorter Spanish label, and the Samsung spec's fix. `b447f1e`: RELAY.md's "Leg 416: partial" note under 87g2 and the progress row. This handover's commit follows it.
  - **Nothing from leg 416 is pushed. No PR is open.**
- **The repo is PRIVATE.** **Nothing is deployed and no production migration has run.** DoD stages 3 and 4 stay N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md under 87g2:** grep `Leg 416 (2026-12-09): partial` and read that block (about 14 lines: what is done, then "Left, in order"). Read nothing else of RELAY.md.
- **The code to mutate** (read these, nothing around them):
  - `apps/tv/src/licence/screens/mail.ts` (about 200 lines, all of it).
  - `apps/tv/src/licence/screens/MailScreen.tsx` (about 105 lines).
  - `apps/tv/src/licence/screens/licence-page.ts`: `licenceActions` (~line 115) and the `mail` block before `actions` (~line 290).
  - The tests: `apps/tv/src/licence/screens/mail.test.ts`, `e2e/licence-mail-api.spec.ts`.
- **A mutation script to copy:** `artifacts/mutate87g1.py` (local, gitignored): its group layout, controls and runner.
- **Memory:** mutation-script-windows, iptv-tv-bundle-polyfills, iptv-ui-test-gotchas ("Leg 416" at the end), iptv-text-fit-check ("Leg 416").

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty.
   - `log --oneline -4` shows this handover's commit (`docs: leg 417 handover…`), then `b447f1e`, `03666e7`, `421dd6c`, with `a1cd560` under them.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **Finish 87g2:**
   1. **`artifacts/mutate87g2.py`** (local, with a comment-only control per group). Unit-killed groups:
      - mail.ts: `mailOffered`'s four conditions; `mailTrouble`'s branches; the stale-ask counter (`mine !== asking`); `shown()` against `onTop()`; the refresh timer and its clear on Close and Back; `encodeQr` returning null; `open()` while on top.
      - licence-page.ts: the `mail` push and its place before `buy`; `mail?.open()`; the host guards (`mailLink`, `base`).
      - MailScreen.tsx: the phase branches; `MAIL_TROUBLES`; the button list.
      - One `e` group runs `e2e/licence-mail-api.spec.ts` under `-c playwright.web.config.ts --project=tv` for the wiring (about 15 s a mutant). The Licence screen switch and the screens list are good candidates.
      - Add a test for any survivor, then run the group again.
   2. **Budgets:** `pnpm build:tv`. licence.js was 64.4 of 200 KB, and main.js 481.2 of 500 KB should not change (memory iptv-tv-bundle-polyfills).
   3. **The full unit suite** (544+ files), then `pnpm typecheck`, `pnpm lint`, and rights-names after `git add`.
   4. **The secrets scan, the PR (11 checks) and the merge:** see "CI and the merge" below. Then `git merge origin/main`, tick 87g2 (with the PR and merge commit), and add a progress row.
3. **Then 87h** (texts and docs, 1-2 legs; RELAY.md has its list under 87h).
   - Add to docs/omar-checklist.md §6 (step 34): the API base must be 51 characters or fewer.
   - If the docs want "press these keys": Settings › Licence › RIGHT ×3 › OK, on a TV with a pass on a code.
4. **CI and the merge.** The scripts are in `C:/Users/Omarm/.claude/jobs/faf27a2c/tmp/` (`scan.sh <wt>`, `poll.sh <pr> 11`, `wait-runs.sh`). Copy them to your job's tmp folder.
   1. Run the scan.
   2. Flip the repo public, alone in its Bash call, then read the visibility in a bounded loop.
   3. Push, open the PR, then confirm 11 checks in a bounded loop.
   4. Wait in bounded foreground loops of about 9.5 minutes each (`gh pr checks … --json bucket`). CI took about 23 min, with `web` the longest at 20 min.
   5. Merge with `gh pr merge <n> -R Omarmarei/Lablo --merge`, alone in its call.
   6. Wait for main's `ffmpeg packages` run.
   7. Flip the repo private, alone in its call.
   8. `git fetch`, `git merge origin/main`. Then tick, add the row, commit with `git commit -F`, and push while the repo is private.

## Verified vs not
- **Verified in leg 416 (green, local):**
  - unit: licence, lazy and i18n (9,180 tests, `mail.test.ts` among them); `pnpm typecheck`; `pnpm lint`; rights-names;
  - e2e: the whole web `tv` project (64, `licence-mail-api` among them, en and ar);
  - e2e: the stand-in licence specs (licence, paymentwall, phone, buy, reinstall, samsung, time, voucher: 32);
  - text-fit: 8/8 walks.
- **Not run yet:**
  - the full unit suite; the mutation run; the budgets; CI.
  - The stand-in e2e specs beyond those listed: CI runs them.
- **Budgets (Tizen, leg 415):** main.js 481.2 of 500 KB (webOS 469.1), licence.js 64.4 of 200, licence worker 121.2 of 150, query worker 146.0 of 150, sync worker 153.0 of 160, settings.js 173.8 of 200.
- **Not verified, as before:**
  - the Samsung halves of 41 and 42; the LG's 8 h soak (after the mock's pacing fix); holding LEFT; a large guide; the TV's own network cut;
  - Vercel's cron and `after()` (step 34); Paymentwall with `email` (never call their API);
  - the buy QR's `&m=` and the new screen on a real TV: TV checks wait until the build-out is done.
- **Migrations:** none in 87g. `20261208120000_buyer_mail` has run only on local and CI test databases. Production gets it at step 34, with Omar's word.

## Decisions taken (don't re-argue)
- **Leg 416:**
  - **No typed address beside the reminders QR.** The token is too long to type, so the lines say what the address is for and that a mail confirms it.
  - **The row sits after Your TVs** (check, show, tvs, mail, buy, close). It shows for a seat with the code kept here, `licensed` and `ends !== null`. Its screen needs the host's `mailLink` and `base`.
  - **A new link after 100 minutes** while the screen shows (the server's link lives 120).
  - **Three trouble lines:**
    - `code`: `refused` or `unknown`.
    - `network`: `network` or `timeout`.
    - `unavailable`: the rest, a throw, or a link no QR holds.
  - **"Try again" reuses `loading.retry`.**
  - **The Spanish button says "Avisos por correo electrónico"** (it fits at Larger text). The French and Spanish texts are drafts for 84h.
- **Leg 415:**
  - The buy QR asks the mail link at every showing.
  - Any failure gives the plain link.
  - A 503 is `status`.
  - Step 34's API base must be 51 characters or fewer.
- **Legs 412-414:**
  - The buy box sits before the offers, with no box on `?paid=1`.
  - `/remind` shows no form where the server can't mail.
  - A link of the wrong shape is `dead` at once.
  - The household's buy order body stays its three keys.
  - A dead link gets 404.
  - `mail-link` doesn't check for a licence.

## Gotchas
- **From leg 416:**
  - **Buttons cap at 640 px.** A label gets about 568 px; measure at 35 px bold with `artifacts/84f-tools/measure.mjs`. The Licence button row wrapping to two lines is accepted.
  - **`page.route` answers worker fetches** in the text-fit walk: the stand-in has no `/v1/licence/mail-link`.
  - **A pass on a code without the phone:** "Make a Lablo code", then the Paymentwall pingback (`uid` = the household id's hex, `LABLO_PASS_1Y`, `REVENUE_PAYMENT: '19.99'`), then `unroute(CHECK)` and "Check now".
  - **Buy on the Licence page:** a trial under `lockingLicence(42)` with its checks aborted has no Buy; a pass has it.
  - **A new Licence row shifts the `licence/actions/N` walks:** grep the specs for `licence/actions/[3-9]`.
  - **Front blocks:** licence-mail-api uses `10.237.x.y`; 238-254 are taken.
- **From leg 415:**
  - **A worker fetch the stand-in answers 404 logs no `trackErrors` error.**
  - **Root e2e specs run against the real API** under `-c playwright.web.config.ts --project=tv`. They need a fresh `pnpm build:web`, which leg 416 ran; there has been no web change since.
  - **A ternary that already returns null makes a later null check redundant:** mutation finds it.
- **From legs 403-414:**
  - **`ref.focus()` right after a `setState` does nothing:** focus in a `useEffect`.
  - **In e2e, mail links use the request origin:** regex the path out of `/dev/mail` text.
  - **`/dev/mail?to=` lists every mail to that address.**
  - **Never import a server module that pulls in `db.ts` into an e2e spec.**
  - **`artifacts/` is gitignored:** mutation scripts stay local.
  - **Build French NBSP with `chr(0xA0)`** in Python patches.
  - **remind.spec's cron tests are serial.**
  - **A PR run outlives the private flip.**
  - **Test commands:**
    - TV unit: `pnpm --dir <wt> exec vitest run apps/tv/src/...`.
    - Web unit: `pnpm --dir <wt> exec vitest run apps/web/test/...`.
    - DB: `pnpm test:web <name>.web`.
    - TV e2e (stand-in): `pnpm exec playwright test --project=chromium e2e/<spec>`.
    - Phone e2e: `-c playwright.web.config.ts --project=phone`.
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
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider, `CRON_SECRET` with the Cron Jobs page check, and an API base of 51 characters or fewer (87h adds this one).
- 84h's native reviewers: the French and Spanish drafts now also cover `remind.ask.*`, `remind.confirm.*`, `buy.remindTitle`, `buy.remindLine` and 87g2's seven `licence.mail*` keys.
- The two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:**
  - the Samsung Partner application (1 Dec);
  - the store tickets (3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec), including a mail provider, `CRON_SECRET` and a short API domain.
- **His LG:** Lablo 1.1.0 (`1c59297`) is installed with his data kept. Keep Developer Mode's "Remain Session" on.
- **Remaining:**
  1. The rest of 87g2 (about half a leg).
  2. 87h (1-2 legs).
  3. Step 34 (his).
  4. The Samsung checks, when he says it's on.
  5. Steps 46 and 47.
  - The cap is 500.
- **No secret to rotate.**
