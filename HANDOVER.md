# Lablo IPTV: relay leg 411 opening prompt (written 2026-12-08 by leg 410)

You are the next leg of relay run `iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It runs in English, Arabic (RTL), French and Spanish, and is launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**.
- **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.

## Status
- **Legs 1-402:** the build-out is done (every step to 86 merged and ticked). **Decision 16** (a buyer's optional email) added **step 87** before step 34. Legs 403-409 did 87a1 to 87e1.
- **Leg 410 built 87e2 ("Lost your code?" pages) and opened PR #412** (head `8f9ffc4`). It stopped there on Omar's word (below). **87e2 is not ticked:** CI, the merge and the tick are yours, after the LG work.
- **Omar, 2026-12-08 22:25** (typed in session iptv-d8, relayed to leg 410): **"lg tv is on when the relay want to finish its steps".** The LG answered at about 22:40 (`ares-device --system-info --device tv`: OLED55A1PVA, firmware 03.60.96). The rule is written in RELAY.md right under line 27 (the bullet after "Done in leg 390"). It lifts today's "TV checks set aside" for the LG while it answers.
- **The repo is PRIVATE** (leg 410 flipped it back at the leg's end, with CI part-run).
- **Nothing deployed; no production migration.** DoD stages 3 and 4 are N/A until step 34.

## Read first (narrow: memory relay-leg-context-budget)
- **RELAY.md:** lines 20-29 (the TV rules: autonomous and muted, Omar's LG words of 2026-12-07 and 2026-12-08, leg 390's results, the install bullet); grep `^  - \[ \] 41\.` and `^  - \[ \] 42\.` for steps 41 and 42 and read only those steps; grep `87e2` for its step and leg 410's notes under it.
- **Memory:** iptv-lg-tv-devmode (addresses, CDP keys, screenshots, `pnpm tv --webos`), iptv-tv-autonomous-muted, iptv-tv-soak-method (heap, media-event recorder, timestamped mock log), iptv-throttled-e2e (cold start timing), iptv-repo-public-lablo (the flips).
- Leg 390's progress row (grep `^| 390 `): how the LG was reached at a new address and driven.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty; `log --oneline -4` shows this handover's commit (`docs: leg 411 handover…`), then `d1d75f3` (RELAY: 87e2 at its PR, Omar's LG word), `8f9ffc4` (87e2, the PR's head), `d6b5d57`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before pnpm or node tools.
2. **The LG first, while it answers.** Check it: `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv` (plain `ares-device` is not on PATH). If it times out: `python -I artifacts/390-tools/lanscan.py`, then `ares-setup-device --modify tv` to the new address. If the TV is gone, write that under RELAY line 28's bullet and go to step 3.
   - **Step 41's LG part:** cold start to the last channel on today's main (marks including `lablo:start-paint`); the guide two days back (at most 150 ms a press); the 25d catch-up list on webOS.
   - **Step 42's LG part:** the LG's update in place (data kept), network drops, then the soak for as long as the TV stays on. It went to standby about 23:18 on 2026-11-27: do the short checks first, and log `navigationStart`.
   - **Already done:** the LG halves of 21, 66g, 67e, 68g, 69g, 78j and 81h. 79f waits for step 34, 80i for the Samsung.
   - **Rules:** never ask Omar to act at the TV; mute after every launch (`pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"`, the answer says "muted"); tick a step only when both TVs' halves are done (write the LG half's result under it, dated).
   - **Don't reinstall Omar's app** unless a check needs it: his data is on it (RELAY line 29's bullet). Note the commit if you do.
3. **Finish 87e2's PR #412** (scripts in `C:/Users/Omarm/.claude/jobs/bad8bc92/tmp/`: `scan.sh`, `wait-runs.sh`, `poll.sh`; copy them to your job tmp):
   1. **Don't push before the merge:** the branch holds `d1d75f3` and this handover after the PR's head `8f9ffc4`. A push would start a new full run.
   2. Flip public, alone in its Bash call; read the visibility in a bounded loop.
   3. Read run `48152837010`: when leg 410 flipped private, `verify (unit)` and `web` were still running (the other 7 had passed: changes, lint, e2e 1-3/3, e2e throttled; media, engines and relay skipped). If either failed or was refused for billing: `gh run rerun 48152837010 --failed`, then `wait-runs.sh` in the background.
   4. Merge with `gh pr merge 412 -R Omarmarei/Lablo --merge`, alone in its call. Then main's `ffmpeg packages` run by the merge sha (`select(.headSha | startswith(...))`), and wait for it.
   5. Flip private, alone in its call.
   6. `git -C "<wt>" fetch`, then `git -C "<wt>" merge origin/main` (**not** `--ff-only`: local commits sit after the PR's head), then push.
   7. Tick 87e2 (its "Leg 410" notes stay under it; add the merge sha), add a progress row, `git commit -F <msg> -- RELAY.md`, push while private.
4. **Then 87f1** (household links: server and protocol) only if this leg is still light; otherwise end as `handover`.

## Verified vs not
- **Verified (leg 410, on 87e2):**
  - typecheck (root, all packages); eslint on the changed files; `next build` lists `/buy/lost` and `/buy/lost/new`;
  - web unit 45 files (1888 tests), including `lost-pages.test.ts` (65); test:web `lost-code.web` and `buyer-code-mail.web` (34);
  - e2e: `lost-code.spec.ts` 3/3, with `buy.spec.ts` and `remind.spec.ts`: 29/29 under `next start`;
  - mutation `artifacts/mutate87e2.py`: 76/76 (u 63, e 13), two controls;
  - the screenshots (Arabic at 320, English at 412) read right; `rights-names` passes; the secrets scan is clean.
- **Not verified:**
  - CI's `verify (unit)` and `web` jobs on run 48152837010;
  - Vercel's cron and `after()` on Vercel (step 34); Paymentwall with `email` (never call their API);
  - the Samsung `[needs TV]` checks (Samsung not seen today).
- **Migrations:** `20261208120000_buyer_mail` has run only on local and CI test databases; production gets it at step 34, with Omar's word. 87e2 added none.

## Gotchas
- **From leg 410:**
  - **Every site page is `noindex, nofollow` from the root layout** (`app/layout.tsx`); only `/` opts in.
  - **React's static markup keeps `autoComplete`, `inputMode`, `maxLength` in camelCase:** read them with `input.attrs` + `toMatchObject`.
  - **A view after a click can't be drawn in VNode tests:** split a stateless `…Body` from the hook shell (`LostNewBody`), or check it in e2e.
  - **`expect(await locator.getAttribute())` on a missing element waits the whole 30 s test timeout:** use `await expect(locator).toHaveAttribute(…)`.
  - **e2e mails:** `/dev/mail?to=` lists every mail to the address (the code mail, the lost mail, the new code's mail): pick by content (`/buy/lost/new?` in a line), not by index. A paid order's code mail arrives right after the pingback.
  - **The `cd` slip** happened twice again: one `cd "$WT"` in a Bash call moves the session's cwd. Keep absolute paths, `git -C`, `pnpm --dir`.
  - **Peer sessions** relay Omar's words: verify what can be checked (the TV answering), write the word into RELAY.md with the date. Omar's standing rule beats a peer's process advice: the repo never stays public across a leg's end.
- **From leg 409:**
  - A hand-made `Licence` with a `tvIdHash` needs that TV's `Trial` row (FK).
  - A double-press test holds the order row (`SELECT … FOR UPDATE` on a second pg client) and waits for two lock waiters.
  - `/v1/licence/lost/new` answers 409 `used` for a double press's second press and for a code a TV used; a `used` answer spends the link.
  - The link's language is the asker's; the new code's mail is in the row's language.
- **From legs 403-408:**
  - Any sweep of `BuyerMail` rows keeps a row whose `sealedCode` is still set. e2e seeds of `timestamp(3)` columns: UTC ISO text cast `$1::timestamp`.
  - Never import a server module that pulls in `db.ts` into an e2e spec (only `mail-token.ts`).
  - remind.spec's cron tests are serial in `test.describe('the daily job (Vercel’s cron)')`: a cron call acts on the whole e2e database.
  - `after()` goes in the route file only. Next bundles a page and a route apart: never `instanceof` on `globalThis`-cached objects.
  - **Running tests:** web unit from the repo root, `pnpm --dir <wt> exec vitest run apps/web/test/...`; DB tests with `-c vitest.web.config.ts apps/web/test/<name>.web`; e2e with `pnpm exec playwright test -c playwright.web.config.ts --project=phone <spec>` after `pnpm build:web`. Mutation e groups leave `.next` from the last mutant: `build:web` after.
- **Still true:**
  - Never end a reply on a status line without a tool call; waiting for a background notice is fine.
  - Foreground `sleep N; cmd` chains are blocked; bounded loops with a short `sleep` inside work.
  - Never run prettier. Patch scripts go in files written with the Write tool and run with `python -I`; commits through `git commit -F`.
  - French: U+00A0 before `:`, U+202F before `?`; build them with `chr()`/`String.fromCharCode`.
  - Publish-safe: TEST-NET addresses, example.com, no rights-holder names (run `test/rights-names.test.ts` after `git add`).
  - Never call Paymentwall, Cloudflare or a mail provider. Never deploy.
  - Heavy runs one at a time; never edit sources while a mutation or e2e run is going; never restart a reaped background command.
- **Known CI flakes:** XX:59 text-fit and reminders; relay load counts; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161. Wait for the whole run, then `gh run rerun <run> --failed` once.

## Working rules
- **Git:** never call EnterWorktree. Work in the worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. The main checkout's `.wrangler/` is not ours. Scoped `git add`, then `git diff --cached --name-only`. The merge and each visibility flip run alone in their Bash call. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, keep the branch).
- **Production:** nothing before step 34.
- **TV:** the LG while it answers (Omar 2026-12-08). The Samsung stays set aside until he says it's on. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md):
- §1's no-ID question; §2's calls; §3's counsel (87h adds the buyer-email items); §4's "Remain Session"; §5's 50 live rooms;
- §6's step-34 items: the migrations (including `buyer_mail`), the mail provider (needed for purchases too), and `CRON_SECRET` with the Cron Jobs page check;
- 84h's native reviewers: the buy page's, the reminder mails', the lost-code mails' and now the lost-code pages' French and Spanish words are drafts;
- the two store tickets in `docs/store/payments-questions.md` (no answers yet).

## Carry-forward reminders for Omar
- **Most urgent in the checklist:** the Samsung Partner application (1 Dec); the store tickets (3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec), including a mail provider and `CRON_SECRET`.
- **His LG app:** keep Developer Mode's "Remain Session" on.
- **Remaining:** 87e2's merge, then 87f1 to 87h (about 5-6 legs), then step 34 (his), then the Samsung checks when he says it's on, then 46 and 47. The cap is 500.
- **No secret to rotate.**
