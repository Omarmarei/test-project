# Lablo IPTV: relay leg 441 opening prompt (written 2026-12-10 ~13:40 Cairo by leg 440)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: 89g**, the phone pages `/p`, `/r` and `/h` in the new look "Afterglow" (step 89, decision 19). It is planned at 2 legs. **89a–89f are done and live.** The third PR (89g+89h) merges only on Omar's word.
- **First, the LG's 8 h soak (step 42):** its chunk 4 (about 13:56) decides whether to stop it. See Next steps 2.

## What leg 440 did
- **89f done** (`f1531e3`):
  - terms and privacy now use the site's header (its pills replace the page's own language links), the 44rem reading column with a hairline above each section, and the footer, which LegalPage draws itself (a server component);
  - every mail link has `translate="no"`;
  - new unit test per page and language in `legal-page.test.ts`;
  - `siteChrome` (`apps/web/e2e/link-pages.ts`) now checks "the footer ends the page" (`bottom + scrollY` = `max(innerHeight, scrollHeight)`), because the legal pages are taller than its 2400 px window;
  - legal.spec calls `siteChrome`, and its own `fits` checks taps, shared lines and the hairline by computed style.
  - **Mutation 7/7** killed by the named checks; the control passed (`artifacts/440-tools/mutate89f.py`).
- **PR #427 (89e+89f) merged on Omar's "1"** as `b5ed3bc`. CI was 11/11 on `389e777`; the docs-only head's private run was cancelled, as with PR #426. Vercel's production deploy succeeded at 13:36.
- **Checked live on lablo.net:** `/terms` and `/privacy` in all four languages are in the new look with **no draft mark in any language**; `/buy/lost` and `/subscribe/stop` have the site's header and footer; the home page still serves its email form.
- **Soak:** chunks 2 (11:56) and 3 (12:56) were silent, and the TV gave no ping at 13:14.
- **Git:** `<wt>` is clean at this handover's commit, on top of `4b94d0c` (the 89f tick) and `b5ed3bc` (the merge), all pushed. **The relay branch equals `origin/main` plus the docs commits.** The repo is **PRIVATE**. No PR is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover, `4b94d0c`, `b5ed3bc`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
2. **The soak:** read `<wt>/artifacts/434-tools/readings.log` from "chunk 4 of 8" on.
   - **If chunk 4 is `tv: SILENT`, or `navigationStart` is not 1796889345213, stop the soak.** Decide it yourself; never ask Omar to act at the TV.
     - Find the pids: `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"`. Leg 439 saw the soak loop at pids 4512/9000 and mock.sh at 35168/32444/18116.
     - Stop each with `taskkill //PID <pid> //T //F`, plus the node children on port 8080.
     - If the TV answers, close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`.
     - Write it under step 42 in RELAY.md (search "Chunk 3 of 8 (12:56, leg 440)") and in `docs/results.md`: the soak was lost at hour 1 to the TV's standby; step 42 stays open.
   - **If the TV is back** (same `navigationStart`), write each chunk under that line and let the soak run.
3. **Plan 89g before editing.** Read narrowly:
   - `<wt>/docs/design/site-redesign.md` lines 72–98 ("The other pages" and "What must not break"), and its line 6 on the artboards;
   - `<wt>/artifacts/site-redesign/A-Remote.dc.html` (8 KB, the remote's artboard; read its inline styles for sizes);
   - RELAY.md's 89g line (search "89g. **The phone pages") and the redesign memory note;
   - the files themselves are large (`apps/web/src/phone/PhonePage.tsx` 614 lines, `phone/phone.css` 951, `remote/RemotePage.tsx` 1818, `remote/HelperTvs.tsx` 444): grep them by class and section, never read them whole.
   - **Split 89g in RELAY first**, e.g. 89g1 `/p` (the frame, the status chip and the tabs in thirds) and 89g2 `/r` and `/h` (the pill keys, the round glass pad with OK in the accent, the colour keys). Write a "Done when" for each.
4. **The open technical point for 89g** (yours to settle, not Omar's): base.css acts only inside `.site`, but `/p`'s root is pinned whole as the server sends it: `<div class="phone" lang="ar" dir="rtl" data-testid="phone" data-view="starting">` (`apps/web/e2e/phone.spec.ts:404-418`). Either wrap that root in a `.site` element, or change the pinned string in the same commit with a reason written in RELAY. Also keep:
   - `phone__result`, `phone__muted` and `phone__tabs` as whole class strings;
   - the tap checks' selector in `apps/web/e2e/support.ts:205`;
   - `/r`'s layout checks in `e2e/remote-page-api.spec.ts` (the tabs' thirds, the rows' 6 px gaps mirrored in Arabic, the 48 px Edit square, the pad not moving when the typing box appears);
   - the pad stays left to right in Arabic;
   - the encryption note loses its left border.
5. **Then build 89g1** under the usual gates: lint, typecheck, `pnpm test`, `build:web`, the touched e2e:web specs (`phone`, `licence-phone*`, `parental-phone`, `phone-remote-api`, `remote-page-api`), then look at the shots, run the `web-design-guidelines` review, and mutation with the list written first.

## Decisions taken (don't re-argue)
- **Leg 440:**
  - a step-89 sub-step that ships in a PR stays unticked until Omar's merge and the live check;
  - the legal pages keep the document's own "Contact:" line above the footer's.
- **Leg 439:** the buy page's status line sits under the title in every view; the code box, not the code's `<p>`, carries the label.
- **Leg 438:**
  - on a phone, the email forms' field and button each take the row;
  - the way-home links are blocks as wide as their words;
  - **no "Draft for counsel" on the website** (Omar's word), while the TV keeps it and `build:tv --release` still refuses the draft.
- **Leg 437:**
  - the reading column is 44rem; buttons are full width at ≤ 640 px;
  - the lifetime card has the accent border;
  - footer test ids are `<page>-foot`.
- **Leg 436:**
  - all three fonts are preloaded; `/dev/site` stays until 89h;
  - accepted deviations: sentence case; `outline: none` on a focus-taking title; "we" in sentences; no `overscroll-behavior` and no safe-area padding; the form's button disabled until hydrated.
- **Decision 19:** "Afterglow" on every page, in three PRs. The first two are merged (#426, #427); 89g+89h is the third. Each merges only on Omar's word. **Vercel skips PR previews**, so give him screenshot paths.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net` (`www` redirects to it); the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **Look at the screenshots, not only the fit checks:** leg 438's three layout bugs all passed them.
  - Contact sheets: `python artifacts/438-tools/sheets.py <shots dir> <out dir>`.
  - Tall full-page shots: `python artifacts/440-tools/crops.py <out.png> <top px> <bottom px> <shots…>` (a top and a bottom crop side by side).
