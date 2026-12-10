# Lablo IPTV: relay leg 442 opening prompt (written 2026-12-10 ~14:15 Cairo by leg 441)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89g1, then 89g2** (step 89, the website's look "Afterglow", decision 19). Leg 441 split 89g into 89g1 (the phone pages' frame and forms) and 89g2 (the remote's controls). Read RELAY.md's 89g block: search "89g1. **The frame and the forms".
- **89a–89f are done and live.** The third PR (89g+89h) merges only on Omar's word.

## What leg 441 did
- **89g1 built and green, one spec left** (`adb3e87`, pushed). The details are under 89g1 in RELAY.md. In short:
  - the roots are `site phone`, so base.css acts. `phone.spec.ts`' pinned root tags now read `class="site phone"`; the reason is written in RELAY;
  - the header has the mark, the name with `translate="no"`, and the language buttons as `site-lang phone__lang` pills;
  - phone.css' colour block names the site's tokens. The views are frameless (the artboard has no card). Fields, buttons and `phone__act` are pills. `phone__result` is a status chip, in the success colour or, with `--failed`, the danger colour. The encryption note is centred and muted, with no side border. Hover states sit under `(hover: hover)`;
  - a new e2e test, "the frame in the new look on /p and /r", plus colour pins on the result chip.
  - **Green:** eslint, `pnpm typecheck`, `pnpm test` (554 files, 21,010 tests), `build:web`, rights-names; e2e:web `--project=phone` 22/22 and `--project=remote` 59/59.
  - **Mutation 9/9** killed by the named checks; the control passed (`artifacts/441-tools/mutate89g1.py`, its list in `mutants-89g1.md`).
- **The LG soak (step 42) is stopped.** Chunk 4 (13:57) was silent, so the leg stopped the reader and the mock at 13:58 (nothing of `434-tools` or `430-tools` runs; port 8080 is free). The TV answered no ping, so Lablo stays open on it. It is written as lost at hour 1 to the TV's standby, in RELAY step 42 and `docs/spikes/results.md`. **Step 42's 8 h soak stays open. The TV suite and ports 8080/9998 are free again.**
- **Decision 20 and step 90 added** (Omar's pricing decisions, relayed by the peer session iptv-97; leg 441 checked each answer in that session's transcript): **One** (1 TV, US$12.99) and **Home** (5 TVs, US$24.99), paid once, replacing the pass and the lifetime; the local prices; the 6-week trial kept; the upgrade at the difference. Step 90 starts after step 89 is merged, with 90a planning it against the code. Search RELAY for "Phase 23".
- **Git:** `<wt>` is clean at this handover's commit, on top of `adb3e87`. The repo is **PRIVATE**. No PR of ours is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty;
   - `log --oneline -3` shows this handover, `adb3e87`, `0f19775`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
