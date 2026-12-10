# Lablo IPTV: relay leg 435 opening prompt (written 2026-12-10 ~10:10 Cairo by leg 434)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [docs/omar-checklist.md](docs/omar-checklist.md): link it, don't copy it.
- **Your step: finish 89c (mutation and the tick), then 89d if the leg is light.** Step 89 is the website's new look "Afterglow" (decision 19). 89a and 89b are done; 89c is partial.
- **The LG's 8 h soak is running** (step 42), outside any Claude session. Read its chunks first.

## What leg 434 did
- **The LG:** silent at 09:43. Omar's guided session woke it at about 09:55 (Wake-on-LAN to `4c-bc-e9-57-eb-08`, on his "1"). Leg 434 confirmed it (OLED55A1PVA, 03.60.96, 192.168.1.x) and chose the order: 89c's captures first (the soak's guards forbid a local e2e run), then the reminders check, then the soak. All written at RELAY.md lines 52-53.
  - **The reminders check: not run.** It needs a Lablo code on the TV, so a Paymentwall purchase. Step 34's TV item stays open.
  - **The soak started at 09:55:45 Cairo** (RELAY.md line 679 and the lines under it). The TV runs the store build of `cbaab20` (not reinstalled) and plays live `101.ts`, muted. Baseline at 09:56: `navigationStart` 1796889345213; heaps after GC: the page 1.99 MB, the workers 0.69 and 0.47 MB.
- **Step 89c: partial** (`c5167bc`, notes under 89c at RELAY.md line 5574):
  - the demo panel `e2e/hero-catalog.ts` (12 channels named "Your news channel" and the like, in four languages, with an evening's XMLTV);
  - the capture spec `e2e/hero-shots.spec.ts` (4/4; it also runs in `pnpm e2e`) and the script `pnpm hero:pictures`, which captures and encodes with ffmpeg;
  - `apps/web/public/home/tv-{en,ar,fr,es}.{avif,webp}`: 70-125 KB each, 1920x1080;
  - `apps/web/src/home/home-pictures.ts` (`homeTv(lang)`) and `HomeTv.tsx` (`<picture>`: an AVIF source, then a WebP `<img>` with width and height, `loading="eager"`, `fetchPriority="high"`);
  - two tests: `apps/web/test/home-pictures.test.ts` and `test/hero-catalog.test.ts`.
  - **Green:** lint on the new files, `pnpm typecheck`, `pnpm test` (553 files), `test/rights-names.test.ts` after `git add`. Every capture looked at (`artifacts/hero/tv-*.png`), and decoded crops of the encoded files.
- **Commits:** `c5167bc` (89c's code), `b580cb1` (RELAY notes and the progress row), plus this handover commit. All pushed; the repo is PRIVATE.

## The soak: what runs and how to read it
- **Started with `Win32_Process.Create`** (`artifacts/434-tools/detach.ps1`), so a leg's end can't stop it:
  - the mock on 0.0.0.0:8080 (`artifacts/430-tools/mock.sh`, log `artifacts/434-tools/mock.log`);
  - `ares-inspect` on 127.0.0.1:9998 (`434-tools/inspect.sh`, log `inspect.log`);
  - the reader `434-tools/soak-loop.sh`: 8 chunks of 60 min, the first due about 10:56 and the last about 17:56.
- **The readings are in `artifacts/434-tools/readings.log`.** Each chunk notes whether `ares-device` answers (`tv: answers` / `tv: SILENT`), the page (`soakread.js`: `navigationStart`, media-event counts such as `waiting`, the video's clock), and the heaps after GC.
  - Write each new chunk under RELAY.md's leg 434 soak bullet (line 679 and below).
  - A pass needs the same `navigationStart`, no stall over 10 s, and flat heaps.
  - If the TV went SILENT, note the chunk and carry on with step 89.
- **The guards while it runs** (RELAY.md line 41's bullet):
  - no local `pnpm e2e` (CI runs it);
  - no TV rebuild or reinstall;
  - don't touch ports 8080 or 9998;
  - one heavy command at a time, `--workers=4` at most.
  - A `vitest run` of a few files is fine; so is `pnpm test`, alone.
- **Its pids:** list them with `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*434-tools*' -or $_.CommandLine -like '*430-tools/mock.sh*' } | Select ProcessId,ParentProcessId,CommandLine"`.
- **At the end** (after the 8th chunk, or once the TV is gone for good):
  - stop those processes by pid (`taskkill //PID <pid> //T //F`), including the node children on 8080 and 9998;
  - close Lablo: `pnpm --dir "<wt>/tools/device" exec ares-launch --device tv --close com.lablo.iptv`;
  - write the result under step 42, and in `docs/results.md` if earlier legs did.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty, plus any docs from Omar's guided session (docs/store, docs/omar-checklist.md: scoped adds, never end needs-you over them);
   - `log --oneline -3` starts with the leg 434 handover commit, then `b580cb1`, `c5167bc`;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
   - **The soak:** read `artifacts/434-tools/readings.log` and write its chunks under step 42 (above).
2. **Read narrowly:** RELAY.md 89c (lines 5570-5579, the "Left" item especially) and step 89's rules (5530-5537). Then the files you will mutate: `apps/web/src/home/home-pictures.ts`, `HomeTv.tsx`, `apps/web/test/home-pictures.test.ts`, `test/hero-catalog.test.ts`, `e2e/hero-catalog.ts`.
3. **Finish 89c with the mutation run.** Write the list first, as RELAY's "Left" (1):
   - a file over the budget (encode one at a higher quality, or pad it);
   - `HOME_TV_HEIGHT` 1088;
   - one language's file copied over another;
   - "Your" dropped from one channel name;
   - a now that ends before 8:47;
   - `fetchPriority` dropped from HomeTv.
   Read each kill, with a control per group. Use the shape of `C:/Users/Omarm/.claude/jobs/4afc4561/tmp/mutate89b.py` (Popen with a wait timeout, the named test checked in the log), copied to your job folder.
   **Mutants touch only unit-test files and modules, never anything the soak uses.** A mutant to a picture file must be restored byte for byte: copy it first, then `git checkout` the file at the end and `git status`.
   Then tick 89c, add the progress row, commit and push while private.
4. **89d** (2 legs, the **first PR**): its block is at RELAY.md line 5580.
   - Draw the words from `home-words.ts` in its order, through `t(lang, key, HOME_PARAMS)`.
   - The hero draws `<HomeTv lang alt className>`. Its `alt` needs a new key: a label in `home-words.test.ts`' exception list, in four languages.
   - Start 89d only if the leg is still light.
5. **End the leg** with `handover`. Step 89's PRs never merge without Omar's word (see "CI and the merge").

## Decisions taken (don't re-argue)
- **Decision 19 (2026-12-10), the website's look:**
  - Option A "Afterglow";
  - every page, plus a richer home page whose new words come from the store listings and the legal text;
  - three PRs (89d, 89f, 89h), each merged only on Omar's word after a Vercel preview.
- **Leg 434's choices (89c):**
  - the hero's TV is the live screen with "Preview while browsing" off, as the board's TV has rows with a next column and no preview box;
  - 8:47 PM; a demo Xtream panel of 12 channels in five groups;
  - locales en-US, ar-SA, fr-CA, es-US, as the store shots use;
  - the pictures in `apps/web/public/home/`, served as they are (no optimizer, no sharp at build);
  - `<picture>`, AVIF first; `loading="eager"` with `fetchPriority="high"`, no preload (Next 16.4.5's image docs; `priority` is deprecated);
  - the capture spec runs in `pnpm e2e` too, so the recipe doesn't rot.
- **Earlier choices for step 89:**
  - 89a: base.css acts inside `.site` only; no metric-matched font fallback; fonts not preloaded until 89d; the mark in `ui/mark-shapes.ts`; `/dev/site` is the sample page until 89d; the share image has no words.
  - Leg 432: the footer's two columns share the row (`flex: 1 1 320px`); the English pills wrapping at 412 px is accepted.
  - 89b: listing sentences only, written under 89b; items about the trial, licence or sync show only with prices; eight questions; "Six" spelled out.
- **"Tv is on" means the LG's open parts now.** Never ask Omar to act at a TV.
- **Decision 18:**
  - every merge to `main` deploys production; migrations stay additive and each needs his word;
  - Workers Free, Vercel Hobby and Neon Free until the first paid sale;
  - Frankfurt; Paymentwall alone; no USDT; info@lablo.net everywhere;
  - LG sells through Paymentwall's on-TV screens, and the website's QR stays off on webOS.
- **Domains:** `lablo.net` is the Production domain and `www` redirects to it. The relay is `https://relay.lablo.net`; `wrangler.e2e.json` never gets a route.
- Decisions 16 (optional buyer email) and 17 (lablo.net, Resend) stand. Never use or mention lablo.stream.

## Gotchas
- **The hero captures (89c):**
  - **Re-capturing:** `pnpm hero:pictures` re-encodes and overwrites `apps/web/public/home`. It is a local e2e run, so only after the soak ends.
  - The spec pins the clock's text per locale (`8:47 PM`, `8:47 م`, `20 h 47`, `8:47 p.m.`): Node's ICU formats ar-SA and fr-CA differently from the app.
  - A cut name or title fails the spec: shorten the demo name if a later UI change cuts one.
  - `renderToStaticMarkup` keeps `srcSet` and `fetchPriority` in their prop case; `test/markup.ts` reads them that way.
  - The dev app's API is `http://127.0.0.1:3100`, and the spec aborts every request off this machine, so a capture can't reach production. Before 89d's PR, still check what a *store* TV build calls at start (the e2e and engines tests of TV builds may hit lablo.net, memory iptv-step34-store-builds-in-tests).
- **The home words (89b):**
  - a new word on the page needs a key that `home-words.test.ts` accepts;
  - every new `home.*` key must be drawn by `home-words.ts`;
  - French needs raw U+00A0 inside « » and before a colon: write a token, then replace it with `chr(0xa0)` in one `python -c` call (`newline=''`);
  - catalog apostrophes are ’, the listings' are ' (the test makes them one form).
- **The design board:**
  - `artifacts/site-redesign/*.dc.html` are text once you strip their tags; the repeated items are in `<script>` data arrays;
  - `Tv.dc.html` is the hero's TV;
  - print with `PYTHONIOENCODING=utf-8`.
- **Peeking at package values:** `<wt>/node_modules/.bin/tsx <script>`, importing the source by absolute path.
- **The website's tests:**
  - every `data-testid`, and some class strings read whole;
  - the `requests` fixture fails a page that asks another host;
  - the fit check at 412 and 320 waits for fonts;
  - a new page in `pageHeaders` needs `phone-catalog.test.ts`' `headersWith` and `remote-origin.test.ts`' source list.
- **Flex:** white space between flex items collapses (use `gap`); a wrapping row drops a whole column (give columns a `flex-basis`, and reset it in the phone's column layout).
- **next/font:** variables hold quoted names; only `app/layout.tsx` imports `ui/fonts.ts`; its options must be literals.
- **Windows resolves imports without case:** never two files in one folder whose names differ only in case.
- **Python:** `python -I` hides Pillow: run your own scripts without `-I`.
- **Mutation scripts:** no outer `timeout`; `taskkill /T` per mutant; a control per group.
- **Before every commit:** the whole `pnpm test` and `pnpm typecheck` pass; run `test/rights-names.test.ts` after `git add`.
- **The LG:**
  - it goes to standby without warning; a daytime Wake-on-LAN with Omar's word works;
  - mute Lablo after every launch (`artifacts/21L-tools/mute.js` through `pnpm tv eval --webos @file`);
  - ares tools: `pnpm --dir "<wt>/tools/device" exec ares-*`;
  - the inspector takes one client at a time.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only inside commands that print names and shapes.
- **Vercel:**
  - after a merge, `gh api repos/Omarmarei/Lablo/commits/<sha>/status`;
  - no Vercel CLI login on this PC;
  - before giving Omar a preview link at 89d, check that the preview built and which database and mail settings previews use.
- **CI runs on `pull_request` only.**
- **Still true:**
  - never end a reply on a status line without a tool call;
  - never run prettier; edit with Edit and Write;
  - `git commit -F`; scoped `git add`, then `git diff --cached --name-only`;
  - keep the repo publish-safe;
  - never call Paymentwall for real.
- **Known flakes:**
  - XX:59 text-fit and reminders; relay load counts;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203 and remote-page-api.spec.ts:2449.

## CI and the merge (from 89d on)
1. `scan.sh <wt>` (helpers `scan.sh` and `wait-runs.sh` in `C:/Users/Omarm/.claude/jobs/c8f36d92/tmp/`: copy them to your job folder). Accepted:
   - 192.168.1.x;
   - omar@lablo.net, bizdev@paymentwall.com, hello@mail.lablo.net, info@lablo.net, lablo.iptv@gmail.com;
   - the public keys and the config signature.
2. Flip the repo public, alone in its Bash call, and read it back.
3. Push, `gh pr create`, wait about 20 s, and confirm a run started (11 checks, plus Vercel's two).
4. `wait-runs.sh <run id>` in the background, or bounded foreground waits.
5. **Step 89: stop here.** Flip private, alone in its call, then end the leg as needs-you with the preview link and the three riskiest changes. Merge only on Omar's word: `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call. Then check Vercel's status on the merge commit and look at `https://lablo.net`.
6. After a merge: fetch, `merge --ff-only origin/main`, write the row, commit and push while private.

## Working rules
- Never call EnterWorktree. **Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**: its three PRs wait for his word after a preview.
- **Production:** any migration, production data write or SQL write needs his word. App use through the TV and the phone pages is fine.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **The LG soak** runs until about 17:56. It needs the TV on and the PC awake.
- **For step 89:**
  - the mark on the new site is provisional until he gives a logo;
  - he approves the hero's pictures (`apps/web/public/home/`) at the first PR's preview;
  - the home page's French and Spanish words, and the demo channel names in French and Spanish, are drafts for the reviewers;
  - the design board is private to him.
- **"Get reminders by email" on the TV** still needs a Lablo code: a Paymentwall purchase.
- **`lablo-config-1.seed` may now leave the PC** (the USB copies stay).
- **Waiting on others:** Samsung's ticket answer and Paymentwall's reply. When Paymentwall answers, ask it one more question: is it available for LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - prices per country;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- The cap is 500 (leg 435 next: 66 left).