- **Desktop shots:** copy `artifacts/440-tools/zz-desktop-440.spec.ts` (or leg 438's) into `apps/web/e2e/`, run it with the e2e:web config, then delete it. **Never commit it.**
- **No `jq` in Git Bash:** use `gh … --jq`. Leg 440's check watcher piped into `jq` and stayed silent for 30 min.
- **A usage-limit stop can leave a background run alive.** Check `Get-CimInstance Win32_Process` for it before restoring any mutant.
- **Mutant find-texts must be unique:** anchor on a comment line. Each web mutant needs `pnpm build:web`, and the last mutant's build stays in `.next`, so build again after the run.
- **`SiteFooter` never goes into a `'use client'` page** (it imports the whole legal text): pass it in from the server route as the `footer` prop. A server component may draw it itself.
- **Flex layouts:** a column with `align-items: center` shrinks a child to its content, and so do `margin: 0 auto` children. Two `inline-flex` links side by side share a line.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there. The e2e server on 3101 has prices; the one on 3102 has neither.
- **e2e:web needs Docker's stand-ins** (the `lablo-web-*` containers, up since this morning).
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon; catalog apostrophes are ’.
- **The website's tests:**
  - test ids and class strings are read whole;
  - one `<h1>` a page (`/p` and `/r` read `page.locator('h1')`);
  - base.css acts only inside `.site`; next/font only in `app/layout.tsx`;
  - never two files whose names differ only in case.
- **Before every commit:**
  - the whole `pnpm test` and `pnpm typecheck` pass;
  - eslint on apps/web (an unused import is an error);
  - rights-names after `git add`;
  - check `git diff --cached --name-only`.
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier;
  - `git commit -F`;
  - never call Paymentwall for real;
  - no `cd X && …` compounds (a `cd` moves the session's folder);
  - while the soak runs: no local `pnpm e2e` (the TV suite), no TV rebuild, don't touch ports 8080 and 9998.
- **The LG:**
  - it goes to standby without warning;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (the third PR, after 89g and 89h)
1. **Scan first:** `bash C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/scan.sh <wt>`. Accepted findings:
   - 192.168.1.x LAN addresses;
   - Vercel's A records 216.198.79.1 and 64.29.17.1;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature;
   - test tokens.
2. **Open the PR:** push while private, flip the repo public alone in its Bash call, `gh pr create --body-file`, then confirm 11 Actions checks plus Vercel's 2. Poll with `gh pr checks <N> --json name,bucket --jq …`.
3. **When CI is green,** flip private (alone in its call) and end the leg as needs-you with:
   - the screenshot paths;
   - the 3 riskiest changes.
4. **Merge only on his word:**
   - cancel a queued docs-only run first;
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 40–66 s);
   - check the pages live.
5. **After the merge:** fetch, `merge --ff-only origin/main`, tick, then commit and push while private.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The website's draft mark is gone live** (PR #427). The legal text itself is still the draft for counsel, and the TV still marks it.
- **The LG soak:** probably lost again to the TV's standby (silent since 11:56). If so, step 42 stays open.
- **Step 89:**
  - the mark is provisional until he gives a logo;
  - the French and Spanish words are drafts for the reviewers;
  - Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country (the pricing study in `docs/research/pricing-2026-12/` recommends One and Home, paid once);
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 441 is next, 60 left.