2. **Finish 89g1:**
   - `pnpm --dir "<wt>" build:web` (the mutation control's build is still in `.next`);
   - then `pnpm --dir "<wt>" exec playwright test -c playwright.web.config.ts --project=tv-helpers phone-remote-api.spec.ts`, then `--project=tv phone-remote-api.spec.ts`. Both need Docker's `lablo-web-*` stand-ins (up) and start the TV app on vite 5393;
   - look at the `/h` shots: `python artifacts/441-tools/sheets.py artifacts/screenshots artifacts/441-tools/sheets h1-helper`;
   - write the result under 89g1. **Leave 89g1 unticked** until Omar's merge.
3. **Then 89g2** (the remote's controls, on `/r` and `/h`). Its list and "Done when" are in RELAY. Read:
   - `<wt>/artifacts/site-redesign/A-Remote.dc.html` (8 KB; sizes in its inline styles: the tab track a 999 px pill with 4 px padding and 44 px tabs, the white selected tab; the type field 48 px pill and "Done" in `rgba(63,208,194,.25)`; the keys 52 px pills; the pad a 248 px glass disc with 64 px round arrows and an 84 px accent OK with `box-shadow: 0 0 40px rgba(63,208,194,.55)`; the colour keys 48 px pills; the digits 48 px, radius 16; one glow at `top: 300px`, 320 px, `blur(30px)`);
   - `<wt>/apps/web/src/phone/phone.css` from "The connected card's tabs" (about line 190) to the end of the pad's keys (about line 960). Grep, don't read the whole file;
   - the layout checks in `<wt>/e2e/remote-page-api.spec.ts` (grep "thirds", "6 px", "48", "move").
   - Gates: lint, typecheck, `pnpm test`, `build:web`, e2e:web `remote`, `tv-helpers`, `tv` (phone-remote-api), the shots, `web-design-guidelines`, mutation with the list written first.
4. **Then 89h**, and the third PR (see "CI and the merge").

## Decisions taken (don't re-argue)
- **Leg 441:**
  - the phone pages' views are frameless, as the artboard (a 320 px phone keeps 280 px for the words);
  - the root is `site phone`, not a wrapper element; the pinned tags changed with the reason in RELAY;
  - the pills share the brand's line at 412 in en and ar (12 px sides; pinned by the frame test);
  - the brand on the phone pages is not a link (leaving `/p` or `/r` would lose the QR's state).
- **Leg 440:**
  - a step-89 sub-step that ships in a PR stays unticked until Omar's merge and the live check;
  - the legal pages keep the document's own "Contact:" line above the footer's.
- **Leg 438:** **no "Draft for counsel" on the website** (Omar's word); the TV keeps it.
- **Leg 436 accepted deviations:** sentence case; `outline: none` on a focus-taking title; no `overscroll-behavior` and no safe-area padding.
- **Decision 19:** "Afterglow" on every page, in three PRs. The first two are merged (#426, #427); 89g+89h is the third. Each merges only on Omar's word. **Vercel skips PR previews**, so give him screenshot paths.
- **Decision 20 (2026-12-10):** One and Home, paid once (RELAY "Phase 23"). The study's own suggestions are not his decisions: ask him where a step depends on one.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net`; the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **Context:** leg 441 hit the check at 271k while finishing 89g1 (the reading plus the shots are heavy). Look at contact sheets, not single shots, and filter e2e output (`grep -v "^\[WebServer\]" | grep -v "^  ok "`).
- **CSS weight against base.css:** the two files load in no fixed order. A rule that must beat `.site …` needs two classes (`.site.phone`, `.phone .phone__title:focus`).
- **The remote's specs live in the root `e2e/`**, run by e2e:web's projects `remote` (remote-page-api), `tv-helpers` and `tv` (phone-remote-api). Project names go as `--project=<name>`, with file names after.
- **Look at the screenshots, not only the fit checks.** Sheets: `python artifacts/441-tools/sheets.py <shots> <out> [group…]`; add groups in its dict.
- **Desktop shots:** copy `artifacts/440-tools/zz-desktop-440.spec.ts` into `apps/web/e2e/`, run it, then delete it. **Never commit it.**
- **No `jq` in Git Bash:** use `gh … --jq`.
- **Mutant find-texts must be unique.** Each web mutant needs `pnpm build:web`; build again after the run.
- **`SiteFooter` never goes into a `'use client'` page.** The phone pages import `ui/Mark` and `ui/site.css` only.
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon.
- **The website's tests:** test ids and class strings are read whole (`phone__result`, `phone__muted`, `phone__tabs`); one `<h1>` a page; the tap check's selector is in `apps/web/e2e/support.ts:205`.
- **Before every commit:**
  - the whole `pnpm test` and `pnpm typecheck` pass;
  - eslint on the touched files;
  - rights-names after `git add`;
  - check `git diff --cached --name-only`.
- **Still true:**
  - never end a reply on a status line without a tool call (or a background task running);
  - never run prettier;
  - `git commit -F`;
  - never call Paymentwall for real;
  - no `cd X && …` compounds.
- **The LG:** it goes to standby without warning. Mute Lablo after every launch. Run ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.
- **Known flakes:** XX:59 text-fit; player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161; under load, phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (the third PR, after 89g and 89h)
1. **Scan first:** `bash C:/Users/Omarm/.claude/jobs/60cc8ba1/tmp/scan.sh <wt>`. Accepted findings:
   - 192.168.1.x LAN addresses; Vercel's A records 216.198.79.1 and 64.29.17.1;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys, the config signature, test tokens.
2. **Open the PR:** push while private, flip the repo public alone in its Bash call, `gh pr create --body-file`, then confirm 11 Actions checks plus Vercel's 2. Poll with `gh pr checks <N> --json name,bucket --jq …`.
3. **When CI is green:**
   - **before flipping private, run `gh run list -R Omarmarei/Lablo --branch docs/pricing-study`**: the peer session's docs PR may have a run queued or in progress. If so, wait for it;
   - flip private, alone in its call;
   - end the leg as needs-you with the screenshot paths and the 3 riskiest changes.
4. **Merge only on his word:**
   - cancel a queued docs-only run first;
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 40–66 s);
   - check the pages live.
5. **After the merge:** fetch, `merge --ff-only origin/main`, tick, then commit and push while private.
- **Don't create `docs/research/06-pricing.md`:** the peer session's PR (branch `docs/pricing-study`) brings it.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The LG soak was lost again to the TV's standby** (stopped at 13:58). Step 42's 8 h soak needs a TV that stays awake. Lablo is still open on the LG until it wakes.
- **Pricing (decision 20) is in RELAY as step 90.** Prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES` are his to enter. The study's suggestions (pass as a voucher, the trial-ended screen, beta vouchers, a fallback) wait for his answers when step 90 needs them.
- **Step 89:**
  - the mark is provisional until he gives a logo;
  - the French and Spanish words are drafts for the reviewers;
  - Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist): brief the lawyer; the Samsung Partner application and DPI bank details once the registration number arrives; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 442 is next, 59 left.
