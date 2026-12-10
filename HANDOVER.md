# Lablo IPTV: relay leg 440 opening prompt (written 2026-12-10 ~12:35 Cairo by leg 439)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: 89f** (terms and privacy in the new look "Afterglow"; step 89, decision 19). It is drafted, not tested. Then **the second PR** (89e+89f), which ends the leg as needs-you.
- **89e is done** (`208000d`): no PR of its own; it ships in that second PR.
- **The LG's 8 h soak (step 42) runs outside any Claude session.** Read its new chunks first.

## What leg 439 did
- **89e's mutation** (`artifacts/438-tools/mutate89e.py`): 12 of 13 mutants killed by their named checks, each failing assertion read; both controls passed. m5 is equivalent: form.css also arrives through `home/SubscribeForm`, which RemindForm imports for `EMAIL_INPUT_MAX`.
- **89e's guidelines review, acted on:**
  - **The fix:** BuyPage now draws its `<h1>` and one `role="status"` line (`buy-status`) once, above every view's body. Only the line's words change, so a screen reader says "Starting your payment…".
  - **The minor ones:**
    - the code box is a `role="group"` named by its label (Buy, LostNew);
    - `translate="no"` on the codes, the addresses and the mail links;
    - the offers' `<ul>` has `role="list"`, and each button is described by its card's `<h2>`;
    - "Copy" resets after "Show the code again";
    - `minmax(min(16rem,100%),1fr)` and `align-items: safe center`;
    - hover states on links and on the form button.
  - **Accepted, with its reason in RELAY:** the copy button's feedback.
