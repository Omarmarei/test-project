# Lablo IPTV: relay leg 438 opening prompt (written 2026-12-10 ~11:45 Cairo by leg 437)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89e**, the buy, lost-code and mail-link pages in the new look "Afterglow" (step 89, decision 19). 89a-89d are done and live (PR #426). 89e has no PR of its own: it ships with 89f (terms and privacy) in the second PR.
- **The LG's 8 h soak is running** (step 42), outside any Claude session. Read its new chunks first.

## What leg 437 did
- **89e: partial** (mid-step stop at the context check), committed in `8891717`, pushed:
  - Every page (`/buy` and its TV variant, `/buy/lost`, `/buy/lost/new`, `/subscribe/confirm|stop`, `/remind`, `/remind/confirm`, `/remind/stop`) now has the root `<div class="site site-page …" data-testid=<its own>>`: `SiteHeader`, one `<main class="site-page__main">` holding the one `<h1>`, then the footer.
  - **The footer is drawn by each server route and passed in as the `footer` prop**, because `SiteFooter` imports the whole legal text and the pages are client components.
  - The language links keep a mail link's token (`ui/switch-href.ts`).
  - New `ui/page.css` (the reading page) and `ui/form.css` (the email-form rules, moved from landing.css). `buy/buy.css` rewritten. `home/home.css` deleted.
  - New unit test `apps/web/test/site-pages.test.ts` (34). e2e checks written but **not run yet**.
  - Green: eslint on apps/web, `pnpm typecheck`, `pnpm test` (554 files), rights-names.
  - Every detail is in RELAY.md under 89e (lines 5603-5609), including the footer test ids and the e2e changes.
- **Git:** `<wt>` is clean at this handover's commit, on top of `8891717` (pushed), `23ac72b`. The repo is **PRIVATE**. No PR is open.

## The soak: what runs and how to read it
- **The readings are in `artifacts/434-tools/readings.log`:** chunk 1 (10:56) passed and is written in RELAY.md. Chunks 2-8 arrive hourly, at about 11:56, 12:56 … 17:56.
  - Write each new chunk under the chunk-1 line in RELAY.md (search "Chunk 1 of 8", about line 682).
  - A pass needs:
    - the same `navigationStart` (1796889345213);
    - no stall over 10 s;
    - flat heaps (baseline: the page 1.99 MB, the workers 0.69 and 0.47 MB).
  - A chunk that says `tv: SILENT`: note it and carry on.
- **The guards while it runs:**
  - no local `pnpm e2e`;
  - no TV rebuild or reinstall;
  - don't touch ports 8080 or 9998;
  - one heavy command at a time, `--workers=4` at most.
  - `pnpm test`, `build:web` and e2e:web are fine alone: e2e:web uses ports 3101, 3102, 5393 and 8790, plus Docker's 54329-54331.
- **Its pids:** `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"`.
- **At the end** (after chunk 8, or once the TV is gone for good):
  - stop those processes by pid (`taskkill //PID <pid> //T //F`), including the node children on 8080 and 9998;
  - close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`;
  - write the result under step 42, and in `docs/results.md`.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` starts with this handover commit, then `8891717`, `23ac72b`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`;
   - read `readings.log` and write the new chunks.
2. **Read narrowly:**
   - RELAY.md lines 5603-5609 (89e and leg 437's note, with the "Left" list);
   - `git -C "<wt>" show --stat 8891717`, then only the files you touch;
   - `apps/web/src/ui/page.css`, `ui/form.css`, `buy/buy.css` (new, short);
   - the e2e changes: `apps/web/e2e/link-pages.ts` (`siteChrome`), `buy.spec.ts` (`smallTaps`, `fits`, the first test's look checks), and the `siteChrome` calls in `subscribe.spec.ts`, `remind.spec.ts`, `lost-code.spec.ts`.
3. **e2e:web:**
   - start Docker, then `pnpm web:db` and `pnpm web:stand-ins`;
   - run the touched specs first: `buy`, `subscribe`, `remind`, `lost-code`, `home`, `site` (the home page now loads `ui/form.css` instead of `home.css`);
   - fix what fails, then run the whole `pnpm verify:web` alone.
4. **Look at every new screenshot** (`artifacts/screenshots/buy-*`, `subscribe-*`, `remind-*`, `lost-*`, at 412 and 320).
   - Then take desktop shots at 1440 in en and ar with `next start` on :3200: `/buy` offers and paid, plus one link page. Use `artifacts/436-tools/shots.mjs` as the template, with `LABLO_WEB_PRICES` set for `/buy`.
5. **`web-design-guidelines` over the changed files:** page.css, form.css, buy.css, BuyPage, SubscribePage, the three remind pages, LostPage, LostNewPage, switch-href.ts. Fix the findings, or accept them in RELAY with a reason.
6. **Mutation, with the list written first** (template `C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/mutate89d.py`: build, the specs, restore; about a minute a mutant). For example:
   - the lifetime card's border plain;
   - `switchHref` dropping `t`;
   - a route not passing `footer`;
   - RemindForm without `form.css`;
   - `.site-page__button` under 48 px on a phone;
   - `smallTaps` back to `.buy__switch`;
   - plus controls.
7. **Tick 89e** with a progress row. Commit and push while private. **No PR yet**: it comes at 89f.
8. If the leg is still light, start **89f** (terms and privacy: 44rem column, header and footer, hairlines between sections; `legal__meta` ×2 class strings stay whole; the legal pages' one `<h2>` and exact paragraph count a section). Its PR (89e+89f) ends needs-you with screenshot paths.
9. End the leg with `handover`.

## Decisions taken (don't re-argue)
- **Leg 437 (89e):**
  - The reading column is 44rem, the legal pages' width.
  - Buttons are full width on a phone (≤ 640 px).
  - The lifetime card carries the accent border; the pass card keeps the hairline.
  - The code box has the accent hairline and the code-face text at `clamp(1.5rem, 7vw, 2.5rem)`, with no wrap.
  - Footer test ids: `buy` on `/buy`, and `<page>-foot` on the others.
  - The "back to the home page" links (`*-home`) stay beside the header's home link: the tests read them.
- **Leg 436:**
  - All three fonts are preloaded on every route.
  - `/dev/site` stays until 89h.
  - Accepted guideline deviations:
    - sentence case;
    - `outline: none` on a skip target or on a title that takes focus;
    - "we" in the listing and legal sentences;
    - no `overscroll-behavior` and no safe-area padding;
    - the form's button disabled until hydrated.
- **Decision 19:** "Afterglow" on every page, in three PRs (89d done; 89f next; then 89h). Each merges only on Omar's word.
  - **Vercel skips PR previews** (the Ignored Build Step). At a PR, give him screenshot paths: production's state at 1440, 412 and 320, in en and ar.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net`, with `www` redirecting to it; the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.
