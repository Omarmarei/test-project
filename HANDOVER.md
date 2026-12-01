# Lablo IPTV: relay leg 248 opening prompt (written by leg 247, 2026-12-01)

You are leg 248 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (now 11); phases 11–19 hold steps 60–86.

## Status
- **Legs 1–246** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a, 77b1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 800 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 247 (this one): 77b2 refined, built, mutated and merged as `498cd3f` (PR #283, 10/10 on the first run, about 21 minutes). 77b is closed.** Step 77 stays open for 77c, 77d, 77e.
  - **Built** (RELAY 77b2's "Refined in leg 247"; ADR-017's new section "The bodies"; architecture.md §3.5 "Built in step 77b2"; one line in runbook relay.md):
    - **`packages/protocol/src/relay-frames.ts`**, entry **`@lablo/protocol/relay-frames`**, deliberately **not** in protocol's index (the pair and config workers import the index; protocol isn't `sideEffects: false`, so its schemas would ride into them). A test pins that the index lacks it.
    - Bodies are JSON objects in UTF-8 inside the sealed frames.
      - phone → TV (`relayPhoneBodySchema`, on `k`): `hello {n, v, lang, np}`, `key {n, key}` (an Intent), `text {n, text, done}` (the field's whole text, ≤ 2,048), `search {n, query, kinds?, from}`, `play {n, key}` (a ContentKey), `lineup {n, of, from}` (`of`: sources, lists, `groups {src}`, `group {src, name}`, `list {id}`), `edit {n, edit}`, `bye`;
      - TV → phone (`relayTvBodySchema`): `hello {v, lang}` (the accept's body), `ack {re, why?}` (`why`: refused, locked, missing, busy, bad), `results {re, total, from, rows}`, `lineup {re, total, from, rows}`, `field {input, value, max}` (unasked), `bye`;
      - rows on `t`: `source`, `group {src, name, count, hidden?, locked?}`, `list {id, name|null, count}`, `item {key, kind, name, num?, hidden?, locked?, fav?, edited?}` (flags `true` or absent).
    - **Every phone body but `bye` carries `n` and gets exactly one answer with `re: n`.** A body that doesn't read: `relayRequestNumber(text)` finds its `n` for an `ack` with `why: 'bad'`.
    - **Edits** = data's `favourite`/`group`/`channel` changes with content keys where data takes items (the TV makes the `FavouriteItem`), a group `move {group, to}` instead of data's `order`; no lock/unlock.
    - **Helpers:** `readPhoneBody`, `readTvBody`, `relayUtf8Bytes` (as `TextEncoder` counts), `relayPageRows(rowBytes, headBytes)` (≤ 200 rows, one body). 2,000 typical channels = 10 pages of about 19 KB.
    - **The relay's socket buckets moved to `@lablo/protocol/relay`** (`RELAY_SOCKET_FRAMES` 100 then 20/s, `RELAY_SOCKET_BYTES` 1 MiB then 256 KiB/s, also in the index); `apps/relay/src/limits.ts` takes them from there.
  - **Gates:** lint and typecheck green; unit 12,967 outside apps/tv (+35) and apps/tv 7,166; `pnpm test:relay` 8/8; the Chromium 68 realm test 4/4; e2e crypto-vectors 1/1.
  - **Tests:** `relay-frames.test.ts` 22; 80 samples; `test/relay-bodies.test.ts` 8 (copies held to platform-api, core and data; every wire edit applied by data's own apply functions); `test/protocol-crypto.test.ts` +4 (every valid body through a real session both ways; the hello's reveal confirmed; the largest cut page sealed with no name visible).
  - **Mutation** `artifacts/mutate77b2.py`: 101/102 on the first run, each kill on its named test or sample, a passing control; the one left is the named equivalent (`i + 1 < text.length` in the pair check: past the end `charCodeAt` is NaN). Writing the list added five samples first.
  - **Sizes:** no shipped TV bundle changed (main.js 489.3 Tizen, 477.2 webOS; licence.js 50.6; licence worker 119.4; pair worker 109.1; config worker 104.1). The vectors page +12.1 KB (schemas and samples: 77c's companion worker will pay part of this). The relay's bundle 65.14 KiB unminified (+0.39: the bucket objects and comments).
  - **Omar's decisions 10 and 11** (typed in leg 246's tab ~22:30 and ~22:45, relayed to this leg by that session; claims checked in the code) are written into RELAY's "Phase 2: Omar's decisions" and as **new steps 78w1–78w5 and 78x1–78x2, after 78 and before 79**:
    - **10. Sell the licence on our own website too:** a paid code typed in "I have a voucher", and a QR on the Buy screen only where a store allows it; the signed config switches each path per store and country; research the payment company first (78w1, `[needs Omar]` for his pick); after the phone remote.
    - **11. The trial's loopholes:** no free trial on "Not now" (`{source: 'seed'}`; 78x1, with a `[needs Omar]` question about TVs whose platform gives no ID); lock after 6 weeks for a TV that never reaches our server (78x2; this answers "the never-online TV" with option 2).
  - **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (now 11);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 77** (grep `77. \*\*The relay`): 77a's "Refined in leg 245", 77b's "Refined in leg 246", 77b2's "Refined in leg 247", and **77c with its "From 77b2" note**;
   - 77d, 77e and 78a–78j (what the TV's client must carry for them); 78w and 78x (new);
   - the last progress rows (246, 247).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "Rooms", "Seats", "The session", "The bodies", the close codes, "Consequences" (local workerd's close timing: the TV's client must not wait on a replaced socket's close event). Also PLAN-2 §6.3.
3. **For 77c, the TV's companion worker** (refine against; split it if it won't fit one leg):
   - how workers are built and started: `apps/tv/src/data/workers.ts`, `apps/tv/src/data/engine.ts` (`pairing()` at about line 681 is the closest pattern: a worker per opening of a screen), `packages/data/src/pair.worker.ts`, `pair-service.ts`, `tools/build/src/budgets.ts` (150 KB per worker), `tools/build/src/bundle.ts`;
   - the TV's defines (a relay host is a new `TvDefines` field: it must reach `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/fixtures/app-defines.ts`; memory iptv-tv-bundle-polyfills);
   - `packages/crypto/src/relay-session.ts` (the TV side: `acceptRelaySession`, `confirm`), `@lablo/protocol/relay` (notices, close codes, buckets), `@lablo/protocol/relay-frames`;
   - `apps/relay` (`room.ts`, `http.ts`) and `test/relay` / `vitest.relay.config.ts` (a real `wrangler dev` to test against; it shares 10 opens a minute per address);
   - `apps/tv/src/pairing/pair-qr.ts` (the QR path will carry T and the room: 78a).
4. **Memory:** iptv-relay-workerd-gotchas, iptv-zod-protocol-gotchas (leg 247 block), iptv-crypto-gotchas, iptv-tv-bundle-polyfills, iptv-e2e-tv-clock (workers and `page.clock`), mutation-script-windows, gh-pr-checks-watch-race, iptv-repo-public-lablo, iptv-rights-names-rule (leg 247 line), use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `3b48051` (RELAY tick 77b2, row 247, decisions 10 and 11), `498cd3f` (PR #283's merge = origin/main), `b8c3e26`;
   - `origin/relay/iptv-20261101-214120` = `b8c3e26` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77c, the TV's client: refine first** (Standard done: write what the refinement changed into RELAY 77c; split it if it won't fit one leg). Starting points, not law:
   - A **companion worker** with its own 150 KB budget: opens a room (`POST /v1/rooms`), takes the `tv` seat with a seat key, keeps a room key pair T for the QR, accepts the phone's open (`acceptRelaySession`, its hello `{k:'hello', v:1, lang}` in the accept), confirms the reveal, answers each request once, re-accepts on a re-join (a second `peer: true` notice), reconnects with the same seat key, and ends with the room (`exp`, close 4000).
   - **Pace sends** under `RELAY_SOCKET_FRAMES`/`RELAY_SOCKET_BYTES` (a local mirror of the buckets that waits rather than getting closed with 4008).
   - **Never wait on a replaced socket's close event** (local workerd delivers it only at hibernation).
   - Main ↔ worker messages carry plain objects (structured clone): main.js never runs `JSON.stringify` (core-js), and main.js is at 98%: nothing of the client in main beyond a thin port.
   - Where the relay host comes from: a define (dev: `pnpm relay:dev` at 127.0.0.1:8790; production: step 34's domain).
   - Tests: the worker's logic over fake sockets and clock in `pnpm test`, plus a run against a real `wrangler dev` (count its opens); mutation with the hand list written first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `498cd3f..HEAD` for secrets; run `vitest run test/rights-names.test.ts` after `git add` (it scans tracked files only); make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the run to end and read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `3b48051`, `498cd3f` (= origin/main), `b8c3e26` (= origin/relay), `ba28415`, `a8b570d`, `d308b90`.
  - The commits after `498cd3f` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. `lablo_test` is remade per `test:web`, `lablo_e2e` per `e2e:web`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 247 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (sizes unchanged; `dist/tv-vectors` with the new samples); `apps/relay/dist` (the dry-run bundle);
  - `artifacts/`: `mutate77b2.py`, `mutate77b2-out/`, `mutate77b2.log`, `typecheck77b2.log`, `lint77b2.log`, `unit77b2-{rest,tv}.log`, `buildtv77b2.log`, `e2e77b2-vectors.log`, `testrelay77b2.log`, plus earlier legs' files.
- **Scratch (job dir, may be gone):** `refine77b2.md`, `tick77b2.py`, `decisions.py`, patch scripts.
- **Docker:** `lablo-web-postgres-1` is up. No workerd process is left running.

## Verified vs not
- **Verified:**
  - 77b2, by CI 10/10 (PR #283; the engines job ran the 80 new samples on Chromium 68), mutation 101/102 (one named equivalent), the realm test and the local gates;
  - 77b1, 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #282–#267) and mutation.
- **Not verified:**
  - **The bodies and the session in a real TV or phone browser:** the TVs (option C), the phone (77d);
  - **the session's speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript: likely tens of ms, unmeasured);
  - **the relay on Cloudflare itself** (no account until step 34): the close timing there, the rate-limit binding per location, hibernation's real costs;
  - whether a browser's close event comes sooner than Node's for a socket the room closed outside that socket's event (77c, 77e);
  - **The Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested:
    - whether Samsung accepts a server-made CheckValue (ticket Q7);
    - `getSystemConfig`'s country format; page numbers as numbers;
    - the real `payDetail` shape; whether `buyItem` needs `sso.partner`.
  - **A Samsung purchase against the real server**; **Paymentwall's real SDK anywhere** (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists:**
    - on the real TVs: licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group;
    - prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (77b2; memory iptv-zod-protocol-gotchas leg 247 block, iptv-rights-names-rule leg 247 line):**
- **`test/rights-names.test.ts` scans tracked files only.** New tests with real broadcaster names passed the full unit run while untracked and failed after the commit. Run it after `git add`; use ORB / الواحة / Falcon Sports for test data.
- **A new schema module stays out of protocol's index** when TV workers import the index: its own `exports` entry, the lint's entry-point allow list, a lint test case, and a test that the index lacks its names.
- **zod objects strip unknown keys, so the two directions overlap on shared kinds:** a phone hello reads as a TV hello; `bye` reads both ways. Cross-direction refusal tests skip those.
- **A root test can't type-check ui's `.tsx`** (no `jsx` in the root tsconfig): 78c pins `RELAY_FIELD_INPUTS` against ui's `TextFieldKind` from a test inside ui or apps/tv.
- **Pin a copy to its owner by behaviour:** content keys against core's `parseContentKey` on generated strings (bias toward the right number of parts), each wire edit turned into data's change and applied by data (tsc then checks field names).
- **Spreading extra fields onto a union-typed value** fails typecheck in the package's own tsconfig; type helper rows as `Extract<RelayRow, { t: 'item' }>`.
- **A protocol-only mutation group** runs about 3 s a mutant: 103 in about 6 minutes, fine in the background.
- **A `cd` inside a Bash call moves the session's directory:** use absolute paths and `pnpm --dir`.

**Leg 246 (77b1; memory iptv-crypto-gotchas), still true:**
- `patternBytes(len, seed)` repeats every 256 seeds: search over hashed candidates.
- A constant-time compare's one-byte mutants need an input whose hash matches the target in exactly that byte.
- X25519 low-order checks: on the TV side the es and ee checks cover each other (equivalent mutants).
- Length rules can hide a type check: size test frames to pass `relayFrameType`'s length (73+ for accept, exactly 65 for open).
- Typed-array methods in crypto: avoid `Uint8Array.of` and typed-array `slice`; copy with `new Uint8Array(view)`.
- The session is not in any shipped bundle yet: 77c's companion worker pays about 5.5 KB plus tweetnacl and noble, plus the bodies' schemas.

**Leg 245 (77a; memory iptv-relay-workerd-gotchas), still true:**
- **workerd runs here** (SAC allowed 1.20261116.1). Probe a newer one in a scratch folder before bumping wrangler.
- **Local workerd's close timing:** a socket the room closes outside that socket's own event gets its close frame at once (CLOSING) but finishes only when the room next hibernates (~10 s). **`webSocketClose` must call `ws.close(1000)`.**
- **`test:relay` shares the 10 opens a minute** of 127.0.0.1: count a new test's opens.
- **Workers' types** require `TextDecoder`'s `ignoreBOM` and make `encode().buffer` `ArrayBufferLike`.
- **Mutation:** a fake alarm must clear when it fires; "after hibernation" = a new `RoomCore` over the same fake state.
- **A patch script that stops midway has written its earlier patches:** finish with a second script or Edit.

**Leg 244 (76a3), still true:**
- **`e2e:web` has three web servers:** `next start` 3101 (no Samsung env), the TV's Vite 5393, and `next start` 3102 with `E2E_SAMSUNG_ENV`. **Never post a Samsung purchase to 3102**: abort `**/v1/licence/purchase` in the page.
- **On `e2e:web`, a household made by the real server leaves the TV `exempt`:** redeem a pass voucher first so Buy stays.
- **The Buy screen's `data-count` is `0` while `loading`:** wait for `data-phase="ready"`.
- **A vendor fake by `page.addInitScript(fn, args)`**; change its state with `page.evaluate` on a `window.__…` object.
- **Front block 10.246 is used: the next `-api` spec takes `10.245.x.y`.**

**Legs 243 and earlier, still true:**
- **Build constants in unit tests:** vitest defines no `__PLATFORM__` or `__SAMSUNG_CHECKOUT__`; stub them (`vi.stubGlobal`, then `vi.unstubAllGlobals()`).
- **Code another build must drop:** the `__PLATFORM__`/flag condition with the build's literals at the call site; a package module only a lazy file uses gets its own entry (package `exports` + the lint's entry-point list) and an `APP_LAZY` rule.
- **Mutation:** a guard that another guard covers survives: give the test an input that passes every other guard; a comment-only control per group; keep each mutant's output and check each kill failed the intended test.
- **Patch scripts:** write them with the Write tool into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`; within a branch, the branch's own issues.
- **CI `media` flake:** Playwright's font install on Ubuntu mirror timeouts: wait for the run to end, then `rerun --failed`.
- **`sed -i` on a line holding a regex literal** can match nothing silently: use Edit, check `git diff --stat`.
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls core-js modules: use a regex on `location.search`.
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **Background CI pollers and full `pnpm test` get reaped:**
  - use bounded foreground loops;
  - run the units in two parts: `vitest run apps/tv --maxWorkers=3` (about 35 s), then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`;
  - a short mutation group in the background was fine (legs 246, 247).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **Pinned lists:**
  - a new licence.js screen joins `licence-file.test.ts`'s `screens`;
  - a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/fixtures/app-defines.ts`;
  - run `pnpm typecheck` after the LAST source change.
- **`e2e:web` specs** are listed in both Playwright configs.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Main-safe code at Chromium 68:**
  - none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`;
  - no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~25 s before the next git call.
- **10 checks** since leg 245.
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's Playwright font install.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:**
  - no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets;
  - no team, league or broadcaster names (rights-names test);
  - vendors' SDKs and their test keys never go in the repo;
  - **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:**
  - nothing before step 34;
  - each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write;
  - a local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 247's calls** (RELAY 77b2's "Refined in leg 247"; ADR-017's "The bodies"; reversible until 78a ships):
  - JSON in UTF-8; the bodies' own entry outside the index;
  - one answer per request (`n`/`re`), `ack` reasons, `bad` via `relayRequestNumber`;
  - keys instead of items in edits; a group `move` for data's `order`; no lock/unlock over the wire;
  - pages of ≤ 200 rows within one body; one page request in flight; the buckets in protocol;
  - `lang` in both hellos (78h decides its use).
- **Leg 246's calls** (ADR-017's "The session"): three handshake frames with a commitment; the TV's own key per session; six digits; the 24-byte nonce; counters per direction, gaps allowed; `accept()` once; a re-join sends a new open.
- **Leg 245's calls** (ADR-017; reversible until step 34): rooms opened by the relay (a helper's far-away phone learns the room: 79a); seats bound to their first key; refusals as close codes; CORS `*`; 10 opens and 60 connections a minute per address; buckets of 100 frames / 1 MiB per socket; 12 h and 10 min; crypto names `ignoreBOM: false`.
- **Leg 244's call:** `e2e:web` runs a second `next start` with made-up Samsung env for the key route's spec.
- **Leg 243's calls** (reversible until step 34): the Samsung store loads with licence.js; `Store.restore(customId)` at the Buy screen's opening only with a Lablo code kept; a `SUCCESS` without a readable invoice id takes the purchase list's unapplied invoice; 15 minutes, then failed; one config.xml with a slot; `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer.
- **Leg 242's calls:** the server makes both Samsung lists' CheckValues; no `getServiceCountryAvailability`; the custom ID is the household id; `productinfo` in every build; the purchase list's limit is 60 per 10 minutes.
- **Earlier calls stand:** 75a2 (leg 240), 75a/ADR-016 (Omar's "2", Paymentwall's Smart TV SDK), 74b, 74a3, 74a2/74a1.
- **Omar's decisions 10 and 11 (2026-12-01)** are steps now (78w, 78x). **Answered:** "the never-online TV" → lock after 6 weeks (78x2).
- **For Omar (not blocking):**
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **Gates waiting on Omar, later:** 78w1's provider pick; 78x1's question about TVs whose platform gives no ID.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which now gates 78w4's QR.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77c–77e).
- **main.js at 98% (489.3 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. **Step 77c's companion worker has its own budget (150 KB per worker).**
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7 (may our server compute the `CheckValue`?).
   - Both Q3s now decide whether the website QR (78w4) may show on that store.
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **77b2, the relay's bodies (desktop, no UI):**
   - read ADR-017's "The bodies";
   - run `pnpm exec vitest run packages/protocol/src/relay-frames.test.ts test/relay-bodies.test.ts` (about 2 s).
3. **77b1, the relay's sealed session:** ADR-017's "The session"; `pnpm exec vitest run packages/crypto/src/relay-session.test.ts`. Decide when convenient: are six digits right for the number both screens show on the typed-code path?
4. **77a, the relay (desktop, no TV):**
   - read ADR-017 and `docs/runbooks/relay.md`;
   - run `pnpm test:relay` (about 25 s), or `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`.
   - Decide when convenient: are 12 h per room and one phone per room right for the remote?
5. **76a3, watch the Samsung store on the desktop:**
   - stand-in: `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`;
   - real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
6. **76a2, press these keys** (desktop: `pnpm web:dev` with the local database, then `pnpm dev`):
   - Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`;
   - "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
7. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
8. **75a2b and 75a2a:**
   - `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`;
   - native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
9. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
10. **74b–72c:**
    - `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock);
    - native reads of the strings listed in earlier handovers.
11. **Decisions:** Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
12. **Earlier legs' lists:**
    - 72b's keys; 72a–71c1's docs; 69h's keys;
    - native reads of earlier Arabic strings;
    - the LG notes (`docs/spikes/results.md`, leg 219).
13. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1).
14. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77):** a custom domain or route and the rate-limit namespace ids (7701 and 7702 must be unique in the account); then `wrangler deploy` from `apps/relay`, with his word;
    - Paymentwall's setup:
      - the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3;
      - the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region;
      - the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox;
      - the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`;
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key;**
    - he puts the values in Vercel and a gitignored `.env` himself.
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - **the consent screen's new line (decision 11): refusing the TV's ID means no free trial, in en and ar;**
  - **the website sale (decision 10): the web checkout's terms and the paid codes;**
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock);
    - the chosen city;
    - the licence's per-TV id and its consent wording;
    - on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare): it sees addresses for rate limits and sealed frames only.**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidate 100 (leg 245):** CLAUDE.md's tables gain `apps/relay`:
    - Package boundaries: may import `protocol`, `crypto`; never anything else, outbound requests, or `console`;
    - Commands: `pnpm relay:dev`, `pnpm build:relay`, `pnpm test:relay` (wrangler dev; CI job `relay`);
    - Definition of done: `pnpm test:relay` green after relay changes.
  - **Candidate 101 (leg 247):** Definition of done: run `vitest run test/rights-names.test.ts` after `git add` of new files (it scans tracked files only).