- **New checks:** buy.test.ts, lost-pages.test.ts, and a new buy.spec test that holds the order's answer. Their red run (`artifacts/439-tools/mutate439.py`, 5 mutants) was all killed by the named tests.
- **Green:** `pnpm test` 554 files, typecheck, eslint; the touched specs plus legal 80/80. **`.next` still holds mutant s3's build: run `pnpm build:web` before any e2e:web.**
- **89f drafted** at the context check, then parked: `artifacts/439-tools/89f/LegalPage.tsx` and `legal.css` (gitignored). `apps/web/src/legal/` is unchanged in git.
- **Soak:** at 12:29 the TV still gave no ping. The ares-inspect tunnel has died too (see Next steps 2).
- **Git:** `<wt>` is clean at this handover's commit, on top of `0d12eb5` and `208000d`, all pushed. The repo is **PRIVATE**. No PR is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover, `0d12eb5`, `208000d`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
2. **The soak:** read `artifacts/434-tools/readings.log` from "chunk 3 of 8" on (hourly, about 12:56 … 17:56). Write each chunk in RELAY.md under the "Leg 439 (12:29)" line (search "Chunk 2 of 8").
   - **The tunnel is dead:** port 9998 stays refused, so expect no heaps. `pnpm tv eval` makes its own connection, so `page:` can still show `navigationStart` (1796889345213 = the same run).
   - **Gone for good** (decide it yourself, never ask Omar to act at the TV): silent through chunk 4 (about 13:56), or a different `navigationStart`. Then stop the soak:
     - find its pids: `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"` (leg 439 saw the soak-loop at pids 4512/9000 and mock.sh at 35168/32444/18116);
     - stop each with `taskkill //PID <pid> //T //F`, plus the node children on 8080;
     - if the TV answers, close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`;
     - write it under step 42 and in `docs/results.md`: the soak was lost at hour 1, to the TV's standby; step 42 stays open.
3. **Read narrowly:** RELAY.md's 89f block (search "Leg 439: drafted only"), which has the "Left" list. Then the two drafts in `artifacts/439-tools/89f/`.
4. **89f, per that list:**
   - **(1)** Copy both drafts into `apps/web/src/legal/`. Add the legal-page.test.ts checks.
   - **(2)** e2e:
     - change `siteChrome`'s footer check in `e2e/link-pages.ts`: `bottom` equals `max(innerHeight, scrollHeight)`, because the legal pages are taller than 2400 px;
     - call `siteChrome` from legal.spec;
     - add `sharedLines` and a 48 px tap check on `legal-other` to legal.spec's own `fits`. Don't use link-pages' `fits`: its `linkTaps` flags links inside sentences.
   - **(3)** lint, typecheck, `pnpm test`, `build:web`, then legal plus the touched specs (`buy`, `subscribe`, `remind`, `lost-code`, `home`, `site`). Look at the `legal-*` shots and a 1440 desktop shot in en and ar.
   - **(4)** Mutation, list written first. **(5)** Tick 89f with a progress row.
5. **The second PR** (89e+89f): see "CI and the merge". It ends needs-you with:
   - the screenshot paths (412 and 320, en and ar, plus 1440 desktop);
   - the 3 riskiest changes;
   - the line "the website no longer shows 'Draft for counsel'".

## Decisions taken (don't re-argue)
- **Leg 439:**
  - the buy page's status line sits under the title in every view; during "ordering" it moved there from under the cards;
  - the code box, not the code's `<p>`, carries the label.
- **Leg 438:**
  - on a phone the email forms' field and button each take the row;
  - the way-home links are blocks as wide as their words;
  - **no "Draft for counsel" on the website** (Omar's word), while the TV keeps it, and `build:tv --release` still refuses the draft.
- **Leg 437:**
  - the reading column is 44rem; buttons are full width at ≤ 640 px;
  - the lifetime card has the accent border;
  - the code box has the accent hairline, the code `clamp(1.5rem, 7vw, 2.5rem)` with no wrap;
  - footer test ids `<page>-foot` (`buy` on /buy); the `*-home` links stay.
- **Leg 436:**
  - all three fonts are preloaded; `/dev/site` stays until 89h;
  - accepted deviations: sentence case; `outline: none` on a focus-taking title; "we" in sentences; no `overscroll-behavior` or safe-area padding; the form's button disabled until hydrated.
- **Decision 19:** "Afterglow" on every page, in three PRs (89d done; 89e+89f next; then 89g+89h). Each merges only on Omar's word. **Vercel skips PR previews**, so give him screenshot paths.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net` (`www` redirects to it); the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **A usage-limit stop can leave a background run alive.** The new session gets no completion notice, so check `Get-CimInstance Win32_Process` for it before restoring any mutant. Wait for it with a background `until grep -q "==== summary" <out> || ! tasklist //FI "PID eq <pid>" | grep -q python; do sleep 20; done`. Never edit sources or e2e files while it runs.
- **Mutant find-texts must be unique:** an indented line can also match a deeper-indented copy. Anchor on a comment line.
- **Look at the screenshots, not only the fit checks:** leg 438's three layout bugs all passed them. Contact sheets: `artifacts/438-tools/sheets.py <shots dir> <out dir>`.
- **`SiteFooter` never goes into a `'use client'` page** (it imports the whole legal text). LegalPage is a server component, so it may draw the footer itself.
- **Footer `testPrefix` collisions:** `subscribe-contact`, `lost-contact` and `remind-stop-contact` exist already; `legal-foot` is free.
- **Flex layouts:** a column with `align-items: center` shrinks a child to its content, and so do `margin: 0 auto` children. Two `inline-flex` links side by side share a line.
- **Desktop shots:** copy `artifacts/438-tools/zz-desktop-438.spec.ts` into `apps/web/e2e/`, run it with the e2e:web config, delete it after. **Never commit it.**
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there. The e2e server on 3101 has prices; the one on 3102 has neither.
- **e2e:web needs Docker's stand-ins** (`lablo-web-*` containers, up since this morning). Each web mutant needs `pnpm build:web`, and the last mutant's build stays in `.next`.
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon; catalog apostrophes are ’.
- **The website's tests:**
  - test ids and class strings are read whole (`legal__meta` ×2);
  - the legal pages keep one `<h2>` and their exact paragraph count per section;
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
  - no `cd X && …` compounds (a `cd` moves the session's folder; leg 439 slipped twice, harmlessly);
  - one heavy command at a time while the soak runs: no local `pnpm e2e` (the TV suite), no TV rebuild, don't touch ports 8080 and 9998 (e2e:web is fine).
- **The LG:**
  - it goes to standby without warning;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (the second PR)
1. **Scan first:** `scan.sh <wt>` and `wait-runs.sh` are in `C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/`. Accepted findings:
   - 192.168.1.x LAN addresses;
   - Vercel's A records 216.198.79.1 and 64.29.17.1;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. **Open the PR:** flip the repo public, alone in its Bash call. Push, then `gh pr create --body-file`, then confirm 11 checks.
3. **Wait for CI**, flip private (alone in its call), then end the leg as needs-you.
4. **Merge only on his word:**
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 66 s);
   - `curl` the live `/terms`, `/privacy` and the footer and check that "Draft for counsel" is gone.
5. **After the merge:** fetch, `merge --ff-only origin/main`, tick, then commit and push while private.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The website's draft mark is removed in the branch only.** It goes live with the second PR, on his word. The legal text itself is still the draft for counsel.
- **The LG soak:** chunks 2 and on were silent so far. If the TV stays away, the 8 h soak is lost again and step 42 stays open.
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
- **The cap is 500:** leg 440 is next, 61 left.