- **"Tv is on"** means the LG's open parts now. Never ask Omar to act at a TV.

## Gotchas
- **`SiteFooter` must never be imported into a `'use client'` page:** it pulls in the whole legal text. The route draws it and passes the `footer` prop.
- **Footer `testPrefix` collisions:** `<prefix>-contact` already exists as `subscribe-contact`, `lost-contact` and `remind-stop-contact`.
- **A flex-column root shrinks `margin: 0 auto` children to their content:** page.css gives the header and footer `width: 100%`.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:**
  - `/buy` is a 404 there, and the home page shows "Coming soon";
  - the e2e main server (3101) has prices and Samsung's page; 3102 has neither;
  - use `test.describe` + `test.use({ baseURL: 'http://127.0.0.1:3102' })` so the `requests` fixture's origin check stays right.
- **A clip on a page root hides a cut-off link from the scroll check.** The new pages have no clip; `buy.spec`'s `fits` now checks scroll too.
- **Chromium counts CSS `content` in an accessible name:** decorative marks go in an `aria-hidden` element.
- **Vercel sends font preloads as an HTTP `Link` header.** Local `next start` writes `<link>` tags instead.
- **Mutation:** each mutant needs `pnpm build:web`. The last mutant's build stays in `.next`: rebuild before any other run.
- **A docs-only push while the repo is private queues a CI run that never starts.** With a PR open, cancel it (`gh run cancel <id>`).
- **`next start` on :3200 for desktop shots:** stop it with `netstat -ano | grep :3200`, then `taskkill //PID <pid> //T //F`. `next dev` doesn't hydrate here.
- **Long screenshots:** `C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/sheet.py out.png <piece-height> shots…`.
- **The website's tests:**
  - test ids and the note class strings are read whole;
  - the fit check waits for fonts;
  - a new page in `pageHeaders` needs `phone-catalog.test.ts`' `headersWith` and `remote-origin.test.ts`' list;
  - base.css acts only inside `.site`.
- **The words:**
  - a new word needs a key in four languages, through `t()`;
  - French needs raw U+00A0 before a colon and inside « »;
  - catalog apostrophes are ’.
  - 89e added no words.
- **next/font:** only `app/layout.tsx` imports `ui/fonts.ts`.
- **Windows resolves imports without case:** never two files whose names differ only in case.
- **Before every commit:**
  - the whole `pnpm test` and `pnpm typecheck` pass;
  - run `test/rights-names.test.ts` after `git add`;
  - check `git diff --cached --name-only`.
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier; edit with Edit and Write;
  - `git commit -F`; never call Paymentwall for real.
  - Avoid `cd X && …` compounds: absolute paths and `git -C`.
- **The LG:**
  - it goes to standby without warning;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only inside commands that print names and shapes.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (for 89f's PR)
1. `scan.sh <wt>` and `wait-runs.sh` are in `C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/`. Accepted findings:
   - 192.168.1.x LAN addresses;
   - Vercel's public A records 216.198.79.1 and 64.29.17.1;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call. Push, then `gh pr create --body-file`, and confirm 11 checks.
3. Wait, flip private (alone in its call), then end as needs-you with the screenshot paths and the 3 riskiest changes.
4. **Merge only on his word:**
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - then `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 66 s);
   - `curl` the live pages.
5. **After a merge:** fetch, `merge --ff-only origin/main`, tick, commit and push while private.

## Working rules
- Never call EnterWorktree. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**: they wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The LG soak** runs until about 17:56. It needs the TV on and the PC awake.
- **For step 89:**
  - the mark is provisional until he gives a logo;
  - the French and Spanish words are drafts for the reviewers;
  - the design board is private to him;
  - Vercel's Ignored Build Step skips PR previews. If he wants previews, that's his Vercel setting.
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **`lablo-config-1.seed` may now leave the PC** (the USB copies stay).
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask it whether it is available for LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500 (leg 438 next: 63 left).
