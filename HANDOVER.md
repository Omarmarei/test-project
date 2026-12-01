# Lablo IPTV: relay leg 247 opening prompt (written by leg 246, 2026-12-01)

You are leg 247 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–245** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 790 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 246 (this one): 77b refined and split; 77b1 built, mutated and merged as `b28a162` (PR #282, 10/10 on the first run, about 22 minutes).** Step 77 stays open for 77b2, 77c, 77d, 77e.
  - **The refinement** (RELAY 77b's "Refined in leg 246"): split into **77b1** (the sealed session, crypto) and **77b2** (the frame bodies, protocol). The handshake is three frames, not one `hello`: with only the phone's key, a relay could replay a recorded session to the TV, and a number made from public keys alone could be ground by a server in the middle of the typed-code path (about 2^20 tries).
  - **Built** (ADR-017's new section "The session"; architecture.md §3.3 D and §3.5 "Built in step 77b1"; one line in runbook relay.md):
    - **`packages/crypto/src/relay-session.ts`**, exported from crypto's index:
      - `startRelaySession(tvPk, phone?, reveal?)` (the phone) gives `{frame, accept(frame)}`. `accept` works once and gives `{session, body}`; the session has `seal(body, salt?)`, `open(frame)`, `reveal` (Np) and `sas` (six digits). An accept that doesn't open returns null and leaves it waiting. A low-order or wrong-length TV key throws a `RangeError`.
      - `acceptRelaySession(tv, open, body, ephemeral?, salt?)` (the TV) gives `{session, frame}` or null. Its session has `seal`, `open` and `confirm(reveal)` (the six digits, or null).
      - `relayFrameType(frame)`: `'open' | 'accept' | 'sealed' | null`, from the first byte and the length.
      - Sizes: `RELAY_OPEN_BYTES` 65, `RELAY_SEALED_MIN_BYTES` 40, `RELAY_FRAME_LIMIT_BYTES` 65,536, `RELAY_BODY_MAX_BYTES` 65,496, `RELAY_ACCEPT_BODY_MAX_BYTES` 65,463, `RELAY_SAS_DIGITS` 6, `RELAY_SESSION_LABEL` `'lablo.relay.v1'`.
    - **The scheme:**
      - open = `01` ‖ P ‖ C, where C = sha256("lablo.relay.v1 commit" ‖ Np);
      - accept = `02` ‖ E ‖ the TV's first sealed frame (counter 1);
      - sealed = nonce(24) ‖ secretbox, where the nonce is `03` ‖ the counter (u32 LE, from 1 per direction and session) ‖ `000000` ‖ 16 random bytes.
      - es = X25519(P, T) and ee = X25519(P, E), all-zero refused; th = sha256(label ‖ T ‖ P ‖ C ‖ E); keys = HKDF-SHA256(es ‖ ee, salt th, info "phone>tv" or "tv>phone").
      - The number = HKDF-SHA256(Np, salt th, "sas", 4) read big-endian, mod 10^6, padded to six digits.
      - The replay guard: a frame needs a counter above the last one opened, and the counter moves only after the tag checks. Gaps are allowed.
    - **Vectors:** `relaySession` (2 sessions, frames both ways; one number starts with a zero; empty bodies) and `relayLowOrder` (4 keys), made by `make-vectors.ts` with Node's `diffieHellman`/HKDF/SHA-256 and tweetnacl directly. `check-vectors.ts` has 4 checks per session (`open`, `accept`, `phone`, `tv`) and 1 per low-order key.
    - `test/protocol-crypto.test.ts` pins crypto's sizes against protocol's `RELAY_FRAME_MIN_BYTES`/`RELAY_FRAME_MAX_BYTES`.
  - **Gates:**
    - lint and typecheck green; unit 12,932 outside apps/tv (+64: the session 52, vectors 10, cross 2) and apps/tv 7,166;
    - the Chromium 68 realm test (`test/crypto-vectors-bundle.test.ts`) 4/4; e2e crypto-vectors 1/1; CI's engines job ran the vectors on Chromium 68.
    - **Mutation** `artifacts/mutate77b1.py`: unit 64/67 and vectors 5/5, each kill on its named test, with a passing control per group. Three named equivalents: the TV's es and ee zero checks cover each other, and `confirm`'s length check is covered by the hash.
  - **Sizes:** no shipped TV bundle changed (main.js 489.3 Tizen, 477.2 webOS; licence.js 50.6; licence worker 119.4; pair worker 109.1). The vectors page grew by 5.5 KB in its main.js and in its workers, which is the session's cost beside tweetnacl and noble (77c's budget).
  - **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 77** (grep `77. \*\*The relay`): 77a's "Refined in leg 245", 77b's "Refined in leg 246", and **77b2**;
   - 78a–78g (what the bodies must carry);
   - the last progress rows (245, 246).
2. **ADR-017** ([docs/adr/ADR-017-realtime-relay.md](docs/adr/ADR-017-realtime-relay.md)): "The session" and "Frames are ciphertext only". Also PLAN-2 §6.3 and §6.4.
3. **For 77b2** (refine against):
   - `packages/protocol/src/relay.ts` (the relay's own entry `@lablo/protocol/relay`, which `apps/relay` imports), `wire.ts`, `samples.ts`, `check-samples.ts`, `index.ts`, `package.json` `exports`;
   - `packages/crypto/src/relay-session.ts` (the sizes and the `reveal`);
   - `packages/platform-api/src/index.ts` (`INTENTS`, `Intent`);
   - `packages/data/src/profile.ts` (`ProfileEdit`), `favourite-edits.ts` (`FavouriteChange`, `GroupChange`, caps), `channel-changes.ts` (`ChannelChange`, caps), `parental.ts`;
   - `packages/data/src/query-service.ts` (search and its result shape);
   - `apps/tv/src/settings/groups-state.ts`, `channel-edit.ts`;
   - `eslint.config.js` (protocol's `boundaries/entry-point` allow list) and `test/lint-boundaries.test.ts`;
   - `test/protocol-crypto.test.ts` (its "telemetry speaks the app's own vocabulary" block is the pattern for pinning a copied list against an app type).
4. **Memory:** iptv-crypto-gotchas (leg 246 block), iptv-zod-protocol-gotchas, iptv-relay-workerd-gotchas, iptv-tv-bundle-polyfills, mutation-script-windows, gh-pr-checks-watch-race, iptv-repo-public-lablo, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `d308b90` (RELAY tick 77b1, row 246), `b28a162` (PR #282's merge = origin/main), `0e8b8d5`;
   - `origin/relay/iptv-20261101-214120` = `0e8b8d5` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77b2, the frame bodies: refine first** (Standard done: write what the refinement changed into RELAY 77b2; split it if it won't fit one leg). These are starting points, not law:
   - **Their own module and entry:** `packages/protocol/src/relay-frames.ts` as `@lablo/protocol/relay-frames` (package `exports`, eslint's `boundaries/entry-point` allow list for protocol, a case in `test/lint-boundaries.test.ts`).
     - Not in `relay.ts`: `apps/relay` imports that file, protocol has no `sideEffects: false`, and top-level zod schemas would ride into the relay's worker bundle (64.75 KiB now: check `pnpm build:relay` stays put).
     - Decide whether the index re-exports it. The index import pulls every schema into a worker (memory iptv-zod-protocol-gotchas, leg 104).
   - **Encoding:** JSON as UTF-8 inside the sealed frame (the companion worker may use `JSON.stringify`; main.js may not). Each body has a kind field (e.g. `k`) and a zod/mini `discriminatedUnion` per direction:
     - phone → TV: hello (`v`, `lang`, `np` = bytes32: the reveal), key, text, search, lineup (a page request), edit, bye;
     - TV → phone: hello (`v`, `lang`, maybe the TV's label), results, lineup (a page), ack, bye;
     - maybe a TV → phone `text` for 78c's focused-field state.
   - **Size limits in protocol's own constants:** a body at most 65,496 bytes (65,463 in the accept). Pin them against crypto's `RELAY_BODY_MAX_BYTES`/`RELAY_ACCEPT_BODY_MAX_BYTES` in `test/protocol-crypto.test.ts`. Protocol can't import crypto.
   - **`key`'s enum** copies platform-api's `INTENTS`. Protocol imports nothing internal, so pin it in a root test, as telemetry's lists are, and add a runtime sample: a `tsc`-only `Same<A,B>` doesn't fail vitest.
   - **`edit`** carries the lineup kinds of `ProfileEdit` only (`favourite`, `group`, `channel`), matched to data's types and caps by a root test. The PIN-gated ones (lock) stay on the TV (78f).
   - **Paging and acks within the relay's per-socket buckets** (100 frames, then 20 a second; 1 MiB, then 256 KiB a second): request/answer, one page in flight; page sizes chosen so a 2,000-channel lineup pages in well under the buckets. `ack` answers a frame by its counter (`re`) with ok or a reason.
   - **Samples** in `samples.ts`, plus `SAMPLE_SCHEMAS` in `check-samples.ts` (the vectors page runs them on Chromium 68). Include an invalid case per field a mutant could loosen.
   - **The codec over a real session** in `test/protocol-crypto.test.ts`: object → JSON → `utf8` → `seal` → `open` → decode → parse, for each kind, and the largest page that fits.
   - Tests first; mutation of the schemas and limits, with the hand list written first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `b28a162..HEAD` for secrets; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` is 10**.
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then make it private at once.
   - **Red:** wait for the run to end and read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `d308b90`, `b28a162` (= origin/main), `0e8b8d5` (= origin/relay), `fa64c50`, `9be0143`, `ceb2fd2`.
  - The commits after `b28a162` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`. `lablo_test` is remade per `test:web`, `lablo_e2e` per `e2e:web`. No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 246 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1), `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (sizes unchanged, `dist/tv-vectors` with the new vectors);
  - `artifacts/`: `mutate77b1.py`, `mutate77b1-out/`, `mutate77b1-unit.log`, `mutate77b1-vectors.log`, `typecheck77b1.log`, `lint77b1.log`, `unit77b1-{rest,tv}.log`, `buildtv77b1.log`, `e2e77b1-vectors.log`, plus earlier legs' files.
- **Scratch (job dir, may be gone):** `patch-vectors.py`, `row246.txt`.
- **Docker:** `lablo-web-postgres-1` is up. No workerd process is left running.

## Verified vs not
- **Verified:**
  - 77b1, by CI 10/10 (PR #282; the engines job ran the session's vectors on Chromium 68), mutation 64/67 + 5/5 (three named equivalents), the Chromium 68 realm test and the local gates;
  - 77a, 76a3, 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI each (PRs #281–#267) and mutation.
- **Not verified:**
  - **The session on a real TV or phone browser:** the TVs (option C), the phone (77d);
  - **its speed on a 2020 Samsung** (four X25519 per handshake in tweetnacl's JavaScript: likely tens of ms, unmeasured);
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
**This leg (77b1; memory iptv-crypto-gotchas, leg 246 block):**
- **`patternBytes(len, seed)` repeats every 256 seeds.** A test that searches seeds for a property can land on the very input it compares against. Search over hashed candidates (`sha256(utf8('near ' + n))`).
- **A constant-time compare's one-byte mutants** (`diff = a ^ b`, a loop of 1) survive random wrong inputs. Kill them with an input whose hash matches the target in exactly that byte (about 256 tries).
- **X25519 low-order checks:**
  - On the TV side, the es and ee checks cover each other: equivalent mutants.
  - The phone's ee check only shows when the test crafts an accept sealed under HKDF(es ‖ zeros). The test knows the TV's secret, so it can.
- **Length rules can hide a type check:** frames that test a type check must be sized to pass `relayFrameType`'s length (73+ for accept, exactly 65 for open).
- **Typed-array methods in crypto:** avoid `Uint8Array.of` and typed-array `slice` (core-js adds modules to TV bundles). Copy with `new Uint8Array(view)`.
- **The session is not in any shipped bundle yet.** 77c's companion worker will pay about 5.5 KB plus tweetnacl and noble.
- **Patch scripts written by the Write tool:** a backslash-u in a Python literal becomes the raw character (Arabic test bodies landed raw in make-vectors.ts, which is fine: the JSON is ASCII-escaped).
- **Expected failing lists in `vectors.test.ts`:** derive each from which check reads the changed field. A changed `tvBody` fails only `accept` and `phone`, since the TV's later frames don't carry it.

**Leg 245 (77a; memory iptv-relay-workerd-gotchas), still true:**
- **workerd runs here** (SAC allowed 1.20261116.1). Probe a newer one in a scratch folder before bumping wrangler.
- **Local workerd's close timing:** a socket the room closes outside that socket's own event gets its close frame at once (CLOSING) but finishes only when the room next hibernates (~10 s). **`webSocketClose` must call `ws.close(1000)`.**
- **`test:relay` shares the 10 opens a minute** of 127.0.0.1: count a new test's opens.
- **Workers' types** require `TextDecoder`'s `ignoreBOM` and make `encode().buffer` `ArrayBufferLike`. The relay's tsconfig type-checks every package source it imports (crypto's index included: the new session passed).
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
- **Mutation:**
  - a guard that another guard covers survives: give the test an input that passes every other guard;
  - a comment-only control per group; keep each mutant's output and check each kill failed the intended test.
- **Patch scripts:** write them with the Write tool into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`; within a branch, the branch's own issues.
- **CI `media` flake:** Playwright's font install on Ubuntu mirror timeouts: wait for the run to end, then `rerun --failed`.
- **A `cd` in a Bash call moves the session's directory:** use absolute paths.
- **`sed -i` on a line holding a regex literal** can match nothing silently: use Edit, check `git diff --stat`.
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls core-js modules: use a regex on `location.search`.
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **Background CI pollers and full `pnpm test` get reaped:**
  - use bounded foreground loops;
  - run the units in two parts: `vitest run apps/tv --maxWorkers=3` (about 35 s), then `vitest run tools test packages apps/web apps/mock-provider apps/relay --maxWorkers=3`;
  - a short mutation group in the background was fine this leg.
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **Pinned lists:**
  - a new licence.js screen joins `licence-file.test.ts`'s `screens`;
  - a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`;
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
  - vendors' SDKs and their test keys never go in the repo;
  - **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:**
  - nothing before step 34;
  - each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write;
  - a local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 246's calls** (RELAY 77b's "Refined in leg 246"; ADR-017's "The session"; reversible until 78a ships):
  - three handshake frames, with a commitment so the number can't be ground;
  - the TV's own key per session (fresh keys every session, and a recorded session stays closed);
  - six digits;
  - the 24-byte nonce with 16 random bytes, which keeps the relay's 40-byte floor;
  - counters per direction and session, gaps allowed;
  - `accept()` once; on each re-join the phone sends a new open (77c/77d).
- **Leg 245's calls** (RELAY 77a's "Refined in leg 245"; ADR-017; reversible until step 34):
  - rooms opened by the relay (not client-named), so a helper's far-away phone needs a way to learn the TV's room: decided in 79a;
  - seats bound to their first key for the room's life (a new phone needs a new room/QR);
  - refusals as close codes; the relay's text notices;
  - CORS `*`; limits of 10 opens and 60 connections a minute per address, buckets of 100 frames / 1 MiB per socket;
  - 12 h and 10 min;
  - crypto names `ignoreBOM: false`.
- **Leg 244's call:** `e2e:web` runs a second `next start` with made-up Samsung env for the key route's spec.
- **Leg 243's calls** (RELAY 76a2's "Refined in leg 243"; reversible until step 34):
  - the Samsung store loads with licence.js and is made there;
  - `Store.restore(customId)`, run at the Buy screen's opening only with a Lablo code kept;
  - a `SUCCESS` without a readable invoice id takes the purchase list's unapplied invoice;
  - 15 minutes, then failed;
  - one config.xml with a slot; `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer.
- **Leg 242's calls:**
  - the server makes both Samsung lists' CheckValues;
  - no `getServiceCountryAvailability`;
  - the custom ID is the household id;
  - `productinfo` in every build;
  - the purchase list's limit is 60 per 10 minutes.
- **Earlier calls stand:** 75a2 (leg 240), 75a/ADR-016 (Omar's "2", Paymentwall's Smart TV SDK), 74b, 74a3, 74a2/74a1.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?).
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 77 (77b2–77e);
  - 77b's own line stays unticked until 77b2.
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
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **77b1, the relay's sealed session (desktop, no UI):**
   - read ADR-017's "The session" (why three frames, and why the number can't be ground);
   - run `pnpm exec vitest run packages/crypto/src/relay-session.test.ts` (about 1 s, 52 tests).
   - Decide when convenient: are six digits right for the number both screens show on the typed-code path?
3. **77a, the relay (desktop, no TV):**
   - read ADR-017 and `docs/runbooks/relay.md`;
   - run `pnpm test:relay` (about 25 s);
   - or by hand: `pnpm relay:dev`, then `curl -s -X POST http://127.0.0.1:8790/v1/rooms`.
   - Decide when convenient: are 12 h per room and one phone per room right for the remote?
4. **76a3, watch the Samsung store on the desktop:**
   - stand-in: `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`;
   - real API: `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1`.
5. **76a2, press these keys** (desktop: `pnpm web:dev` with the local database, then `pnpm dev`):
   - Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`;
   - "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted.
6. **76a1 (server only):** ADR-016 §G "Built in step 76a1"; runbook web.md "Samsung's lists' CheckValues".
7. **75a2b and 75a2a:**
   - `e2e/licence-paymentwall-api.spec.ts` and `e2e/licence-paymentwall.spec.ts`, `--headed --workers=1`;
   - native read: the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
8. **75a1:** are the floors right (US$5 pass, US$15 lifetime)?
9. **74b–72c:**
   - `--headed --workers=1` runs of the licence specs (reviewer, reinstall, buy, two-tvs, add-tv, link, seats, household, time, lock);
   - native reads of the strings listed in earlier handovers.
10. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
11. **Earlier legs' lists:**
    - 72b's keys; 72a–71c1's docs; 69h's keys;
    - native reads of earlier Arabic strings;
    - the LG notes (`docs/spikes/results.md`, leg 219).
12. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time (77b1).
13. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7);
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
  - No new candidate from leg 246.
