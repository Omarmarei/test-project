# Lablo IPTV: relay leg 266 opening prompt (written by leg 265, 2026-12-03)

You are leg 266 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–264** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), and 78a–78f2a of the phone companion:
  - 78a: the TV's "Phone remote" (the QR, the typed code, "Allow"; PRs #290–#292);
  - 78b1: a phone's keys and the pad (PR #293); 78b2: the heartbeat and the latency harness (PR #294);
  - 78c: the phone's keyboard (PR #295); 78d: search on the phone (PR #296);
  - 78e1: the lineup's TV side (PR #297); 78e2: the phone's "Channels" tab (PR #298);
  - 78f1: the edits' TV side (PR #299); 78f2a: the phone's edit controls for groups and channels (PR #300).

  Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 900 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 265 (this one):** **78f2b (the phone's edit controls for favourites lists) was refined, built, mutated and merged as `76793f6` (PR #301). 78f2b, 78f2 and 78f are ticked** (`a1c7f74`, row 265). **78g is next.**
  - **Refined** (RELAY 78f2b's "Refined in leg 265").
  - **Built** (RELAY 78f2b's "Built in leg 265"; ADR-017's "A phone's edits", its "The lists' controls (step 78f2b)" bullet; architecture.md "Built in step 78f2b"; runbook web.md's lists bullet and by-hand step 14):
    - **Home's lists** get the Edit pencil: Rename (the form starts with the name, empty for the default list; its hint "Leave it empty to call it Favourites"), "Move up", "Move down", and Delete. Delete asks "Delete this list?" first, with Delete in the page's danger colour and the focus on Cancel. **"New list"** sits under the lists while there are fewer than 20 (`RELAY_LISTS_MAX`, pinned to data's `MAX_FAVOURITE_LISTS`). Its form's Save is "Create list", and the page makes the id as the TV's `newListId` does.
    - **A list's channels:** "Move up", "Move down" (`to` = the neighbour row's `num − 1`, its place in the list's keys) and "Remove from this list".
    - **A group's channel:** the first action is **"Add to a list"**, a picker that reads the TV's lists when it opens (in the controller's page queue, outside the view's shelves). It shows each list with its count, "New list" (made with the channel in it) and Cancel. A refused add says "It's in that list already, or the list is full."; a refused new list says "Couldn't make the list.".
    - **The TV (remote.js 24.9 → 25.0 KB):** `phone-lineup.ts` reads `lists` and `sources` whole for each page and never makes them the held scope. Before this, the picker's read would turn a later tap on the group's channels into `missing`.
    - **The code:**
      - `state.ts`: targets `{t:'list', id}` and `{t:'new'}`; `actionsOf(view, rows, index, total)` and `actEdit(view, rows, index, act)` take the shelf's rows; `pickEdit`, `listsRoom`, `newListId`, `newListEdit`; forms `name`/`new`/`pick`/`delete`; `LineupEdit.lists`; event `editLists`.
      - `remote.ts`: `lists()`.
      - `RemotePage.tsx`: `ListPicker`, `DeleteQuestion`, `NewList`, `EditForm`'s `save`, `rowName`, `editNoteText`.
      - 10 words in en and ar (`remote.addToList`, `addRefused`, `listNew`, `listCreate`, `listNameHint`, `listRefused`, `listDelete`, `listDeleteTitle`, `listDeleteBody`, `listRemove`); `phone.css` (`.phone__pick*`, `.phone__button--danger`).
    - **Found by the screenshots:** Delete first showed in the accent colour, because its modifier rule sat before `.phone__button`'s, which has the same weight. It now follows the base rule, and the e2e checks the colour.
    - **Not as refined:**
      - The tv-project test doesn't move or remove a list's channels (the remote project and `phone-edits.test.ts` cover those bodies). Instead it plays a list's channel, and taps a group's channel after the picker's reads; that tap fails when the old `held = scope` is put back.
      - The picker's and the question's Cancel put the focus on the first action, not on the one used (left for 78h).
    - **Tests:** remote-state +13 (78f2a's tests moved to the new signatures), remote-controller +2, phone-catalog +1, phone-lineup +1, relay-bodies +1, companion (a re-read test on a group); e2e remote project 3 en + 3 ar, tv project en + ar. Unit suite 484 files, 13,829 passed.
    - **Mutation** (`artifacts/mutate78f2b.py`): tv 5/5, phone 44/44, page 19/19, each group with a passing control; every kill checked against its assertion.
    - **CI (PR #301):** 10/10 on the first run, none skipped, about 18 minutes. Merged as `76793f6`. **The repo is PRIVATE again.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 78g's line**: "Reordering channels inside a group. A new data operation, built only if refine shows it fits the 2,000-edit cap and the query worker. Otherwise record that it wasn't done, and why." Done when: "standard done, or the decision is in the row";
   - [docs/PLAN-2.md](docs/PLAN-2.md) line 285 (the same rule);
   - 78f's "Refined in leg 263" (the edits' TV side: what a phone can change), 78h's and 78i's lines;
   - the last progress rows (264, 265).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "A phone's edits" and "A phone's lineup".
3. **For 78g's refine** (write the decision into RELAY 78g, whichever way it goes):
   - **The cap:** `packages/data/src/channel-edits.ts` (`MAX_CHANNEL_EDITS = 2000`: "the most changed channels a profile keeps"; a `ChannelEdit`'s fields `name`, `number`, `locked`, and hiding) and `channel-changes.ts` (line 97: a new channel's edit past the cap is `null`). Ask: where would an order inside a group live (one entry per group with its keys, or a place per channel)? What does reordering a 500-channel group cost against 2,000 entries?
   - **The query worker:** how a group's channels are served in order today (`shownChunks`, `items(refs)`, the TV's number `chno ?? place+1`; memory iptv-data-layer-test-gotchas). Would an order need every chunk of the group read and sorted? Check the worker's memory (memory iptv-v8-substring-retention, iptv-bench-measurement).
   - **The TV's own screens:** does Settings › Channels offer a channel move today? (grep `apps/tv/src/settings` for `move`). The phone's `move` for a group's channel doesn't exist on the wire (`relay-frames.ts`'s channel edits are `hide`/`show`/`rename`/`number`/`reset`); a new kind is a protocol change.
   - **Groups' order already exists** (78f1: a group's `move` refills its source's slots in the order Settings › "Channel groups" stores), so a channel order would be a sibling of that, not of the channel edits.
   - If it doesn't fit, or would need a big new data structure for little value, record "not built" with the numbers and reasons in RELAY 78g and a progress row, tick 78g with that note, and go on to 78h in the same leg if there is room. That tick can ride in 78h's PR.
4. **For 78h** (the phone page's finish: RTL, focus and touch sizes, the screen reader, en and ar; e2e with the phone and the TV): include **the focus after the picker's and the question's Cancel** (back to the action used: "Add to a list" or Delete), and the other 78f2 focus notes in RELAY 78f2a/78f2b.
5. **Memory:**
   - **iptv-ui-test-gotchas** (leg 265: a modifier class after its base rule; a list's `total` counts keys while its rows skip missing ones; a list's rows carry no fav mark; **rooms: `78f` is full, and "78g" and "78h" are not hex**: take an unused block such as `2001:db8:7807:` after `git grep -n "2001:db8:78" -- e2e`);
   - **mutation-script-windows** (leg 265: `line_of` must match one title of an en/ar pair; a pattern that occurs twice needs a line of context), **bg-watcher-memory-reap**;
   - iptv-data-layer-test-gotchas, iptv-v8-substring-retention, iptv-bench-measurement (for 78g);
   - iptv-text-fit-check, iptv-own-keyboard-gotchas, iptv-player-show-while-open, iptv-tv-bundle-polyfills (main.js 7.6 KB left), iptv-i18n-on-demand;
   - iptv-mock-provider-gotchas, iptv-relay-workerd-gotchas, iptv-zod-protocol-gotchas;
   - gh-pr-checks-watch-race (leg 265: a foreground `sleep` is refused), iptv-repo-public-lablo, iptv-ci-media-ffmpeg-apt, iptv-rights-names-rule;
   - use-write-tool-for-doc-batches, relay-peer-session-decisions.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, then `a1c7f74` (the RELAY tick and row 265), `76793f6` (PR #301's merge = origin/main), `d9fd8aa`, `a1b9c37`;
   - `origin/relay/iptv-20261101-214120` is this handover's commit (pushed at the end of leg 265, with the repo private);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 78g, reordering channels inside a group:** refine against "Read first" 3 and write the decision into RELAY 78g.
   - **If it fits:** a whole slice (data op and its cap, the query worker's order, the TV's Settings if it gets one, the wire, the phone's controls, tests first, e2e in both e2e:web projects, mutation in the foreground, docs, CI, merge), split as 78f was if it outgrows a leg.
   - **If not:** the decision with its numbers in RELAY 78g and a progress row, 78g ticked as "not built", then 78h.
4. **Step 78h, the phone page's finish:** refine first (RTL, focus after every control, touch sizes of 48 px, the screen reader's names and live notes, en and ar), then tests first, `pnpm build:web` after every page or CSS change, e2e in both projects, text-fit and layout at 412 and 320 px with the wide-font check, mutation, docs, CI, merge, tick.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing:** `pnpm -s lint` (or eslint on every changed file) and **`pnpm -s typecheck` after the last e2e edit**.
   - Scan `76793f6..HEAD`'s added lines for secrets (keys, tokens, emails, and addresses other than TEST-NET, 127.0.0.1 and 2001:db8::). Run `vitest run test/rights-names.test.ts` after `git add`.
   - Make the repo public, wait ~30 s (`timeout 35 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `engines`, `media` or `relay` may read `skipping`, which counts).
   - Poll in bounded foreground loops of under 10 minutes: `F=<file>; end=$((SECONDS+540)); while [ $SECONDS -lt $end ]; do gh pr checks N -R Omarmarei/Lablo > "$F" 2>&1; grep -q -E "pending|in_progress|queued" "$F" || break; timeout 45 tail -f /dev/null; done; cut -f1-3 "$F"`. A run takes about 18–20 minutes; e2e 2/2 is the long job. A bare foreground `sleep` is refused by the harness.
   - **No check suite after 2–3 minutes:** read githubstatus, close and reopen the PR once, then bounded polls.
   - **Green:** `gh pr merge N --merge`, check that `gh run list --status in_progress` is empty, then make the repo private at once.
   - **Red:** read the annotations and the job log. A known flake: `gh run rerun <run> --failed` while still public. A real failure: fix and push.
   - Then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.
6. **After 78h:** 78i (no plaintext: the relay's logs and frames hold no channel name, URL or login; mutation of the sealing), then 78j `[needs TV]` (skip under option C), then 78w1 `[needs Omar]` (the payment company research, then his pick).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's (RELAY row 265's commit list gains `2c1ada5`, and HANDOVER.md), `a1c7f74`, `76793f6` (= origin/main), `d9fd8aa`, `a1b9c37`, `df975d0`, `7743d6b`, `9dc9d60`, `2c1ada5`, `161fa00`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. Its `.wrangler/` is untracked and not ours to touch. A leg's shell resets to it after any `cd` outside the worktree, and after a reconnect: use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (test-only; no migration this leg). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 265 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1; Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*` (the Chromium 68 snapshot in `.cache/engines`);
  - `apps/web/.next`, built at 02:23 after the page mutation group; run `pnpm build:web` again before any e2e:web anyway;
  - `dist/` from leg 265's `build:tv` (the TV change in `phone-lineup.ts`);
  - `artifacts/`: `mutate78f2b.py`, `mutate78f2a.py` (with `-out/`), `mutate78f1.py`, `mutate78e2.py`, `mutate78e1.py`, `mutate78d.py`; `babel-polys69d.ts`; screenshots (78f2b's `remote-edit-(list|list-name|list-delete|list-new|list-refused|list-channel|picker|picker-refused|picker-new)-<en|ar>-<412|320>.png` and `phone-remote-<en|ar>-edit-(picked|lists|lists-tv).png`; 78f2a's, 78e2's, 78d's and 78c's).
- **Scratch (job dir, may be gone):** `pagepatch.py`, `statetestpatch.py`, `e2epatch.py`, `tve2epatch.py`, `heldcheck.py` (puts the old held scope back, runs the tv test by `file:line`, restores it), `docspatch.py`, `tickpatch.py`, `pr-body.md`.
- **Docker:** `lablo-web-postgres-1` is up. No `wrangler dev`, `next start`, Vite or engine server is left running (ports 3101, 3102, 5393, 8790 free at the end of leg 265). Free memory was 4.9 GB.

## Verified vs not
- **Verified:**
  - 78f2b: CI 10/10 (PR #301); mutation tv 5/5, phone 44/44, page 19/19 with passing controls; local: the unit suite (484 files, 13,829 passed), typecheck, lint, the remote project (29/29), the tv project's 78f2b test (2/2) and 78d, 78e2 and 78f2a again (6/6); `build:tv` (remote.js 25.0 of 200 KB; main.js 492.4 KB on Tizen, 480.4 on webOS, unchanged).
  - **The held-scope fix end to end:** the tv test's tap after the picker's reads plays on the TV, and fails with the old line put back.
  - **Delete's danger colour** (the e2e reads its computed background).
  - 78f2a, 78f1, 78e2, 78e1, 78d, 78c, 78b2, 78b1, 78a2b, 78a2a, 78a1, 77e–77a, 76a3–73b2a: CI each (PRs #300–#267) and mutation.
- **Not verified:**
  - **the lists' controls on a real phone:** the picker's read on a slow network, the Delete question with a screen reader (the focus on Cancel), Arabic list names typed on a phone's own keyboard;
  - **a phone's list changes on the real TVs' rails** (option C);
  - the edit controls on a real phone: touch on the 48 px pencil, the scroll on a long group while the view is read again in place, a phone's numeric keyboard in Arabic, the focus after a move with a screen reader (78h);
  - **the TV's PIN ask before "Undo my changes" on a locked channel, in a running app** (unit-tested only);
  - the Channels tab on a real phone: scrolling a long group, "Show more", a tap's feel, a real phone's fonts;
  - **78e, 78d and 78f on the real TVs** (option C): a phone's pick playing over whatever screen is on; a phone's edits on each TV's rail and lists;
  - main's `locked` glue for the phone's search and lineup: no e2e locks the licence with a phone in;
  - the phone's typing on a real phone: its own keyboard and IME, a password manager filling the password box;
  - **the heartbeat over Cloudflare itself** (step 34); the latency of a key on a TV and over a real network;
  - the pad, the box, the search, the lineup and the edits with a real phone and a real TV, the relay over `wss://`;
  - the phone remote on the real TVs (option C): remote.js's load, the companion worker, the yellow key on both remotes, a phone's keys reaching the player;
  - **anything on Cloudflare itself** (no account until step 34);
  - the session's speed on a 2020 Samsung (up to six X25519 per handshake, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - a Samsung purchase against the real server; Paymentwall's real SDK anywhere (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:** licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (78f2b; memory iptv-ui-test-gotchas, mutation-script-windows and gh-pr-checks-watch-race have leg 265 lines):**
- **A CSS modifier class goes after its base rule.** `.phone__button--danger` above `.phone__button` (same weight) lost, so Delete showed in the accent colour. Every test passed; only the screenshot showed it. **Look at every new screenshot before the PR**, and pin a colour that matters with `toHaveCSS`.
- **A favourites list's `total` is its key count, but its rows skip keys no source has**, so a re-read of a list asks one page more than the rows shown. A list's own rows carry no `fav` mark (`favs: null`).
- **The TV's held scope:** `play` and "Show more" use the held rows; only views' scopes (a source's groups, a group's channels, a list's channels) are held now. Any new read outside the view (like the picker's) must not replace it.
- **The page's actions take the shelf's rows:** `actionsOf(view, rows, index, total)` and `actEdit(view, rows, index, act)`. A test helper `at(row, index)` builds a rows array with the row at an index.
- **The remote spec's fake TV keeps favourites as data does** (`FakeList`, `applyFavourite`: data's refusals, a no-op is `refused`); `listRows` gives a list's rows from its keys. `actsFit` checks the pair of buttons in a form or the question.
- **Proving a TV fix end to end:** put the old line back in a script that restores it in `finally`, run the tv test by `file:line` (`-g "..."` through `cmd /c` finds no tests), and read the failure.
- **Mutation:** `line_of` by a title substring matched both the en and the ar test: pick words only one title has. A pattern that occurs twice needs a line of context; write those in a Write-tool script, since a heredoc turns `\\n` into a real newline.
- **A foreground `sleep N` is refused by the harness:** wait with `timeout 35 tail -f /dev/null`, or run a bounded until-loop in the background and wait for its notice.

**Leg 264 (78f2a), still true:**
- **Never list a mutant that makes an unbounded loop** (`r/edit-shift` resent an edit forever and got the run reaped). Run mutation groups in the foreground: unit groups in one call, page groups 8 a call (about 40 s a mutant). Before rerunning by name, `python -I -X utf8 artifacts/mutate<step>.py patterns`: a count of 0 means that mutant is still in the source.
- **The pad's Back from Settings lands the TV's focus on `live/header/5`**, not `live/rail/0`.
- **The re-read's design:** the controller hands the state its plan inside `edited`; `paging.opened` stops a re-read when a view opened since; an `edited` with nothing `saving` still marks the new view's shelves.
- **Rows are keyed by index**, so a moved row's `RowEdit` mounts fresh where it lands; the focus effect treats a first mount after a move as settled.
- **In the tv spec, `e2e/live-rows.ts`'s `rows` clashes with a local `rows`:** import it as `liveRows`. The rail's chips: `[data-testid^=chip-] .z-chip__label` through `stripIsolates`.
- **The remote spec's edit flows:** `Tv.editing` answers each edit; `null` leaves one unanswered (answer later with `tv.service.answer({ k: 'ack', re: tv.edits.at(-1)!.n, why })`).

**Leg 263 (78f1), still true:**
- **Data's channel `reset` drops every change, the lock too.** Any undo on a locked channel must ask the PIN (the TV's menu does) or refuse (the phone's `reset` answers `locked`).
- **`itemsByKey` serves hidden channels and leaves out locked ones while the session is locked.**
- **A group's order is every stored source's groups** (railEntries with `hidden: []`), once each by `groupId`. A phone's `move` refills only its source's slots.
- **A test of a chain of several async edits outruns a 20-microtask `flush`:** flush with a macrotask (`setTimeout(r, 0)`).
- **Waiting in Git Bash:** `timeout 35 tail -f /dev/null` or `python -c "import time; time.sleep(30)"`; `read -t 1 < /dev/zero` returns at once.
- **Write patch scripts with the Write tool into the job's tmp folder**; a Python `'''…'''` block inside a heredoc broke bash.
- **CI's `changes` job can sit queued about 8 minutes** before the other nine checks appear.

**Leg 262 (78e2), still true:**
- **`Player.show(index)` does nothing while the player is open.** Anything that plays a channel over the player goes through `watchFound` / main's `playPicked`.
- **CI's Linux font is wider than Windows' Segoe.** Reproduce with `.phone { font-family: Verdana, Tahoma, sans-serif }` for one local run (rebuild, restore, rebuild). Rows of labels: `grid-template-columns: repeat(N, minmax(max-content, 1fr))`. In e2e, check the wide path with `page.addStyleTag` letter-spacing.
- **`pnpm typecheck` begins with the root `tsc`, which checks the e2e specs:** run it after the last e2e edit.
- **An LTR number in an RTL row:** the gap goes on the sibling, the digits need `text-align: right` under `[dir='rtl']`.
- **A fixture row that carries every mark hides each mark's mutant:** assert each mark alone.
- **The remote spec's flows fit a 30 s room each**; a held read: `tv.lining = null`, poll `tv.lineups.at(-1)`, then answer by hand.
- **The tv spec's lineup data:** `LINEUP_GROUPS` in rail order ("18+ Test (lock check)" left out while locked); "Test News"'s numbers 1, 2, 10, 11.
- **A grep over `apps/`** hits huge wrangler map files: use `git grep -- apps e2e`.

**Leg 261 (78e1), still true:**
- **Reading every channel a screen lists:** `chunk()` drops hidden channels, so the lineup reads `items(refs)` over every slot; the TV's number is `item.chno ?? place+1`.
- **A lazy file may import only main's modules, or its own.**
- **A `play` routed through two routers answers after a later request's:** companion tests that pin answer order sort by `re`.
- **The GitHub outage recipe:** one close and reopen, then bounded polls.

**Legs 260–252, still true:**
- **A JSX mutant like `{false ? (<A/>) : (...)}` can die on `next build`'s type check**, not on behaviour: read a fast kill's output.
- **A fake with one state hides the wiring:** give fakes a mutable state and test each case.
- **`display: block` on a row of buttons still shows them side by side:** check widths, not only the same y.
- **The page's last mutant leaves `.next` built from it:** `pnpm build:web` again after a page group.
- **A phone's Arabic query in e2e:** `fill` one prefix at a time.
- **Rebuild `.next` after every page or CSS change before e2e:web.**
- **The phone page's CSS:** `.phone__button` sets `width: 100%`; placeholders are cut at 320 px and text-fit doesn't measure them; add a layout check at 412 and 320 px for any new row.
- **Typing in the page's e2e:** `pressSequentially` types at the start of a set value (press `End` first).
- **`keyboard=own` in tv-project e2e:** onboard without it, then `page.goto('/?<query>&keyboard=own')`.
- **Mutation:** a mutant adding a second key to an object literal is a no-op; a survivor nothing can observe is dead code; a mutant that stops clearing a re-arming timer multiplies the fake timers (run it alone).
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`.** Grep `send(data` first.
- **e2e:web's relay rooms last 30 s; the phone page allows 16 pending requests** (edits count among them).
- **`verify:engines` after a change to relay-check or the companion worker:** `pnpm build:tv` first.
- **Pick one e2e test by `file:line`** (the mutation scripts find it by title with `line_of`). Read the control's verdict before trusting any kill.
- **vitest's CLI filters are substrings of a file's path** (`test` matches every file).
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`.**
- **The TV app's package is `@lablo/app-tv`.** No outer `timeout` around a mutation script.
- **`grep -P` fails in this Git Bash.**
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')`; `route.continue` with `cf-connecting-ip`; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **`ENGLISH` has three parts.** New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **Local `wrangler dev` passes `cf-connecting-ip` through:** TEST-NET and 2001:db8:: values only.
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790): stop `pnpm relay:dev` first.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes. Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- **Tests and lists:** `test/rights-names.test.ts` scans tracked files only (run it after `git add`); a new schema module stays out of protocol's index; `e2e:web` specs are listed in both Playwright configs and in `changes.mjs`.
- **Patch scripts:** Write turns backslash-u escapes into raw characters.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js; probe new TV files with `artifacts/babel-polys69d.ts`.
- **Background work gets reaped while the session is idle:** CI pollers, e2e and mutation runs belong in bounded foreground calls; the unit suite: `pnpm exec vitest run --maxWorkers=3`.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create (then ~30 s); private right after the merge (then ~20 s before the next git call). A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font and ffmpeg installs.

**The shell on this PC:**
- Heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes. Check free memory before a heavy run (PowerShell `Get-CimInstance Win32_OperatingSystem`; 4.9 GB physical free at the end of leg 265).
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
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, and reply to the `from=` address only when asked or on a conflict. (Leg 265's API connection dropped at 02:56 while writing this handover; leg 264's tab relayed Omar's "continue".)

## Open decisions and gates
- **Leg 265's calls** (RELAY 78f2b's "Refined in leg 265"; ADR-017's "A phone's edits"; reversible until 78 ships):
  - Delete asks first, as the TV does, with the focus on Cancel and Delete in the danger colour;
  - "New list" under home's lists while there are fewer than 20; the page makes the id as the TV does;
  - "Add to a list" is a group's channel's first action; its picker reads the lists each time it opens; its "New list" makes the list with the channel in it;
  - **a refused add can't say which** (already in that list, or the list full), since the phone doesn't see a list's keys;
  - a list's channel moves to the neighbour row's place in the keys; "Move down" only while the next row is on show;
  - **the TV reads the lists and the sources whole and never holds them**;
  - the picker's and the question's Cancel focus the first action for now (78h).
- **For 78g to decide (not Omar's):** whether a channel order inside a group fits the 2,000-edit cap and the query worker; if not, record why.
- **Leg 264's calls:** 78f2 split by what is edited; a 48 px pencil at each editable row's end, the actions under the row, forms in their place; empty is `null` only for an edited channel; the value on show sends nothing; Arabic digits count; one edit at a time; the view read again in place; a move keeps its actions on the moved row; the note under the actions.
- **Leg 263's calls:** 78f split into the TV's side and the page; no protocol change; **lock stays off the phone**; a phone's `reset` of a locked channel is `locked`; **the TV's "Undo my changes" on a locked channel asks the PIN**; a group's `move` refills its source's slots; a move to its own place is `refused`; the licence's lock lets edits through; edits run one after another; a saved edit drops the lineup's held rows.
- **Leg 262's calls:** a third tab "Channels"; home lists the favourites lists, then the sources; marks as words; "Show more" per scope; "Try again"; the tab keeps its view; one queue for the search's and the lineup's pages; a phone's pick closes an open player first.
- **Legs 261–254's calls** (ADR-017) and earlier legs' calls stand: the lineup's views and pages of 100; the phone's search pages of 50; the TV's focused field and passwords never sent; the heartbeat's 30 s and 10 s; T2 and "Allow"; the `RemoteCode` table, a code's 10 minutes, its limits, **78y3's cap of 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number); the yellow key; a taken phone stays for the app's life.
- **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78g–78j, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **The two store tickets were due 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **78f2b, the phone's favourites lists (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g "step 78f2b" --headed --workers=1` (stop `pnpm relay:dev` first; about 40 s for both languages). Or look at the screenshots: `artifacts/screenshots/phone-remote-<en|ar>-edit-(picked|lists|lists-tv).png` (the phone and the TV's rail) and `remote-edit-(list|list-name|list-delete|list-new|picker|picker-new|…)-<en|ar>-<412|320>.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", step 14, after steps 1–3.
   3. A native read of the Arabic in `apps/web/src/phone/catalog.ts`: `remote.addToList` … `remote.listRemove` (10 words).
   4. Is it right that "Add to a list" can't tell "already in that list" from "the list is full" (one line says both), and that Delete asks first?
3. **78f2a, the phone's edit controls for groups and channels:** `-g "step 78f2a"` in the tv project as above, or `phone-remote-<en|ar>-edit-(groups|channel|tv).png` and `remote-edit-*.png`; runbook web.md step 13; a native read of `remote.edit`, `remote.groupHide`…`remote.editLocked` (20 words). Is it right that a phone can't undo a channel the PIN guards, and that every edit control waits while one edit is saved and the view is read again?
4. **78f1, the phone's edits on the TV:** `pnpm exec vitest run apps/tv/src/remote/phone-edits.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/settings/channel-edit.test.ts` (about 20 s). **The TV's behaviour change, by keys** (`pnpm dev`, a parental PIN set and a channel locked): Settings › "Channels" → the locked channel → "Undo my changes" now asks the PIN first. Is it right that **a phone can never lock or unlock**, and that a phone's edits still go through while the licence's lock holds?
5. **78e2, the phone's Channels tab:** `-g "step 78e2"` in the tv project, or `phone-remote-<en|ar>-lineup*.png` and `remote-lineup-*.png`; runbook web.md step 12. Is it right that the phone lists hidden groups and channels (marked "Hidden"), and that a tap plays at once over whatever the TV shows?
6. **78e1, the lineup's TV side (no UI):** `pnpm exec vitest run apps/tv/src/remote/phone-lineup.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/lazy/remote-file.test.ts`. Read ADR-017's "A phone's lineup".
7. **78d, search on the phone:** `-g "step 78d"` in the tv project, or `phone-remote-<en|ar>-search*.png` and `remote-search-*.png`; runbook web.md step 11. Does 50 rows then "Show more" suit a phone?
8. **78c, the phone's keyboard:** `-g keyboard` in the tv project, or `phone-remote-<en|ar>-typed(-tv).png` and `remote-type-*.png`; runbook web.md step 10. Is it right that the phone never sees a stored password?
9. **78b2, the heartbeat and a key's latency:** `-g latency` in the tv project prints a `[latency]` line. Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
10. **78b1, the pad:** `-g by.its.QR --headed` in the tv project, or `phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`; runbook web.md step 9. Is a pad without Home and without key repeat (until 78h) right for now?
11. **78a2b and 78a2a, the typed code:** `-g typed.code` in the tv and remote projects, or `phone-remote-<en|ar>-typed-*.png`, `-allow-*.png` and `remote-code-*.png`; runbook web.md steps 7 and 8. Is a new code every 9 minutes right? If 50 live rooms per address (78y3) isn't the number you want, say which.
12. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 4 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md steps 1–6.
13. **77e, abuse and load:** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
14. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 3 min). Is 12 h the right life for a phone's seat key?
15. **77d1–72c:** the commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–13).
16. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
17. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote:** the yellow key on each remote; the QR scanned by a real phone across the room; the typed code and "Allow"; the pad's keys moving the TV; the phone's typing closing each TV's own keyboard; **a phone's search and Channels taps playing on each TV, over the open player too; a phone's edits (groups, channels, favourites lists) showing on each TV's rail and lists**; the companion worker; a key's latency on each TV;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
18. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets (due 3 Dec; Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:** `DATABASE_URL`; `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`; `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`; `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; **`LABLO_RELAY_ORIGIN`** (the relay's https origin, a build value; the Vercel build fails without it).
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
    - **the relay (Cloudflare):** it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h;
    - **the typed code:** our server keeps the code's hash, a room id and a public key of the TV's (T2, made per room) for 10 minutes, and the TV registers a new one every 9 minutes while its QR shows;
    - 78y3's per-address object will be named by a keyed hash of the address;
    - **a phone's keys, typing, searches, lineup reads and edits go to the TV sealed, and only the TV reads them. The TV tells the phone** the focused field's label and text (never a stored password's), the names, kinds and groups of what its search finds, and its sources', lists', groups' and channels' names, numbers and marks; **a phone can change the TV's favourites lists (make, rename, order, delete, add and remove channels), hidden groups and their order, and its channels' names, numbers and hiding (78f; never a lock; all on the page since 78f2b).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and nineteen CLAUDE.md gaps wait for his word:**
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
  - **Candidate 116 (leg 262):** `git show 9ad53a3:HANDOVER.md` (grep "Candidate 116").
  - **Candidate 117 (leg 263):** `git show 2607420:HANDOVER.md` (grep "Candidate 117": phone edits only through `ProfileEdit`; a phone never locks or unlocks).
  - **Candidate 118 (leg 264):** `git show 161fa00:HANDOVER.md` (grep "Candidate 118": no loop-making mutants; mutation groups in the foreground; the `patterns` check after a reaped run).
  - **Candidate 119 (leg 265):** CLAUDE.md's UI lines: look at every new screenshot before the PR (Delete's wrong colour passed every test and showed only in a screenshot), and pin a colour that carries meaning (danger, focus) with a computed-style check; a CSS modifier class goes after its base rule.
