# Lablo IPTV: relay leg 439 opening prompt (written 2026-12-10 ~12:15 Cairo by leg 438)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89e** (the buy, lost-code and mail-link pages in the new look "Afterglow"; step 89, decision 19). 89a-89d are done and live (PR #426). 89e has no PR of its own: it ships with 89f (terms and privacy) in the second PR.
- **The LG's 8 h soak (step 42) runs outside any Claude session.** Read its new chunks first.

## What leg 438 did
- **e2e:web green:** the six touched specs 66/66 on the first run; `pnpm verify:web` 249/249.
- **The screenshots showed three layout bugs the green fit checks had passed. All three are fixed in `a0277af`:**
  - the code box's lone copy button shrank to its words: `.site-page__actions { align-self: stretch }`;
  - "Lost your code?" ran support's address and "Go to Lablo's page" together on one line: `.site-page__back` is now `display: flex; width: fit-content`;
  - the forms' button wrapped under the field at its text width: under 640 px the field and the button each take the row (form.css; the home page's form too).
- **New e2e checks in `apps/web/e2e/link-pages.ts`:**
  - `narrowButtons` and `sharedLines`, used by its `fits` and by buy.spec's `fits`;
  - in `siteChrome`, the footer at a 2400 px window's foot, and the header and footer as wide as the page.
- **Omar's word in this leg: "Remove draft for counsel from website". Done in `02c0c1f`:**
  - the footer and `/terms`, `/privacy` no longer draw `LEGAL_DRAFT_MARK`, and the tests pin its absence;
  - `LEGAL_DRAFT` stays true, the TV's "About Lablo" keeps its mark, and `build:tv --release` still refuses the draft;
  - recorded as decision 19's last bullet in RELAY.md;
  - it ships with the second PR (89e+89f), on his word.
