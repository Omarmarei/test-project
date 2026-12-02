# Lablo IPTV: relay leg 261 opening prompt (written by leg 260, 2026-12-02)

You are leg 261 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–259** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), 78a (the TV's "Phone remote": the QR, the typed code, "Allow"; PRs #290–#292), 78b1 (a phone's keys and the pad, PR #293), 78b2 (the heartbeat and the latency harness, PR #294) and 78c (the phone's keyboard, PR #295). Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 900 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 260 (this one): 78d was refined, built, mutated and merged as `23cf916` (PR #296) and ticked** (row 260, `b1bcce6`). **78e is next** (the lineup, read).
  - **Refined** (RELAY 78d's "Refined in leg 260"):
    - the phone searches with the TV's own search: every kind unless the request's `kinds` says otherwise, the profile's sources in its order, at most core's `SEARCH_LIMIT` (200) hits, and the parental gate as on the TV;
    - pages of 50 (`PHONE_SEARCH_PAGE`), read 50 refs at a time. Items that read null are left out, so `from` counts the rows built. `total` is every match, and the phone pages to `min(total, 200)`;
    - the item row gains `group?`. `RELAY_SEARCH_ROWS_MAX` (200) is pinned to `SEARCH_LIMIT`;
    - `play {key}` does what OK on that row of the TV's search does: a channel plays from its group over any screen, and a movie's or a series' details open. The TV's keyboard closes and the activity is reported first. A key that isn't among the rows built, or that reads as another key now, is `missing`;
    - refusals: `refused` where a key would be refused (and on a failure); `locked` under the licence's lock.
  - **Built** (RELAY 78d's "Built in leg 260"; architecture.md "Built in step 78d"; ADR-017's "A phone's search"; runbook web.md "The search (step 78d)" and "Try the TV's side by hand" step 11):
    - **TV:** `apps/tv/src/remote/phone-search.ts` (`createPhoneSearch`: `page`, `play`, `stop`, with a sequence number that drops answers coming after a stop). The companion creates it beside `phone-text` and routes `search` and `play` to it, one answer each; a router that throws is `refused`. `forget()` stops both when a phone leaves or is replaced. `PhoneText.closeKeyboard()`. Main's `openFound` (shared by the search screen and the phone) and `remoteSearch` in `lazy/remote-file.ts`.
    - **The page `/r`:**
      - the connected card has tabs, "Remote" (the box and the pad) and "Search", each half the row;
      - `SearchPanel`: the field searched as typed, with one page request in flight and the newest next; the line (the hint, "Searching…", the count, "The best 200 of 1234", nothing found); the hits (the name with `dir="auto"`, then the kind · `<bdi>`group); "Show more"; the notes (locked, missing, refused, failed);
      - `state.ts`'s connected view gains `tab` and `search`. `remote.ts` gains `search`, `more` and `play`;
      - 15 new words in en and ar.
    - **Tests:**
      - unit: `phone-search.test.ts` 16; companion +4 (its fake keyboard opens now); phone-text +1; remote-file +3; relay-bodies +1; 3 samples; remote-state +7; remote-controller +3;
      - e2e, remote project (en, ar): typed, two pages of "Show more", a tap, the locked, missing and refused lines, the best 200, blank, away; layout and text-fit at 412 and 320 px;
      - e2e, tv project (en, ar): the phone lists the TV's "lablo test" results with kinds and groups, a channel's tap plays on the TV, the movie's tap opens its details, and the pad's Back returns to Settings.
    - **Mutation** (`artifacts/mutate78d.py`, hand list first): **95/95** (tv 49, proto 2, phone 33, page 11), every control passing. The first runs left 4, and each got a test: the gate and the keyboard through the companion, a search answered with a plain ack, and the tabs' half-row split. `pg/panel` first died on a type check only, so it was rewritten.
    - **Sizes:** main.js 491.6 → 491.9 KB on Tizen (479.9 on webOS), so **8.1 KB left**. remote.js 16.1 → 17.8 KB of 200. The relay worker is unchanged at 114.4 KB of 150. Chromium 68 was not run locally (no companion worker or relay-check change); CI's engines job passed.
    - **Local gates:** typecheck everywhere; eslint on all 20 changed files; the unit suite (482 files, 13,656 passed, 14 skipped, before the 2 tests mutation added; CI's unit job ran them); e2e remote 11/11; tv phone-remote-api 9/9; build:tv budgets.
    - **CI (PR #296):** the first events never arrived during a **GitHub Actions outage** (no check suite at all; githubstatus said Actions `major_outage`). A close and reopen queued a run about 15 minutes later. The late `opened` event then cancelled it through the workflow's concurrency ("higher priority waiting request"). **The second run went 10/10** (relay 2m03s, web 10m14s, engines 11m06s, media 17m11s, e2e 1/2 11m23s, e2e 2/2 15m39s). Merged as `23cf916`; **the repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78**'s "Refine first against" list (grep `- \[ \] 78. \*\*Phone companion`);
   - **step 78e** (grep `78e. \*\*The lineup, read`): "The TV pages its groups, lists and channels to the phone". Read 78f's lines too (grep `78f. \*\*The lineup, edited`), since 78e's rows feed its edits: favourites and lists add, remove, move, new, rename and delete; groups hide, show and order; channels hide, rename and number; lock needs the PIN on the TV;
   - 77b2's body list (grep `lineup {n, of, from}`): `lineup {n, of, from}` with `of` = `sources` | `lists` | `groups {src}` | `group {src, name}` | `list {id}`; the answer is `lineup {re, total, from, rows}` with `source`, `group {src, name, count, hidden?, locked?}`, `list {id, name, count}` and `item {key, kind, name, group?, num?, hidden?, locked?, fav?, edited?}` rows; `RELAY_PAGE_ROWS_MAX` 200, one body, `relayPageRows`, one page request in flight;
   - 78d's "Built in leg 260" and the last progress rows (259, 260).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): the bodies ("Kinds", "Requests and answers", "Paging within the relay's buckets"), the TV's client's "Requests" (the worker's own `busy`, a page cut to the rows that fit), "A phone's keys", "A phone's text" and **"A phone's search"** (the pattern for 78e's router and tab).
3. **For 78e** (refine first, write the decisions into RELAY 78e; split it if it won't fit one leg):
   - protocol: `packages/protocol/src/relay-frames.ts` (the `scope` union, the rows, `relayPageRows`, `RELAY_PAGE_ROWS_MAX`) and `test/relay-bodies.test.ts` (78f's mapping of a group's `move`);
   - the TV's lineup data: where the TV reads its sources, groups (with counts, hidden and locked), a group's channels (numbers, hidden, locked, favourite, edited) and the favourites lists. Look at `apps/tv/src/settings/GroupsPage.tsx` and `groups-screen.test.ts`, `ChannelEditPage.tsx` and `edited-channels.ts`, the live list's state (`apps/tv/src/live/live-state.ts`: categories and chunks), the favourites code, the data engine's profile and `items`/chunk calls, and the query worker. Also the parental locks: is a locked group listed (with `locked`) or hidden while the session is locked, as search hides its items?
   - the router: `apps/tv/src/remote/phone-search.ts` is the newest pattern (held state, pages, `seq` on stop, `free()`, `locked`). The companion's request handler still answers `lineup` and `edit` with `refused` (`companion.ts`, the `else acked(...)` line). main's glue goes in `lazy/remote-file.ts` (as `remoteSearch`). main.js has 8.1 KB left, so routers belong in remote.js;
   - the phone page: `apps/web/src/remote/` (`state.ts`'s `RemoteTab` is `'pad' | 'search'`, and a third tab needs a place in a 320 px row; `remote.ts`'s `finding` pattern; `RemotePage.tsx`'s `Tabs` and `SearchPanel`), `phone/catalog.ts`, `phone/phone.css` (`.phone__tabs`, `.phone__hit`);
   - e2e: `e2e/remote-page-api.spec.ts` (remote project: the `Tv` class's `searching`/`playing` hooks show how to answer bodies by hand) and `e2e/phone-remote-api.spec.ts` (tv project, the real TV app; the mock's catalog groups such as "Test News", "Kids Test | أطفال", "Sports Test", and the Arabic-named group `اختبار - أخبار`).
   - Questions to settle:
     - the lineup's UI: a third tab, or a view inside "Search", and how it fits 320 px;
     - the navigation: sources → groups → channels, and lists → items; a back control on the phone;
     - what the rows show (a group's count, a channel's number, the hidden, locked and favourite marks);
     - page size and "Show more";
     - whether a tap on a channel plays it (as search does) or waits for 78f's edits;
     - locked groups and channels under the parental lock;
     - RTL;
     - what the TV shows meanwhile (nothing, as with search).
4. **Memory:** iptv-relay-workerd-gotchas, mutation-script-windows (legs 259 and 260), iptv-ui-test-gotchas (legs 259 and 260: the phone page, tabs, rooms), iptv-own-keyboard-gotchas, iptv-text-fit-check, iptv-tv-bundle-polyfills (main.js 8.1 KB left), iptv-i18n-on-demand, iptv-zod-protocol-gotchas, iptv-mock-provider-gotchas (the catalog's names and groups), iptv-data-layer-test-gotchas, bg-watcher-memory-reap, gh-pr-checks-watch-race (leg 260: the outage), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule, use-write-tool-for-doc-batches, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `b1bcce6` (the RELAY tick and row 260), `23cf916` (PR #296's merge = origin/main), `12aa502`, `9058a9a`, `da12dee`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 260, the repo private);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78e, the lineup read on the phone:**
   - refine first, against "Read first" 3, and write the decisions into RELAY 78e (split it as 78b was if it won't fit one leg);
   - tests first: the TV's lineup router in remote.js (as `phone-search.ts`), the companion's routing, main's glue, and the page's state, controller and view; also the protocol's rows if they change;
   - e2e in both e2e:web projects:
     - the tv project reads the real TV app's groups and channels from the phone;
     - text-fit in en and ar at 412 and 320 px for every new page view, plus a layout check (tabs on one row, each a fair share of the row; parts inside the card);
     - new rooms need their own addresses. Taken: the three TEST-NET blocks, and the /48s `2001:db8:78b2::`, `2001:db8:78c::`, `2001:db8:78c0::` and `2001:db8:78d::`. Take `2001:db8:78e::/48` (the remote spec at `78e:<seed>`, the tv spec at `78e:<0x200+seed>`);
   - if main.js changes: `pnpm build:tv` and the budgets. If the companion worker or relay-check changes: also `pnpm verify:engines --self-test --engine chrome68` (about 13 min, alone, after `build:tv`);
   - mutation with the hand list first. `artifacts/mutate78d.py` is the newest template (four groups: tv, proto, phone, page). Pick single e2e tests by `file:line`, and stop a group when its control doesn't survive;
   - docs: ADR-017, architecture.md ("Built in step 78e"), runbook web.md (a by-hand step 12), the progress row.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing, eslint every file edited since the last full lint.**
   - Scan `23cf916..HEAD`'s added lines for secrets (keys, tokens, emails, and addresses other than TEST-NET, 127.0.0.1 and 2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`.
   - Make the repo public, wait ~30 s (`timeout 30 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `media` may read `skipping`, which counts).
   - **No check suite after 2–3 minutes** (`gh api repos/Omarmarei/Lablo/commits/<sha>/check-suites --jq .total_count` is 0): read `https://www.githubstatus.com/api/v2/summary.json` (Actions' status), close and reopen the PR once, and wait with a bounded poll on that count. A job cancelled with "higher priority waiting request" means a newer run took over: follow the newest run on the same head.
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 17); do p=$(gh pr checks N --json bucket --jq '[.[] | select(.bucket=="pending")] | length'); f=$(gh pr checks N --json bucket --jq '[.[] | select(.bucket=="fail" or .bucket=="cancel")] | length'); echo "$(date +%H:%M:%S) pending=$p fail=$f"; if [ "$p" = "0" ] || [ "$f" != "0" ]; then break; fi; timeout 30 tail -f /dev/null; done; true`. A full run takes two or three calls (up to ~28 min).
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the annotations (`gh api repos/Omarmarei/Lablo/check-runs/<job>/annotations`) and the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). For a known flake: `gh run rerun <run> --failed` while the repo is still public. For a real failure: fix and push (a new push cancels the old run).
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `b1bcce6`, `23cf916` (= origin/main), `12aa502`, `9058a9a`, `da12dee`, `8776689`, `e729ae7`, `8d7543c`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched (its `.wrangler/` is untracked and not ours to touch). A leg's shell resets to it after any `cd` outside the worktree, and sometimes on its own: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only; no migration this leg). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 260 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next` (78d's code, rebuilt clean after the page mutants);
  - `dist/` from leg 260's `build:tv` (78d's code);
  - `artifacts/`: `mutate78d.py` with `mutate78d-out/`, `mutate78c.py`, `babel-polys69d.ts` (the per-file polyfill probe: `pnpm exec tsx artifacts/babel-polys69d.ts <files>`), screenshots (`remote-search-*.png`, `phone-remote-<en|ar>-search.png`, `-search-played-tv.png`, and 78c's).
- **Scratch (job dir, may be gone):** `p_*.py`, `mem260.py`, `pr78d.md`, `row260.md`, `wait_actions.sh`, logs.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container is left running (ports 8790, 3100, 3101, 3102 and 5393 are free). About 5.1 GB of physical memory was free at the end.

## Verified vs not
- **Verified:**
  - 78d: CI 10/10 (PR #296); mutation 95/95 with passing controls; local gates (typecheck everywhere, eslint on every changed file, the unit suite, e2e:web remote 11/11, the tv project's phone-remote-api 9/9, build:tv budgets); screenshots looked at (the Arabic hits right-aligned with the kind first and each group isolated, the TV playing the tapped channel);
  - 78c, 78b2, 78b1, 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #295–#267) and mutation.
- **Not verified:**
  - **the phone's search on a real phone:** its keyboard's search key, scrolling 200 hits, a tap's feel; Arabic typed with a real IME;
  - **78d on the real TVs** (option C): a phone's pick playing a channel over whatever screen is on, the TV's own keyboard closed by a pick (`blur()` on Tizen's IME and webOS's virtual keyboard);
  - main's `locked` glue for the phone's search: no e2e locks the licence with a phone in (the router's and the companion's `locked` are unit-tested);
  - **the phone's typing on a real phone**: its own keyboard and IME (Arabic, autocorrect off, Enter as "Done"), a password manager filling the password box;
  - **the heartbeat over Cloudflare itself** (step 34): its close timing, the runtime's pong there, a phone page frozen in the background on a real phone;
  - **the latency of a key on a TV and over a real network** (the harness measures the desktop and local `wrangler dev`);
  - **the pad, the box and the search with a real phone and a real TV**: touch, the look on a small phone, a remote's key and a phone's key at the same moment, the relay over `wss://`;
  - **the phone remote on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes, a phone's keys reaching the player (CH +/−, Play/Pause);
  - **anything on Cloudflare itself** (no account until step 34): the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, the spending limit's behaviour;
  - **the session's speed on a 2020 Samsung** (up to six X25519 per handshake with T2's accept, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:** licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, and "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78d; memory mutation-script-windows, iptv-ui-test-gotchas and gh-pr-checks-watch-race have leg 260 lines):**
- **GitHub outage:**
  - no check suite on a new PR's head means read githubstatus before anything else;
  - a close and reopen queues a run once events flow again;
  - late events can start a second run that cancels the first ("higher priority waiting request"): follow the newest run on the same head.
- **A JSX mutant like `{false ? (<A/>) : (...)}` dies on `next build`'s type check** (the view's narrowing is lost), not on behaviour. Read a fast kill's output, and keep both branches reachable (swap the condition instead).
- **A fake with one state hides the wiring:** the companion test's keyboard was always closed, so dropping the companion's `closeKeyboard` survived. Its setup now has `t.keyboard` (`isOpen`, `dismissed`) and `t.gate`.
- **`display: block` on a row of buttons still shows them side by side** (buttons are inline-block): check widths (each tab half the row), not only the same y.
- **The page's last mutant leaves `.next` built from it:** `pnpm build:web` again after a page mutation group, before any other e2e:web run or the handover.
- **The tv-project search e2e keeps the TV on Settings:** the pad's Back closes the remote screen; a hit's tap opens over Settings; the pad's Back returns to `settingsRow('remote')`. "lablo test" gives 10 hits (8 channels, the movie, the show), copied from `e2e/search.spec.ts`.
- **A phone's Arabic query in e2e:** `fill` one prefix at a time ('ل', 'لا', ...) works, and each fill is one `search` body unless one is in flight.

**Leg 259 (78c), still true:**
- **Rebuild `.next` after every page or CSS change before e2e:web** (`pnpm build:web`, about 1 min).
- **The phone page's CSS:** `.phone__button` (later in phone.css) sets `width: 100%`, so a button beside an input needs a two-class selector. Placeholders are cut at 320 px, and text-fit doesn't measure them: put hints in a line under the row. Add a layout check at 412 and 320 px for any new row; text-fit alone misses layout.
- **Typing in the page's e2e:** `pressSequentially` into a value the page set types at the start (press `End` first). Arabic letters typed into a controlled input landed before the last one: fill letter by letter.
- **`keyboard=own` in tv-project e2e:** onboard without it, then `page.goto('/?<query>&keyboard=own')` and wait for `^live/` and `settled(live)`.
- **Mutation:** a mutant that adds a second key to an object literal is a no-op (the later key wins). A survivor nothing can observe is dead code: remove it and name it in the list.
- **relay-check's dropped-frame test pins the burst's field body as JSON:** a body change can reach `apps/tv/src/vectors/relay-check.test.ts` (grep the body's JSON in tests).
- **A bash heredoc mangles `\n` inside a Python patch:** use the Write tool for patch scripts and Edit for single edits.

**Leg 258 (78b2), still true:**
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`.** Grep `send(data` before adding any new frame kind.
- **A mutant that stops clearing a re-arming timer multiplies the fake timers:** run it alone with its intended test.
- **e2e:web's relay rooms last 30 s:** size e2e flows (and slow mutants) to finish inside the room.
- **The phone page allows 16 pending requests,** so a test can't fill the pacing queue with keys alone.
- **`verify:engines` after a change to relay-check or the companion worker:** `pnpm build:tv` first (it never rebuilds `dist/tv-vectors`).

**Leg 257 (78b1), still true:**
- **Pick one e2e test by `file:line`** (a `-g` dot is one character). Read the control's verdict before trusting any kill.
- **A reaped background mutation group leaves its mutant in the source:** `git checkout` the file, finish in the foreground by name, and **rebuild `.next` before any other e2e:web run**.
- **vitest's CLI filters are substrings of a file's path:** filter with `test/` and check the file count.
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`.** `e2e/alerts.ts` drives an alert in any tv-project spec.
- **The TV app's package is `@lablo/app-tv`**: `pnpm typecheck` at the root checks every package.

**Legs 256–252, still true:**
- **An accept is bound to its open's ephemeral key:** to test which key an accept is under, give two phones the same open.
- **No outer `timeout` around a mutation script:** size groups to fit 10 minutes instead.
- **A guard kept only for TypeScript's narrowing** is a named equivalent in the mutation list.
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** inner quotes break. Use `file:line`.
- **`grep -P` fails in this Git Bash**: poll CI through gh's `--json bucket --jq`.
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')` catches the companion worker's POST; `route.continue` with `cf-connecting-ip: <address>` gives it its own open limit; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **A lazy file's loading screen** shows in e2e only with its first load held. **Text-fit of a screen without lists:** toggle `<html data-large-text="on">`.
- **`ENGLISH` has three parts:** a test that loads only licence.js expects `{...EN, ...EN_LICENCE}`. New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **e2e mutants on the TV's dev app need no build** (Vite serves the sources); web mutants via `build:web` take about 30 s each.
- Local `wrangler dev` passes `cf-connecting-ip` through and keys the limits on it: TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are FULL at 10: a new test there sends its own address.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone.
- Timing bounds: "held for seconds", not tuning (this PC swings 3×).
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790). A running `pnpm relay:dev` on 8790 fails the whole run: stop it first.
- "The TV away" in e2e: hold `RelayService`'s first retry timer (`tv.away()` / `tv.back()` in the remote spec).
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE; rerun the whole group after fixing a survivor.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes. Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- **Tests and lists:**
  - `test/rights-names.test.ts` scans tracked files only (run it after `git add`).
  - A new schema module stays out of protocol's index.
  - Build constants in unit tests: `vi.stubGlobal`, then `vi.unstubAllGlobals()`.
  - A new relay event field reaches the hello pins in `test/*.relay.test.ts`, `test/relay-worker-bundle.test.ts` and `apps/tv/src/vectors/relay-check.ts`.
  - `e2e:web` specs are listed in both Playwright configs (and `changes.mjs` with a `ci-changes` case).
- **Mutation:** a comment-only control per group; check that each kill failed the intended test (grep `> NNN |` and `FAIL` in the outputs).
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js. Probe new TV files: `pnpm exec tsx artifacts/babel-polys69d.ts <files>`.
- **Background work:** CI pollers and mutation groups can get reaped, so use bounded foreground loops and foreground chunks where you can. The unit suite: `pnpm exec vitest run --maxWorkers=3` (about 2.5–4 minutes); `pnpm test:web` separately when web routes change.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after the merge, then wait ~20 s before the next git call. A branch push alone triggers no CI (pushing while private is fine).
- **10 checks**; a run takes ~17–28 min (this leg's good run 18 min).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font install and its ffmpeg install. Locally, `remote-file.test.ts`'s "loads the app's remote.js by default" timed out once under a parallel run (passes alone).

**The shell on this PC:**
- Heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes. Check free memory before a heavy run (about 5.1 GB free at this leg's end).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`), no `rev`, no `grep -P`. There is no prettier in the repo (eslint only).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` (or `-F <file>`) with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:**
  - no secrets, TV binaries, certificates, addresses or personal data (test addresses: TEST-NET and 2001:db8:: only);
  - env names only, and made-up test secrets;
  - no team, league or broadcaster names (the rights-names test);
  - vendors' SDKs and their test keys never go in the repo;
  - **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write. A local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 260's calls** (RELAY 78d's "Refined/Built in leg 260"; ADR-017's "A phone's search"; reversible until 78 ships):
  - the phone searches with the TV's own search (every kind, the profile's order, 200 hits, the parental gate);
  - pages of 50 with "Show more";
  - a hit's tap does what OK on the TV's search does, over whatever the TV shows, and Back returns;
  - locked items aren't offered, so a pick is `missing`, never a parental `locked`;
  - the licence's lock is `locked`;
  - two tabs on the phone, "Remote" and "Search"; a new take starts on "Remote" with the search empty.
- **For 78e to decide (not Omar's):** the lineup's place on the phone (a third tab or a view), navigation, rows' marks, page size, a tap's effect before 78f, locked groups and channels, RTL, and whether 78e splits.
- **Leg 259's calls:** the TV's field is the focused `TextField` (no OK first); each `field` numbered (`f`); a password's value never goes to the phone; the phone's text closes the TV's keyboard and goes in whole, `done` moves DOWN; the box above the pad.
- **Leg 258's calls:** ping as each socket opens, then 30 s after each pong; a missing pong after 10 s drops and reconnects (the session kept); the `lost` 4404 rule kept; the latency harness gates at a 1 s median.
- **Leg 257's calls:** a phone's key goes where the remote's would; no synthetic key events; Home left out; the pad left to right in both languages, 23 keys, no key repeat yet (78h).
- **Leg 256's calls:** T2 and two accepts per open; a new code every 9 minutes; "Allow" first; "Don't allow" opens a new room; Back refuses and closes; a QR's phone is still taken at once.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes; limits 20 codes made and 30 reads per 10 min per address; bare `/r` shows the field; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls:** the yellow key opens the phone remote; the Settings row after "Language"; "Done"/Back on an untaken room closes it; a taken phone stays for the app's life.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78e–78j, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78d, search on the phone (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g "step 78d" --headed --workers=1` (stop `pnpm relay:dev` first; about 1 min for both languages). Or look at the screenshots: `artifacts/screenshots/phone-remote-<en|ar>-search.png` (the phone with the TV's results), `-search-played-tv.png` (the TV playing the tapped channel), and `remote-search-*.png` (the page alone: empty, results, a note, at 412 and 320 px).
   2. By hand: runbook web.md, "Try the TV's side by hand", step 11, after steps 1–3.
   3. A native read of the search's Arabic in `apps/web/src/phone/catalog.ts`:
      - `remote.tabPad` «جهاز التحكم», `remote.tabSearch` «البحث», `remote.search` «ابحث في تلفازك»;
      - `remote.searchHint` «القنوات والأفلام والمسلسلات، بجزء من الاسم», `remote.searching` «جارٍ البحث…», `remote.searchNone` «لا يوجد ما يحتوي هذه الكلمات.»;
      - `remote.searchBest` «أفضل {n} من {total}», `remote.searchMore` «عرض المزيد»;
      - `remote.searchLocked` «لابلو مقفل على تلفازك. راجع تلفازك لفتحه.», `remote.searchMissing` «لم يعد هذا موجودًا على تلفازك. ابحث مرة أخرى.»;
      - `remote.searchRefused` «لا يستطيع تلفازك فعل ذلك الآن. تحقّق ممّا يعرضه.», `remote.searchFailed` «لم يردّ تلفازك. حاول مرة أخرى.».
   4. Is it right that a tap opens the hit over whatever the TV shows (Back returns there), and that 50 rows then "Show more" suits a phone?
3. **78c, the phone's keyboard (desktop):**
   1. `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g keyboard --headed --workers=1`, or the screenshots `phone-remote-<en|ar>-typed(-tv).png` and `remote-type-*.png`.
   2. By hand: runbook web.md step 10.
   3. A native read of the box's Arabic (`remote.type`, `remote.typeNone`, `remote.typePassword`, `remote.typeDone`, `remote.typeRefused` in `catalog.ts`).
   4. Is it right that the phone never sees a stored password, and that typing in its box replaces the whole password?
4. **78b2, the heartbeat and a key's latency (desktop):**
   1. `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g latency --workers=1` prints a `[latency]` line.
   2. `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (about 13 min).
   3. Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
5. **78b1, the pad (desktop):** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g by.its.QR --headed --workers=1`, or `phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`; runbook web.md step 9; a native read of the pad's Arabic. Is a pad without Home and without key repeat (until 78h) right for now?
6. **78a2b and 78a2a, the typed code (desktop):** `-g typed.code` in the tv and remote projects, or `phone-remote-<en|ar>-typed-*.png`, `-allow-*.png` and `remote-code-*.png`; runbook web.md steps 7 and 8; native reads of `remote.allow*`/`remote.refuse` (`apps/tv/src/i18n/ar.ts`) and `remote.badAction`/`remote.code*` (`catalog.ts`). Is a new code every 9 minutes right? Should an allowed phone be remembered (the 78h idea)? If 50 live rooms per address (78y3) isn't the number you want, say which.
7. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 3 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md steps 1–6.
8. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
9. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 1 min). Is 12 h the right life for a phone's seat key?
10. **77d1–77a:** the unit commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–7).
11. **76a3–72c:** as listed in `git show 9dd3dde:HANDOVER.md` ("Checks for Omar" 8–13).
12. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
13. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote:** the yellow key on each remote; the QR scanned by a real phone across the room; the typed code and "Allow"; the pad's keys moving the TV (CH +/− and Play/Pause on the player); the phone's typing closing each TV's own keyboard; **a phone's search tap playing a channel and opening details on each TV**; the companion worker; a key's latency on each TV;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
14. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:** `DATABASE_URL`; `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`; `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`; `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; **`LABLO_RELAY_ORIGIN`** (77d2: the relay's https origin, a build value; the Vercel build fails without it).
    - **a Cloudflare account for the relay (step 77):**
      - **the Workers Paid plan** (US$5 a month), billing notifications, and **a spending limit of US$15 a month above the included usage** (decision 13);
      - "Pseudo IPv4" off on the relay's zone;
      - **step 78y3's cost guard (50 live rooms per address) merged before the first deploy** (decision 12);
      - a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account);
      - then `wrangler deploy` from `apps/relay`, with his word;
      - **after that, the relay's production host goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` and Vercel's `LABLO_RELAY_ORIGIN`.** Until then `PRODUCTION_RELAY_BASE` is null and the store build's phone remote points at the dev relay.
    - **Paymentwall's setup:** the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3; the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, with prices per region; the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox; the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`.
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key.**
    - He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - **the consent screen's new line (decision 11): refusing the TV's ID means no free trial, in en and ar;**
  - **the website sale (decision 10): the web checkout's terms and the paid codes;**
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare):** it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h (77d2);
    - **the typed code:** our server keeps the code's hash, a room id and a public key of the TV's (T2, made per room, never the QR's) for 10 minutes, and the TV registers a new one every 9 minutes while its QR shows (78a2a, 78a2b);
    - 78y3's per-address object will be named by a keyed hash of the address;
    - **a phone's keys, typing and searches go to the TV sealed, and only the TV reads them (78b1, 78c, 78d); the TV tells the phone the focused field's label and text (never a stored password's) and the names, kinds and groups of what its search finds (78c, 78d).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and fourteen CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidates 105–107** (legs 251–253): `git show 9dd3dde:HANDOVER.md` (grep "Candidate").
  - **Candidate 108 (leg 254):** `git show 4c0f952:HANDOVER.md` (grep "Candidate 108").
  - **Candidates 109 and 110 (legs 255, 256):** `git show 66cc02d:HANDOVER.md` (grep "Candidate 109", "Candidate 110").
  - **Candidate 111 (leg 257):** `git show 9abd2f4:HANDOVER.md` (grep "Candidate 111").
  - **Candidate 112 (leg 258):** `git show 223c29d:HANDOVER.md` (grep "Candidate 112": the heartbeat, fakes answering pings, e2e:web rooms of 30 s).
  - **Candidate 113 (leg 259):** `git show 8d7543c:HANDOVER.md` (grep "Candidate 113": remote.js finds the TV's field by TextField's classes; every `field` and `text` body carries `f`; a password's value never leaves the TV; layout checks at 412 and 320 px; `pnpm build:web` before e2e:web).
  - **Candidate 114 (leg 260):** CLAUDE.md's relay lines:
    - the phone's search answers with the TV's own search, and a pick opens through main's shared `openFound`, so changing what OK on a TV search hit does changes the phone's `play` too;
    - `RELAY_SEARCH_ROWS_MAX` stays pinned to core's `SEARCH_LIMIT`;
    - routers for phone requests live in remote.js (main.js has 8.1 KB left);
    - when a PR gets no check suite, read githubstatus before anything else.
