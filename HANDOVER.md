# Lablo IPTV: relay leg 264 opening prompt (written by leg 263, 2026-12-02)

You are leg 264 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–262** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), and 78a–78e of the phone companion:
  - 78a: the TV's "Phone remote" (the QR, the typed code, "Allow"; PRs #290–#292);
  - 78b1: a phone's keys and the pad (PR #293);
  - 78b2: the heartbeat and the latency harness (PR #294);
  - 78c: the phone's keyboard (PR #295);
  - 78d: search on the phone (PR #296);
  - 78e1: the lineup's TV side (PR #297); 78e2: the phone's "Channels" tab (PR #298).

  Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 900 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 263 (this one):** **78f was refined and split in two; 78f1 (the edits' TV side) was built, mutated and merged as `2b25018` (PR #299). 78f1 is ticked** (row 263, `08e9663`). **78f2 (the phone's edit controls) is next.**
  - **Refined** (RELAY 78f's "Refined in leg 263"):
    - 78f splits into **78f1, the TV's side** (done) and **78f2, the phone's edit controls** (next). Nothing in protocol changes: 77b2's edit bodies fit.
    - **Lock stays off the phone.** The wire has no `lock` or `unlock`. A PIN typed on a phone would cross the relay to anyone who saw the TV's QR.
    - **A PIN gap found while refining:** data's channel `reset` drops the lock along with the other changes. The TV's "Undo my changes" offered it on a locked channel with no PIN, while "Unlock channel" always asks. Both paths are now guarded.
  - **Built** (RELAY 78f1's "Built in leg 263"; ADR-017's **"A phone's edits"**; architecture.md "Built in step 78f1"):
    - **remote.js's `apps/tv/src/remote/phone-edits.ts`** (`createPhoneEdits`, `edit(edit)` → `null` or why not):
      - a key is read with `itemsByKey` (live, the stored sources, one key). It gives the `FavouriteItem` (`favouriteItem(item, now())`) and leaves out a locked channel while the session is locked;
      - favourites go as they come. A list that isn't there is `missing`, and so is a key `remove`/`move` names that isn't in the list;
      - a group's `hide`/`show` go as they come. **`move {group, to}` becomes the order Settings › "Channel groups" stores:** every stored source's groups through `railEntries` (hidden ones in, locked ones only while unlocked), once each. The source's own groups are put back in their slots after the moved one goes to `to` among them. A move to its own place writes nothing (`refused`). A group not among its source's groups is `missing`;
      - a channel's `hide`/`rename`/`number` go with the item, `show`/`reset` by key. **A locked channel's `reset` is `locked`**;
      - `refused` where a key would be (`free`), for the worker's `false` (nothing changed, or past a cap) and for failures. **The licence's lock lets edits through.** Edits run in a chain, one after another.
    - **The companion** routes `edit`. After a saved edit it calls the lineup's new `drop()`, so a later page reads afresh.
    - **Main** passes `edits: { engine: dataEngine(), changed: (lists) => void (lists ? live.listsChanged() : live.channelsChanged()) }` through `createRemoteFileHost`.
    - **The TV's PIN fix** (`settings/channel-edit.ts`): "Undo my changes" on a locked channel asks the PIN first, and isn't offered there without the pad.
    - **Tests:** `phone-edits.test.ts` 15; `companion.test.ts` +2 (the old edit test replaced by three); `remote-file.test.ts` (the host passes `edits`); `channel-edit.test.ts` +1 and two expectations. Unit suite: 484 files, 13,756 passed.
    - **Mutation** (`artifacts/mutate78f1.py`, the hand list first): tv 44/44, ce 5/5, each with a passing control, and each kill checked against its test.
    - **Sizes:** main.js 492.3 → 492.4 KB on Tizen (480.4 on webOS), so **7.6 KB left**; remote.js 22.1 → 24.9 KB of 200; settings.js 186.7 of 200.
    - **CI (PR #299):** 10/10 on the first run (8 passed; media and relay skipped). The `changes` job sat queued about 8 minutes first. Merged as `2b25018`. **The repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78f's "Refined in leg 263"**, especially its **"78f2, refine when built"** bullets (grep `78f2, refine when built`), and 78f1's "Built in leg 263";
   - 78e2's "Refined in leg 262" and "Built in leg 262" (the views and rows 78f2 adds controls to);
   - 78g's line (channel order inside a group: built only if it fits the 2,000-edit cap);
   - the last progress rows (262, 263).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): **"A phone's edits"** (what the TV answers to each edit, and `to`'s meaning per kind), **"A phone's lineup"** (the views and rows, "One page request in flight, shared"), "Requests and answers".
3. **For 78f2** (refine first; write the decisions into RELAY 78f2):
   - **The page:** `apps/web/src/remote/state.ts` (`LineupView`, the shelves, `scopesOf`, `backOf`, `sameScope`, `shelfHasMore`, `lineupStuck`), `remote.ts` (the controller's shared page queue), `phone-relay.ts` (`isPage`: an edit isn't a page request; the page allows 16 pending requests), `RemotePage.tsx` (`LineupPanel`, `Shelf`, `LineupRow`), `phone/catalog.ts`, `phone/phone.css`.
   - **What the page sends:**
     - a list's channel move: `to` is the neighbour row's `num − 1` (a list's rows keep the places of keys no source has now);
     - `moveList`: `to` is the neighbour list's index;
     - a group's `move`: `to` is the neighbour group's index in the `groups {src}` view;
     - a new list's id: the page makes it (1 to 32 characters), and data refuses a taken one (`refused`);
     - names: the wire's `text()` refuses a blank one, so a blank name goes as `null` ("Favourites" for a list, the provider's name for a channel);
     - **no "Undo my changes" on a locked channel** (the TV answers `locked`).
   - **After an `ack`:** the view reads its scopes again from 0, up to as many rows as it showed (decide how the rows swap in without losing the scroll). Edits go outside the page queue, one in flight.
   - **The e2e:** `e2e/remote-page-api.spec.ts` (data's `RelayService` as the TV: `Tv.lining`, the bodies each control sends) and `e2e/phone-remote-api.spec.ts`'s tv project (the real TV app: **the first test of main's `edits` glue**: a group hidden or moved shows on the TV's rail, a channel renamed or numbered on the TV's list, a new list holding a channel, a list renamed and deleted).
   - **Probably split 78f2** (state and controller with the remote-project e2e, then the view and the tv-project e2e) if refining shows one leg can't hold all of it.
4. **Memory:**
   - **iptv-data-layer-test-gotchas** (leg 263: `reset` drops the lock; `itemsByKey` as the item source and the lock gate; a macrotask flush for edit chains);
   - iptv-ui-test-gotchas (legs 259–262: the phone page, tabs, rooms, **CI's wider font**); iptv-text-fit-check; iptv-own-keyboard-gotchas; iptv-player-show-while-open;
   - mutation-script-windows (legs 259–262), iptv-tv-bundle-polyfills (main.js 7.6 KB left), iptv-i18n-on-demand;
   - iptv-mock-provider-gotchas, iptv-relay-workerd-gotchas, bg-watcher-memory-reap, iptv-zod-protocol-gotchas;
   - gh-pr-checks-watch-race (leg 263: waits with `python -c "import time; time.sleep(30)"`), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule;
   - use-write-tool-for-doc-batches (leg 263: a `'''` block inside a bash heredoc broke bash itself), relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, then `08e9663` (the RELAY tick and row 263), `2b25018` (PR #299's merge = origin/main), `7a3d0d2`, `cb0e9a6`, `dfba312`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 263, with the repo private);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78f2, the phone's edit controls:**
   - Refine first, against "Read first" 3, and write the decisions into RELAY 78f2. Split it if it won't fit one leg; tick only what merges.
   - Tests first: state (each control's body, the edit queue, the re-read after an ack, each note), controller (edits outside the page queue, one in flight), view, catalog words in en and ar.
   - `pnpm build:web` after every page or CSS change, before e2e:web. Run `pnpm build:tv` and check the budgets only if main.js changes.
   - e2e in both e2e:web projects. Text-fit and layout at 412 and 320 px in en and ar for every new control and form, **with the wide-font check** (a letter-spaced label in the test; Verdana locally).
   - Mutation with the hand list first (templates: `artifacts/mutate78e2.py` for page and phone groups, `artifacts/mutate78f1.py`). Pick single e2e tests by `file:line`, stop a group when its control doesn't survive, and rebuild `.next` after the page group.
   - Docs: ADR-017 ("A phone's edits": the page's part), architecture.md ("Built in step 78f2…"), runbook web.md (by-hand step 13), the progress row. Then tick 78f2 and 78f's parent line.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing:** eslint every file edited since the last full lint, and **`pnpm -s typecheck` after the last e2e edit** (the root tsc checks e2e specs; eslint doesn't).
   - Scan `2b25018..HEAD`'s added lines for secrets (keys, tokens, emails, and addresses other than TEST-NET, 127.0.0.1 and 2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`.
   - Make the repo public, wait ~30 s (`python -c "import time; time.sleep(30)"`), push, then `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `media` and `relay` may read `skipping`, which counts). The `changes` job may sit queued for minutes before the other nine appear.
   - **No check suite after 2–3 minutes** (`gh api repos/Omarmarei/Lablo/commits/<sha>/check-suites --jq .total_count` is 0): read `https://www.githubstatus.com/api/v2/summary.json`, close and reopen the PR once, then bounded polls. A run cancelled with "higher priority waiting request" means a newer run took over: follow the newest run on the same head.
   - Poll in bounded foreground loops through gh's JSON (**never `grep -P`**): `for i in $(seq 1 18); do out=$(gh pr checks N --repo Omarmarei/Lablo --json bucket --jq '[.[].bucket] | group_by(.) | map("\(.[0])=\(length)") | join(" ")'); echo "$(date +%H:%M:%S) $out"; case "$out" in *pending*|"") ;; *) break;; esac; python -c "import time; time.sleep(30)"; done` (9 minutes a call; a run takes 17–28 minutes).
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the annotations (`gh api repos/Omarmarei/Lablo/check-runs/<job>/annotations`) and the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`). A known flake: `gh run rerun <run> --failed` while still public. A real failure: fix and push.
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.
5. **After 78f:** 78g (channel order inside a group, only if it fits the 2,000-edit cap and the query worker; otherwise record why not), then 78h (the phone page's finish: RTL, focus, touch sizes, the screen reader).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `08e9663`, `2b25018` (= origin/main), `7a3d0d2`, `cb0e9a6`, `dfba312`, `cd5bf83`, `be6340a`, `9ad53a3`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. Its `.wrangler/` is untracked and not ours to touch. A leg's shell resets to it after any `cd` outside the worktree, and sometimes on its own: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only; no migration this leg). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 263 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next`, built at the end of leg 262 (no page change since);
  - `dist/` from leg 263's `build:tv` (78f1's code);
  - `artifacts/`:
    - `mutate78f1.py` with `mutate78f1-out/`, `mutate78e2.py` with `mutate78e2-out/`, `mutate78e1.py`, `mutate78d.py`;
    - `babel-polys69d.ts` (the per-file polyfill probe: `pnpm exec tsx artifacts/babel-polys69d.ts <files>`);
    - screenshots (78e2's `remote-lineup-*.png` and `phone-remote-<en|ar>-lineup*.png`; 78d's and 78c's).
- **Scratch (job dir, may be gone):** `p_*.py`, `mem263.py`, `pr78f1.md`.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, workerd, `next start`, Vite or engine container was started this leg (ports 8790, 3100, 3101, 3102 and 5393 free).

## Verified vs not
- **Verified:**
  - 78f1: CI 10/10 (PR #299); mutation tv 44/44 and ce 5/5 with passing controls; local gates (typecheck, eslint on every changed file, the unit suite 484 files and 13,756 passed, `build:tv` with the budgets);
  - 78e2, 78e1, 78d, 78c, 78b2, 78b1, 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #298–#267) and mutation.
- **Not verified:**
  - **main.tsx's `edits` glue end to end** (the data engine, `live.listsChanged()` / `live.channelsChanged()` after a phone's edit): no e2e until 78f2's tv-project test;
  - **the TV's new PIN ask before "Undo my changes" on a locked channel, in a running app** (unit-tested only; the e2e parental specs don't press it);
  - **the Channels tab on a real phone:** scrolling a long group, "Show more", a tap's feel, the marks' words on a small screen, a real phone's fonts;
  - **78e and 78d on the real TVs** (option C): a phone's pick playing over whatever screen is on, including over the open player;
  - main's `locked` glue for the phone's search and lineup: no e2e locks the licence with a phone in;
  - **the phone's typing on a real phone:** its own keyboard and IME (Arabic, autocorrect off, Enter as "Done"), a password manager filling the password box;
  - **the heartbeat over Cloudflare itself** (step 34): its close timing, the runtime's pong there, a phone page frozen in the background on a real phone;
  - **the latency of a key on a TV and over a real network** (the harness measures the desktop and local `wrangler dev`);
  - **the pad, the box, the search and the lineup with a real phone and a real TV:** touch, the look on a small phone, a remote's key and a phone's key at the same moment, the relay over `wss://`;
  - **the phone remote on the real TVs** (option C): remote.js's load, the companion worker, the yellow key on both remotes, a phone's keys reaching the player (CH +/−, Play/Pause);
  - **anything on Cloudflare itself** (no account until step 34): the binding's per-location counts, real latencies, the WAF block, the `cf-connecting-ip` it sends, the spending limit's behaviour;
  - **the session's speed on a 2020 Samsung** (up to six X25519 per handshake with T2's accept, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - **a Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:**
    - licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78f1; memory iptv-data-layer-test-gotchas, gh-pr-checks-watch-race and use-write-tool-for-doc-batches have leg 263 lines):**
- **Data's channel `reset` drops every change, the lock too.** Any path that offers an undo on a locked channel must ask the PIN (the TV's menu now does) or refuse (the phone's `reset` answers `locked`). Grep `op: 'reset'` before adding another.
- **`itemsByKey` serves hidden channels and leaves out locked ones while the session is locked**, so a one-key lookup is both an edit's item source and its lock gate. It checks each item's key itself: a second check in the caller is dead code (a mutant can't see it).
- **A group's order is every stored source's groups** (railEntries with `hidden: []`, locked ones by the session), once each by `groupId`. A phone's `move` refills only its source's slots. A single-source `railEntries` call gives the same subsequence as the all-sources one.
- **A test of a chain of several async edits outruns a 20-microtask `flush`:** flush with a macrotask (`setTimeout(r, 0)`).
- **Waiting in Git Bash:** `python -c "import time; time.sleep(30)"`. `read -t 1 < /dev/zero` returns at once.
- **A Python `'''…'''` block inside a `python - <<'EOF'` heredoc broke bash itself**, and nothing ran: write patch scripts with the Write tool into `$CLAUDE_JOB_DIR/tmp`.
- **CI's `changes` job can sit queued about 8 minutes** before the other nine checks appear. That isn't an outage when `check-suites` reads 1.

**Leg 262 (78e2), still true:**
- **`Player.show(index)` does nothing while the player is open.** Anything that plays a channel over the player (a phone's pick, a reminder's Watch, a future deep link) goes through `watchFound` / main's `playPicked`, never `live.playFound` alone. Its e2e taps a second channel while the first plays.
- **CI's Linux font is wider than Windows' Segoe.** A 320 px layout can pass locally and fail on CI. Reproduce it with `.phone { font-family: Verdana, Tahoma, sans-serif }` for one local run (rebuild, restore, rebuild). Rows of labels: `grid-template-columns: repeat(N, minmax(max-content, 1fr))`. In e2e, check the wide path with `page.addStyleTag` letter-spacing one label.
- **`pnpm typecheck` begins with the root `tsc`, which checks the e2e specs:** run it after the last e2e edit (CI's lint job runs it).
- **An LTR number in an RTL row:** the gap goes on the sibling (`.phone__hit-num + .phone__hit-body`), and the digits need `text-align: right` under `[dir='rtl']`.
- **A fixture row that carries every mark hides each mark's mutant:** assert each mark alone.
- **The remote spec's lineup is three flows per language** (a room lasts 30 s). A held read: `tv.lining = null`, poll `tv.lineups.at(-1)`, then answer it by hand.
- **The tv spec's lineup data:** the mock's live groups in rail order (`LINEUP_GROUPS`; "18+ Test (lock check)" left out while locked); "Test News"'s numbers 1, 2, 10, 11. Rooms `2001:db8:78e::/48` are taken: 78f2 takes `2001:db8:78f:<seed>::1` and `2001:db8:78f:<0x200+seed>::1`.
- **A grep over `apps/`** hits huge wrangler map files: use `git grep -- apps e2e`.

**Leg 261 (78e1), still true:**
- **Reading every channel a screen lists:** `chunk()` drops hidden channels, so the lineup reads `items(refs)` over every slot (a ref needs the source's `gen` from `sourceStatus()`); `items` gives `null` for a user-locked channel while the session is locked (left out, its place still counts); the TV's number is `item.chno ?? place+1`.
- **A lazy file may import only main's modules, or its own.**
- **A `play` routed through two routers answers after a later request's:** the companion tests that pin answer order sort by `re`.
- **The GitHub outage recipe:** one close and reopen, then bounded polls (about 40 minutes in leg 261).

**Leg 260 (78d), still true:**
- **A JSX mutant like `{false ? (<A/>) : (...)}` dies on `next build`'s type check**, not on behaviour. Read a fast kill's output (leg 262: `row.t === 'group' && row.fav` too).
- **A fake with one state hides the wiring:** give fakes a mutable state and test each case.
- **`display: block` on a row of buttons still shows them side by side:** check widths, not only the same y.
- **The page's last mutant leaves `.next` built from it:** run `pnpm build:web` again after a page mutation group.
- **A phone's Arabic query in e2e:** `fill` one prefix at a time.

**Leg 259 (78c), still true:**
- **Rebuild `.next` after every page or CSS change before e2e:web** (`pnpm build:web`, about 1 min).
- **The phone page's CSS:** `.phone__button` sets `width: 100%`, so a button beside an input needs a two-class selector. Placeholders are cut at 320 px and text-fit doesn't measure them. Add a layout check at 412 and 320 px for any new row.
- **Typing in the page's e2e:** `pressSequentially` types at the start of a set value (press `End` first). Fill Arabic letter by letter.
- **`keyboard=own` in tv-project e2e:** onboard without it, then `page.goto('/?<query>&keyboard=own')`.
- **Mutation:** a mutant adding a second key to an object literal is a no-op. A survivor nothing can observe is dead code.
- **relay-check's dropped-frame test pins the burst's field body as JSON.**

**Legs 258–252, still true:**
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`.** Grep `send(data` first.
- **A mutant that stops clearing a re-arming timer multiplies the fake timers:** run it alone.
- **e2e:web's relay rooms last 30 s; the phone page allows 16 pending requests** (edits count among them).
- **`verify:engines` after a change to relay-check or the companion worker:** `pnpm build:tv` first.
- **Pick one e2e test by `file:line`.** Read the control's verdict before trusting any kill.
- **A reaped background mutation group leaves its mutant in the source:** `git checkout` the file and rebuild `.next`.
- **vitest's CLI filters are substrings of a file's path.**
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`.**
- **The TV app's package is `@lablo/app-tv`**: `pnpm typecheck` at the root checks every package.
- **An accept is bound to its open's ephemeral key.** No outer `timeout` around a mutation script. A guard kept only for narrowing is a named equivalent.
- **Python `subprocess` with `['cmd', '/c', '... -g "typed code"']`:** inner quotes break; use `file:line`.
- **`grep -P` fails in this Git Bash.**
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')`; `route.continue` with `cf-connecting-ip`; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **A lazy file's loading screen** shows in e2e only with its first load held. **Text-fit of a screen without lists:** toggle `<html data-large-text="on">`.
- **`ENGLISH` has three parts.** New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **e2e mutants on the TV's dev app need no build;** web mutants via `build:web` take about 30 s each.
- **Local `wrangler dev` passes `cf-connecting-ip` through:** TEST-NET and 2001:db8:: values only. test:relay's opens from 127.0.0.1 are FULL at 10.
- `pnpm load:relay` runs its own `wrangler dev`; run it alone. Timing bounds: "held for seconds", not tuning.
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790): stop `pnpm relay:dev` first.
- "The TV away" in e2e: `tv.away()` / `tv.back()` in the remote spec.
- Mutation: a Read of the source during a run shows a mutant; judge only after DONE.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes. Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- **Tests and lists:** `test/rights-names.test.ts` scans tracked files only (run it after `git add`); a new schema module stays out of protocol's index; build constants in unit tests via `vi.stubGlobal`; a new relay event field reaches the hello pins; `e2e:web` specs are listed in both Playwright configs and in `changes.mjs`.
- **Mutation:** a comment-only control per group; check that each kill failed the intended test.
- **Patch scripts:** write them into `$CLAUDE_JOB_DIR/tmp` with the Write tool. Write turns backslash-u escapes into raw characters.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js; probe new TV files with `artifacts/babel-polys69d.ts`.
- **Background work:** CI pollers and mutation groups can get reaped, so use bounded foreground loops; the unit suite: `pnpm exec vitest run --maxWorkers=3` (about 2.5–4 minutes); `pnpm test:web` separately when web routes change.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create (then ~30 s); private right after the merge (then ~20 s before the next git call). A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font and ffmpeg installs. Locally, `remote-file.test.ts`'s "loads the app's remote.js by default" timed out once under a parallel run.

**The shell on this PC:**
- Heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes. Check free memory before a heavy run.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`), no `rev`, no `grep -P`. No prettier in the repo (eslint only).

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
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, and reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 263's calls** (RELAY 78f's "Refined in leg 263"; ADR-017's "A phone's edits"; reversible until 78 ships):
  - 78f split into the TV's side and the page; no protocol change;
  - **lock stays off the phone**; a phone's `reset` of a locked channel is `locked`; **the TV's "Undo my changes" on a locked channel now asks the PIN** (a behaviour change on the TV);
  - every key is looked up in the catalog (locked channels missing while the session is locked); `remove`/`move` in a list need only the key in the list;
  - a group's `move` refills its source's slots in the all-sources order; a move to its own place is `refused`;
  - the licence's lock lets edits through; edits run one after another; a saved edit drops the lineup's held rows.
- **For 78f2 to decide (not Omar's):** where the "Edit" control sits on a row and how its actions open (RELAY suggests a 48 px button and actions under the row); how the rows refresh after an `ack` without losing the scroll; the edit notes' words; whether 78f2 splits.
- **Leg 262's calls:** a third tab "Channels"; home lists the favourites lists, then the sources; Back and a heading on each view; marks as words; "Show more" per scope with no cap; "Try again"; `missing` shows Back only; the tab keeps its view across tab switches; one queue for the search's and the lineup's pages; a phone's pick closes an open player first, unless it already plays that channel live; the tabs share the row as thirds while the words fit.
- **Leg 261's calls:** 78e split, no protocol change; groups listed as Settings › "Channel groups" lists them; a group's channels include hidden ones, numbered as the live list numbers them; pages of 100; a channel's tap plays it now, search first then the lineup; the licence's lock lets reads through and locks a tap.
- **Leg 260's calls:** the phone searches with the TV's own search; pages of 50 with "Show more"; a hit's tap does what OK on the TV's search does; locked items aren't offered.
- **Leg 259's calls:** the TV's field is the focused `TextField`; each `field` is numbered (`f`); a password's value never goes to the phone; the phone's text goes in whole, and `done` moves DOWN.
- **Leg 258's calls:** ping as each socket opens, then 30 s after each pong; a missing pong after 10 s drops and reconnects; the latency harness gates at a 1 s median.
- **Leg 257's calls:** a phone's key goes where the remote's would; no synthetic key events; Home left out; the pad's 23 keys, no key repeat yet (78h).
- **Leg 256's calls:** T2 and two accepts per open; a new code every 9 minutes; "Allow" first; "Don't allow" opens a new room; Back refuses and closes.
- **Leg 255's calls:** a `RemoteCode` table of its own; a code lives 10 minutes; limits of 20 codes made and 30 reads per 10 min per address; **78y3's cap: 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number).
- **Leg 254's calls:** the yellow key opens the phone remote; the Settings row after "Language"; a taken phone stays for the app's life.
- **Legs 253–245's calls** (ADR-017) and earlier legs' calls stand. **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78f2–78j, 78w, 78x, 78y); 78f's parent line waits for 78f2.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec (tomorrow)** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **78f1, the phone's edits on the TV (no UI yet):**
   1. `pnpm exec vitest run apps/tv/src/remote/phone-edits.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/settings/channel-edit.test.ts` (about 20 s). Read ADR-017's "A phone's edits".
   2. **The TV's behaviour change, by keys** (`pnpm dev`, with a parental PIN set and a channel locked): Settings › "Channels" → the locked channel → "Undo my changes" now asks the PIN first; Back on the pad undoes nothing.
   3. Is it right that **a phone can never lock or unlock** (the PIN stays on the TV), and that a phone's edits still go through while the licence's lock holds (Settings' groups and channels stay open under it)?
3. **78e2, the phone's Channels tab (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g "step 78e2" --headed --workers=1` (stop `pnpm relay:dev` first; about 1 min for both languages). Or look at the screenshots: `artifacts/screenshots/phone-remote-<en|ar>-lineup*.png` and `remote-lineup-*.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", step 12, after steps 1–3.
   3. A native read of the tab's Arabic in `apps/web/src/phone/catalog.ts` (`remote.tabLineup` and the `remote.lineup*` words).
   4. Is it right that the phone lists hidden groups and channels (marked "Hidden") as Settings does, and that a tap plays at once over whatever the TV shows, the player included?
4. **78e1, the lineup's TV side (no UI):** `pnpm exec vitest run apps/tv/src/remote/phone-lineup.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/lazy/remote-file.test.ts` (about 20 s). Read ADR-017's "A phone's lineup".
5. **78d, search on the phone (desktop):** `-g "step 78d"` in the tv project as above, or the screenshots `phone-remote-<en|ar>-search*.png` and `remote-search-*.png`; runbook web.md step 11; a native read of `remote.search*` in `catalog.ts`. Does 50 rows then "Show more" suit a phone?
6. **78c, the phone's keyboard (desktop):** `-g keyboard` in the tv project, or the screenshots `phone-remote-<en|ar>-typed(-tv).png` and `remote-type-*.png`; runbook web.md step 10; a native read of `remote.type*` in `catalog.ts`. Is it right that the phone never sees a stored password?
7. **78b2, the heartbeat and a key's latency (desktop):** `-g latency` in the tv project prints a `[latency]` line; `pnpm build:tv`, then `pnpm verify:engines --self-test --engine chrome68` (about 13 min). Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
8. **78b1, the pad (desktop):** `-g by.its.QR --headed` in the tv project, or the screenshots `phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`; runbook web.md step 9; a native read of the pad's Arabic. Is a pad without Home and without key repeat (until 78h) right for now?
9. **78a2b and 78a2a, the typed code (desktop):** `-g typed.code` in the tv and remote projects, or the screenshots `phone-remote-<en|ar>-typed-*.png`, `-allow-*.png` and `remote-code-*.png`; runbook web.md steps 7 and 8; native reads of `remote.allow*`/`remote.refuse` (`apps/tv/src/i18n/ar.ts`) and `remote.badAction`/`remote.code*` (`catalog.ts`). Is a new code every 9 minutes right? If 50 live rooms per address (78y3) isn't the number you want, say which.
10. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 4 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md steps 1–6.
11. **77e, abuse and load (desktop, no UI):** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
12. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 2 min). Is 12 h the right life for a phone's seat key?
13. **77d1–72c:** the commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–13).
14. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
15. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote:**
      - the yellow key on each remote; the QR scanned by a real phone across the room; the typed code and "Allow";
      - the pad's keys moving the TV (CH +/− and Play/Pause on the player); the phone's typing closing each TV's own keyboard;
      - **a phone's search tap and Channels tap playing a channel on each TV, including over the open player**; a phone's edits showing on each TV's rail and lists (after 78f2);
      - the companion worker; a key's latency on each TV;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
16. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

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
    - **a phone's keys, typing, searches, lineup reads and edits go to the TV sealed, and only the TV reads them (78b1, 78c, 78d, 78e, 78f). The TV tells the phone:**
      - the focused field's label and text (never a stored password's);
      - the names, kinds and groups of what its search finds;
      - **its sources', lists', groups' and channels' names, numbers and marks (hidden, locked, favourite, edited) (78e)**;
      - **and a phone can change the TV's favourites lists, hidden groups and their order, and its channels' names, numbers and hiding (78f1 built the TV's side; never a lock).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and seventeen CLAUDE.md gaps wait for his word:**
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
  - **Candidate 112 (leg 258):** `git show 223c29d:HANDOVER.md` (grep "Candidate 112").
  - **Candidate 113 (leg 259):** `git show 8d7543c:HANDOVER.md` (grep "Candidate 113").
  - **Candidate 114 (leg 260):** `git show d446d56:HANDOVER.md` (grep "Candidate 114").
  - **Candidate 115 (leg 261):** `git show 14e1382:HANDOVER.md` (grep "Candidate 115").
  - **Candidate 116 (leg 262):** `git show 9ad53a3:HANDOVER.md` (grep "Candidate 116": plays over the player go through `watchFound`/`playPicked`; phone layouts hold on CI's wider font; `pnpm typecheck` covers e2e specs).
  - **Candidate 117 (leg 263):** CLAUDE.md's security lines:
    - every phone edit goes through the same `ProfileEdit` the TV's screens make (remote.js's `phone-edits.ts`), never a write of its own;
    - a phone never locks or unlocks: the PIN stays on the TV, and any undo that would drop a lock asks the PIN on the TV or is refused (data's `reset` drops the lock too).