- **Desktop shots at 1440** (en and ar: `/buy` offers and paid, `/buy/lost`) are in `artifacts/438-tools/shots/`, all looked at.
- **The guidelines review is done but not acted on:** a fresh-read agent found 1 fix and 10 minor. The full list is in `artifacts/438-tools/guidelines-89e.md`.
- **Soak chunk 2 (11:56): `tv: SILENT`.** Port 9998 refused the connection, and the LG answered no ping at 192.168.1.x; most likely its own standby. It's written in RELAY.md under "Chunk 1 of 8".
- **Git:** `<wt>` is clean at this handover's commit, on top of `a0277af`, `02c0c1f`, `5fa3ba0`, all pushed. The repo is **PRIVATE**. No PR is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -4` shows this handover, then `a0277af`, `02c0c1f`, `5fa3ba0`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
2. **The soak:** read `artifacts/434-tools/readings.log` from "chunk 3 of 8" on (hourly, about 12:56 … 17:56). Write each chunk under chunk 2's line in RELAY.md (search "Chunk 2 of 8").
   - A pass needs the same `navigationStart` (1796889345213), no stall over 10 s, and flat heaps (the page 1.99 MB, the workers 0.69 and 0.47 MB).
   - If the TV came back, `navigationStart` tells whether Lablo restarted: a different value means the 8 h run broke. Write that under step 42.
   - **"Gone for good"** (decide it yourself, never ask Omar to act at the TV): silent through chunk 4, or Lablo restarted. Then stop the soak:
     - find its pids: `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"`;
     - stop each with `taskkill //PID <pid> //T //F`, including the node children on 8080 and 9998;
     - if the TV answers, close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`;
     - write the result under step 42 and in `docs/results.md`: the soak lost at hour 1, to the TV's standby.
3. **Read narrowly:**
   - RELAY.md's 89e block (search "Leg 438: partial again"), with its "Left" list;
   - `artifacts/438-tools/guidelines-89e.md`.
4. **Mutation**, the list already written: `artifacts/438-tools/mutate89e.py`, 13 mutants and 2 controls, each naming the test meant to kill it.
   - First set its `JOB` constant to your own tmp folder.
   - Run it in the background (about 2-3 min a mutant: build plus 4 specs), alone (no other e2e).
   - Read each kill's failing test. m7, m8 and m11 are this leg's three fixes undone: they are the new checks' red run.
   - After the last mutant, `pnpm build:web` again.
5. **The guidelines findings:** fix each, or accept it in RELAY with a reason.
   - **The one fix: BuyPage's status line.** `buy-status`, `role="status"`, is created with its text while focus moves to the unchanged `<h1>` (lines ~112-115, 186-190, 319, 349, 375), so a screen reader may not say "Starting your payment…".
     - Keep one status element in every view and change only its text.
     - Check what buy.spec and buy.test.ts assert about `buy-status` first.
   - **Cheap and real:**
     - `setCopied(false)` in `showAgain`;
     - drop `aria-labelledby` on the `<p>` (BuyPage ~399, LostNewPage ~148);
     - `translate="no"` on the code, the buyer's address and every mailto link (Buy, Subscribe, Stop, Lost);
     - `role="list"` on the offers' `<ul>`;
     - `aria-describedby` from each offer button to its card's `<h2>`;
     - buy.css `minmax(min(16rem, 100%), 1fr)`;
     - the code box `align-items: safe center`;
     - hover on in-sentence links and `.home__button`.
   - Then the touched specs (`buy`, `subscribe`, `remind`, `lost-code`, `home`, `site`, `legal`) after a fresh `pnpm build:web`, and look at the new shots.
6. **Tick 89e** with a progress row. Commit and push while private.
7. **If the leg is still light: 89f** (terms and privacy in the new look).
   - A 44rem column, the header and footer, hairlines between sections.
   - The `legal__meta` ×2 class strings stay whole.
   - Keep each legal page's one `<h2>` per section and its exact paragraph count.
   - The draft mark is already gone from them.
   - 89f's PR (89e+89f) ends needs-you with screenshot paths (production's state at 1440, 412 and 320, in en and ar) and the 3 riskiest changes. Say in the PR body that the website no longer shows "Draft for counsel".
8. End the leg with `handover`.

## Decisions taken (don't re-argue)
- **Leg 438:**
  - on a phone the email forms' field and button each take the row (consistent with "buttons full width on a phone");
  - the way-home links are blocks as wide as their words;
  - **no draft mark on the website** (Omar's word), while the TV keeps it.
- **Leg 437:**
  - the reading column is 44rem;
  - buttons are full width at ≤ 640 px;
  - the lifetime card has the accent border, the pass card the hairline;
  - the code box has the accent hairline, with the code at `clamp(1.5rem, 7vw, 2.5rem)` and no wrap;
  - footer test ids: `buy` on `/buy`, `<page>-foot` on the others;
  - the `*-home` links stay.
- **Leg 436:**
  - all three fonts are preloaded;
  - `/dev/site` stays until 89h;
  - accepted guideline deviations: sentence case, `outline: none` on a skip target or focus-taking title, "we" in sentences, no `overscroll-behavior` and no safe-area padding, the form's button disabled until hydrated.
- **Decision 19:** "Afterglow" on every page, in three PRs (89d done; 89f next; then 89h). Each merges only on Omar's word.
  - **Vercel skips PR previews** (Ignored Build Step), so give him screenshot paths.
- **Decision 18:**
  - every merge to `main` deploys production, and migrations stay additive (each needs his word);
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net` (`www` redirects to it); the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **Look at the screenshots, not only the fit checks:** leg 438's three bugs all passed them. Contact sheets: `artifacts/438-tools/sheets.py <shots dir> <out dir>` (groups of 3-7 shots; a sheet wider than ~3000 px is unreadable once scaled).
- **`SiteFooter` never goes into a `'use client'` page** (it imports the whole legal text): the route draws it and passes the `footer` prop.
- **Footer `testPrefix` collisions:** `subscribe-contact`, `lost-contact` and `remind-stop-contact` already exist.
- **A flex column with `align-items: center` shrinks a child to its content** (the code box's row), and so do `margin: 0 auto` children (header and footer: `width: 100%`).
- **Two `inline-flex` links side by side share a line:** an own-line link needs a block display.
- **Desktop shots:** copy `artifacts/438-tools/zz-desktop-438.spec.ts` into `apps/web/e2e/` and run it with the e2e:web config. It buys and pays through the stand-ins. Delete it after; **never commit it**.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:**
  - `/buy` is a 404 there;
  - the e2e server on 3101 has prices, the one on 3102 has neither (`test.use({ baseURL: 'http://127.0.0.1:3102' })`).
- **Mutation:**
  - each mutant needs `pnpm build:web`, and the last one's build stays in `.next`;
  - don't edit e2e files while an e2e run is going (workers may load them late).
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon; catalog apostrophes are ’.
- **The website's tests:**
  - test ids and note class strings are read whole;
  - a new page in `pageHeaders` needs `phone-catalog.test.ts`' `headersWith` and `remote-origin.test.ts`' list;
  - base.css acts only inside `.site`;
  - next/font only in `app/layout.tsx`;
  - never two files whose names differ only in case.
- **Before every commit:**
  - the whole `pnpm test` and `pnpm typecheck` pass;
  - eslint on apps/web: an unused import is an error;
  - rights-names after `git add`;
  - check `git diff --cached --name-only`.
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier;
  - `git commit -F`;
  - never call Paymentwall for real;
  - no `cd X && …` compounds (a `cd` moves the session's folder);
  - one heavy command at a time while the soak runs: no local `pnpm e2e` (the TV suite), no TV rebuild, don't touch ports 8080 and 9998. e2e:web is fine alone.
- **The LG:**
  - it goes to standby without warning;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (for 89f's PR)
1. **Scan first:** `scan.sh <wt>` and `wait-runs.sh` are in `C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/`. Accepted findings:
   - 192.168.1.x LAN addresses;
   - Vercel's A records 216.198.79.1 and 64.29.17.1;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. **Open the PR:**
   - flip the repo public, alone in its Bash call;
   - push, then `gh pr create --body-file`;
   - confirm 11 checks.
3. **Wait for CI**, flip private (alone in its call), then end as needs-you.
4. **Merge only on his word:**
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - then `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 66 s);
   - `curl` the live pages and check that "Draft for counsel" is gone from them.
5. **After the merge:** fetch, `merge --ff-only origin/main`, tick, then commit and push while private.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The website's draft mark is removed in the branch only.** It goes live with the second PR, on his word. The legal text itself is still the draft for counsel.
- **The LG soak:** chunk 2 was silent. If the TV stays away, the 8 h soak is lost again and step 42 stays open.
- **Step 89:**
  - the mark is provisional until he gives a logo;
  - the French and Spanish words are drafts for the reviewers;
  - Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 439 is next, 62 left.
