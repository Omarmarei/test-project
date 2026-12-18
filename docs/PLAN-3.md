# Lablo for Android (phase 3): TVs, phones and tablets, Android 9 and later

**Status:** approved by the owner on 2026-12-16 (a planning session on the main checkout, after relay leg 670). Reviewed twice against the code at `1bf43a32` by the `plan-reviewer` agent; its 21 findings are in. The text after the second review was not reviewed again.
**Relation to [PLAN.md](PLAN.md) and [PLAN-2.md](PLAN-2.md):** this plan adds Android to them. Nothing changes on Samsung and LG except what steps 100 and 102 say. Steps: [RELAY.md](../RELAY.md) Phase 29.
**Evidence and the private part** (store rules with their sources, devices, competitors, risks, the owner's items): the private repo Lablo-docs, `research/09-android.md` and `omar-checklist.md` §2.

## 1. The owner's decisions (2026-12-16; decision 22 in RELAY.md)
1. One Android release for **TVs and boxes, phones and tablets together**, with touch screens for phones and tablets.
2. **Payment inside the app through Google.** A Lablo code from another device also unlocks it.
3. **Google Play, plus the same app as a download on lablo.net.** That copy sells through our website.
4. **A phone or tablet counts as a device like a TV:** One = 1 device, Home = up to 5 of any kind.
5. **Bought with Google, new phone, Lablo code lost: the licence moves** to a new code on the new phone, at most 3 times a year. Devices on the old code lose it.
6. The owner has an Android TV or box and an Android phone or tablet for testing.
7. **Very cheap boxes are not for us** (the owner, the same evening): devices with under 2 GB of memory are not targeted, tested or tuned for. Play's device catalog leaves them out (105d), and the download page names the minimum (105a). Fire TV sticks with 1 GB go with them.

**Outcome:** one app, `minSdk 28`, that installs from Play or lablo.net on both kinds of device, plays what the TVs play, and shares licences, sync, backup and helpers with Samsung and LG.

## 2. Approach

**One small native Android app around the code we have.** Kotlin holds the window, the remote's keys, the network, the video player (Google's Media3) and Google payment. The screens, data engine, licence, sync and languages stay the TypeScript we have, in Android's WebView. The video plays in a native layer *under* a transparent web page: the arrangement Samsung's AVPlay already uses here.

- **Why not a fully native app:** parsers, 200k-channel storage, crypto, licence, sync and four languages would be written and tested twice.
- **Why not the web app alone:** Android's WebView can't play raw MPEG-TS, and refuses `http://` providers and cross-origin downloads.

```
┌ platforms/android (Kotlin) ────────────────────────────┐
│ WebView (transparent): tv/ bundle or touch/ bundle     │ ← shell picks by device type
│ ──── bridge: commands down, events up ────             │
│ SurfaceView: Media3 player │ OkHttp: provider traffic  │
│ Play payment │ keys, Back, lifecycle, text-to-speech   │
└────────────────────────────────────────────────────────┘
```

| Piece | Where | Built on |
|---|---|---|
| TV screens | `dist/tv/android` from `apps/tv/src/main.tsx` | as they are, plus the new adapter |
| Touch screens | new entry `apps/tv/src/touch/`, `dist/touch/android` | the same state modules, new views |
| Adapter | new `packages/platform-android` | `Platform` in `packages/platform-api/src/index.ts`; model: `packages/platform-tizen` |
| Player | `ExoEngine` there, `PlayerHost` in Kotlin | `PlayerEngine` in `packages/player/src/engine.ts`; model: `avplay-engine.ts`. `PlayerController` unchanged |
| Server | `google` store in `apps/web/src/server/stores/` | `purchaseLicence` in `licence.ts`, `samsung-recheck.ts` |

### Facts the design rests on
- **Web engine:** Android 9 ships WebView 66, two versions older than our build target (68), and updates stop at 138. So the Android bundles target Chromium **66**; below 66, or with no WebView, a native page says what to update.
- **Network:** an https page can't load `http://` providers, and CORS applies. Provider requests (all GET) and pictures go through native code under the app's own address. Our own API and relay already answer any origin, so those calls go direct. The provider's streams and lists still never touch our servers (ADR-005).
- **Play's rules:** phones must target API 36; TVs 34 or more. One bundle targeting **36** serves both. Not 37 yet: it needs a permission for home-network playlists. At 36, tablets can't be held in landscape, and Android 16 no longer sends Back as a key. Native libraries need 64-bit and 16 KB pages.
- **Payment:** an app that sells through Google may not point to our website.
- **Sound:** many phones and boxes have no AC3, E-AC3 or MP2 decoder, so we build Media3's FFmpeg audio module ourselves.
- **New Fire TV sticks (Vega) can't run Android apps.** Older ones with 2 GB (Fire OS 7 and 8) can, from the website copy.
- **The touch layer:** every screen's state module builds its focus zones itself, but `Screen.click(zone, index)` and `nav.handle(intent)` are public, so a touch view can drive the same state. What is tied: player commands, lists that scroll only by focus, row counts fixed for 1920x1080, and `main.tsx`'s top-level wiring.

### Calls made in planning
| Call | Can it change later? |
|---|---|
| Package name `net.lablo.player` (confirmed by the owner, 2026-12-16) | **No**, fixed at the first upload |
| Both copies share the package name **and our own signing key**, given to Play at the first upload. Then one device has one trial across both copies (the licence's salt is platform plus app id), and they update over each other | **No**, fixed at the first upload |
| Device ID = Android's app-specific ID, asked with the same consent as on the TVs | Yes |
| AC3, E-AC3 and MP2 sound; no DTS | Yes |
| Phones keep the TV app's colours and themes; the layout is new, and the owner picks the look | Yes |
| **Later, not now:** Chromecast, radio with the screen off, alerts while closed, the phone app as a remote (the web page does it), Amazon's store, a Vega app. Never: downloads | – |

## 3. Steps

One lettered part is about one leg. Every PR follows CLAUDE.md's Definition of Done (touched e2e, mutants, docs, merge on green, live check).

### 100. Ground. First, because it protects the Samsung and LG launch
- **100a. The TVs accept platform names they don't know, before any store package ships.** Today one config rule saying `platform: "android"` makes a TV refuse the **whole** signed config (`ruleMatch`, `packages/protocol/src/config.ts`), kill rules and blocklist included. No store build is out yet, so the fix is free now.
  - **Two schemas.** The TV's (`packages/data/src/config-check.ts`) takes any `[a-z]{1,16}` there; `matchesRule` already treats another name as no match. The strict list stays for everyone who writes or serves the config: `sign-config`, the panel, and the server's two parses (`live-config.ts:76`, `licence-setup.ts:111`), so a typo is still refused. `samples.ts` gets a pair for each schema (`check-samples.ts:65` maps `configDoc`).
  - `android` joins `PLATFORMS`, `LICENCE_PLATFORMS`, `RELAY_TV_PLATFORMS`, config `minVersion`, telemetry's engines (`exo`), `PlatformId`, `ConfigPlatform`, `PlayerEngine.kind`, `stream-info.ts`. `apps/tv/src/main.tsx:1122` (the relay's `tv`) stops calling every non-LG set `tizen`.
  - Other tests that use `android` as the unknown name take another (`licence-service.test.ts:769`, `relay-frames.test.ts:206`, `licence.web.test.ts:362`, `apps/web/e2e/licence.spec.ts:63`), and the ones pinning the lists change (`licence.test.ts:89-90`, `relay-frames.test.ts:98`).
  - (Leg 671: the website's store links keep their own `StorePlatform`, the TVs' two, until 100b adds Android's; the helper page names an Android device in four languages.)
  - **Done when:** `test/config-worker-bundle.test.ts` (the built worker with its own keys) gets a config with a rule for an invented platform and one for everyone: `fresh`, second rule applied. On the commit before it answers `bad-doc`. (A Playwright test on the store bundles can't show this: they refuse any test-signed config.) And production's `StoreSubmission` is read once, to confirm no store build is out.
  - Then tag `tv-1.1-rc1`: the shared code before the refactors, the fallback for Samsung's and LG's packages.
- **100b. "android" and "google" on the server and the panel.**
  - `helper-store.ts`, `store-pages.ts` (`LABLO_STORE_ANDROID`; its `StorePlatform` and `share.ts`' `ratePage` take `android`), `HomePage.tsx`; panel: `release-status.ts`, `control.ts:166`, `control-draft.ts:147`, control page (`page.tsx:37`) and form (`control-form.ts:61,125`), `ui/reply-templates.ts:36` (`MAKERS`), `ui/words.ts`. Four languages. The website announces nothing yet: the Android button shows only once its address is set.
  - **Migrations, each only widens a CHECK, no row touched, applied before the merge:** main DB `PriceBook_channel`, `PortalTask_channel` take `google`; admin DB `StoreSubmission_platform` takes `android`. The drift check doesn't see CHECKs, so a test inserts such rows; each has a `reverse.sql`. No other CHECK needs it. The panel's tests that pin `android` as refused change (`releases.admin.test.ts:131,157,183`, `releases.test.ts:115`).
  - **Done when:** production's three constraints are read back by query, and the panel publishes an android rule on the local stack.
- **100c. Tools and the proof.** JDK 17, Android SDK and emulator on D: (23 GB were free on 2026-12-16: check the size first; nothing on C:). Smart App Control stays on: if it blocks a build tool, build in Docker or CI. Shell in `platforms/android/`, loading the Lab and the test copy, on emulators with API 28 (TV) and API 36 (phone).
  - **It must answer:** does a Blob worker's request reach the native interceptor on WebView 66, and can a 304 answer pass (catalog and guide refreshes need it: `ingest.ts:481`, `epg-ingest.ts:335`)? If either fails: a loopback server inside the app, with a random token. Also: IndexedDB in a Blob worker, the remote's keys, a 1920-wide page on a 960-wide screen, video visible through the page, start time.
  - **The emulator must never reach lablo.net** (step 95h; today's guard is a Chromium switch that native code ignores): the domain blocked in the emulator's DNS, `?api=` over `adb reverse`, and a test that fails if the name resolves.
  - **Done when:** the Lab's S0–S3, S7 and S10 results are in `docs/spikes/results.md` and **ADR-020** records the shell, the network route and the bridge.
- **100d. Three looks for the touch screens** (setup, channels, player, guide, settings, licence; phone and tablet; English and Arabic) on a private page. `[waits for the owner: which look]`. The relay goes on with 101; unanswered by 102e, it builds the first. (Leg 672: the page is https://claude.ai/artifact/J1UPAwH6zRS6GedUt6kLTp, private to the owner; the question is in `Lablo-docs/omar-checklist.md` §2.)

### 101. Lablo on Android TV
- **101a. The build.** `android` in `tools/build` (target, CSS and syntax gates at Chromium 66, content policy, foreign markers, budgets, `appIdFor`), `pnpm build:android`. Release signing only on the owner's PC; the key is never in a repo or in CI.
- **101b. CI, before any Kotlin feature merges.** Job `android` (build, Kotlin tests, lint) and job `android-emulator` (starts API 28, opens the app, one walk against the mock provider). The walk lives in `tools/engines` beside its DevTools client `cdp.ts`: tools may not import each other, and Playwright needs WebView 105+. Both jobs go in `changes.mjs`, `gate` and CLAUDE.md's check count. 101d to 101g each add their checks to the walk.
- **101c. The adapter.** Keys and Back, lifecycle, device facts (always the `full` tier: under 2 GB isn't supported), device ID, volume, screensaver, TalkBack and speech. **Typing:** our own keyboard on TVs (it has Arabic), the system's on phones. `platform-android` joins the lint's package lists and CLAUDE.md's boundary table; the bridge's global only there. System font size must not scale the TV layout.
- **101d. The network route.** Catalogs, guides, pictures, probes, subtitles and the speed test through OkHttp (leg 677: the speed test downloads Lablo's own https file, which the page reaches directly, so it stays out of the route, as our API and relay do): redirects, real status codes, 304, `download-limits.ts` still enforced, one slow reader never fills memory. **Done when** the mock provider's fault scenarios give the same results as on webOS.
- **101e. The player: open, stop, errors.** One player for preview and full screen. `stop()` resolves only once the connection is closed (providers allow one). Retries belong to the controller, so Media3's own are off for live. Error codes to `PlaybackErrorKind`, HTTP status included.
- **101f. The player: the rest.** Audio tracks, subtitles (picture subtitles drawn natively), fit and crop, preview box, stats, buffers (sized to the device's memory), radio, mute, pause on leaving.
- **101g. AC3, E-AC3 and MP2 sound.** FFmpeg module built in Docker: audio only, dynamically linked, four ABIs, 16 KB pages; notices in About.
- **101h. The whole emulator walk,** API 28 and 36: setup, live, zap, guide, settings, Back, home and return, WebView crash and rebuild.
- **101i. Google's TV checklist** (launcher, banner, D-pad, Back to home, media keys, ambient mode, Google's memory limits), each item with its test or evidence in `docs/runbooks/android.md`.
- **101j. `[needs device]` The owner's box:** 30 zaps, AC3, 4K, start time, a 2 h soak.

### 102. Making the shared code drivable by touch (no change on the TVs)
- **102a. `main.tsx` becomes `createApp({ platform, views, shape })`, part 1:** the wiring (2,278 lines, top-level today) into one function, with the live screen's views passed in. **Samsung's main.js has about 0.2 KB left of its 500 KB budget** (499.8 KB on 2026-12-18, after the legal run; it was 8.5 KB of room on 2026-12-16), so this may not grow it: make room first (a part of main.js moved into a lazy file, as `licence.js` and `yourdata.js` were) if the refactor costs bytes.
- **102b. Part 2: every other view passed in.** There are eight: live, onboarding, helper mark, tips, alerts, gate, backup start, who's watching (`main.tsx:1702–2028`), plus the `Screen`s that settings, licence, remote and search bring from their lazy files.
- **102c. Player commands.** `player-state.ts` exposes zap, pause, stop, seek to a point and open menu; today they exist only behind keys.
- **102d. Windows that follow a scroll.** Live, guide, movies, series, search and home load rows by what is in view, not only by focus; sizes come from `shape`, so rotation works; scrolling never starts a preview.
- **102e. The touch kit.** Native-scrolling list over our windows, tabs, sheet, buttons of 48 px or more, form field, long-press menu; right-to-left, Larger text and system font size, safe areas, TalkBack (real buttons with names). `pnpm dev` with `?ui=touch`; Playwright project `touch` (360, 412 and 800–1280 wide). Its specs go into `e2e-parts.mjs`.
- **Guard for all of 102:** the whole TV e2e, `verify:engines`, unchanged TV screenshots, and one look on the LG or Samsung before their store package is made from `main`.

### 103. The touch screens (in the look the owner picked; four languages from the start)
- **103a. Setup:** language, consent, Xtream/M3U by typing or paste, an M3U file on the phone, loading, restore by code. "Add it from your phone" (the QR) stays on TVs and tablets, hidden on phones.
- **103b. Tabs and Live:** Home, Live, Guide, Library, Search; groups, channel list, long-press for favourites. Tablets get a side rail and two panes.
- **103c. Player, portrait:** picture on top, now/next, channels below.
- **103d. Player, landscape:** controls, draggable seek, start over and catch-up, tracks, picture size.
- **103e. Guide:** per-channel day view on phones, the grid with free scrolling on tablets.
- **103f. Home, movies, series, details, resume.**
- **103g. Search, favourites, who's watching, PIN, alerts, tips, the gate.**
- **103h to 103j. Settings in three legs:** (h) sources, guides, player, appearance, language; (i) lists, channel editing and matching, profiles, parental; (j) backup, sync, helpers, reminders and follows, prayer, help, About, checks and reports. "Phone remote" is hidden on phones. Each leg ticks its pages off the list in `apps/tv/src/settings/`, so none is forgotten.
- **103k. Licence:** countdown, lock card, Buy, code, devices, add a device.
- **103l. Words.** About 25 strings name remote keys and up to 121 say "TV": touch versions where they are wrong, plus "device" in the licence's words everywhere (decision 4). `text-fit` for touch. Arabic, French and Spanish join the native readers' list. Check what the legal run changed first (section 5).
- **103m. Phone shell:** rotation, keyboard, split screen, calls and headphones, picture-in-picture, return after Android ends the app. Emulator walk on a phone, API 28 and 36. Then `[needs device]` the owner's phone.

### 104. Paying on Android
- **104a. Room for phones behind one address.** A mobile network puts many phones behind one internet address, and the server limits each address. A phone's first start meets them all: new devices and new Lablo codes (`LICENCE_LIMITS`), licence checks, new backups (`backup.ts:51`), pairing (`pair.ts:80`), telemetry (`telemetry.ts:42`), sync (`sync.ts:74-75`), and the relay worker's own. List each with its old and new number. **Done when** 101 new phones on one address all start, and for each limit the first request over the new ceiling is still refused.
- **104b. Server: talking to Google.** `stores/google-play.ts` reads a purchase, acknowledges it (Google refunds what isn't acknowledged in 3 days) and lists refunds. ADR-016 and the lint's fetch list name Google's two hosts. Tests fake Google's addresses; no live call.
- **104c. Server: the purchase.** Check with Google, write the licence, then acknowledge. The app sends Google's purchase token, which is longer than our 128-character `storeRef` and contains dots: a format of its own. We keep the hash of Google's **order number**, the one buyers see in Google's mail, so support can find a sale (the token's hash where there is no order number). `channel` stays empty: its CHECK is Paymentwall's. The purchase names its household (a hash) and product. Google's **test purchases** count only until a set date, as `PAYMENTWALL_TEST_UNTIL` does. **`android` joins `PRODUCTION_PLATFORMS`** (`apps/web/src/server/licence.ts`): until then a production server refuses a licence request naming it, as it refuses `browser` (step 100a); its test pins the list.
- **104d. Sales, refunds, panel.** Today any store that isn't Samsung is counted as LG, or not at all: `daily-stats.ts` (`SALE_CHANNEL` and its filters), `admin/home.ts` (totals and the refund's red card in `RED_KINDS`), `sales.ts`, `licences.ts`, `prices.ts` (Paymentwall's floor), `PORTAL_CHANNELS`, `RECEIPT_STORES`, `STORE_IDS`, `PriceForms.tsx`, `words.ts`. The daily job reads Google's refunds and ends their licences, as `samsung-recheck.ts` does. Runbook: a refund made in Play Console must also tick "revoke", or Google's list leaves it out. **Done when** one Google sale and its refund show under `google` in the totals, the panel's home and its sales page.
- **104e. Server: moving a licence (decision 5).**
  - **Proof:** Google's token, read fresh from Google. Never a receipt number.
  - **What moves:** every unrefunded purchase of that Google account (One, its upgrade, Home), in one transaction, to the new phone's household, which it now covers (`coveredTvIdHash`). If an upgrade would lose its One, or a One its upgrade (bought in different stores), the move is refused and support does it from the panel.
  - **What stays** with the old code: devices, sync, backup, buyer's email, payment records, vouchers and passes.
  - **No way back by accident:** Google's purchase names the old household for ever, so after a move our own row is the truth. The old code sending the same token again gets "elsewhere", not the licence; only an asked-for move counts.
  - **The count:** at most 3 in 365 days per purchase. **Migration:** a new `Licence.moves` column with its CHECK (additive), the panel role's grant, a reset in the panel like `removals-reset`, a `reverse.sql`; applied before the merge.
  - **Locks** in one fixed order (licence rows, then both households by id), so two moves at once can't deadlock.
  - **Tests, each refused:** another account, refunded, blocked or frozen, the 4th move, two phones at once, each mix of stores, the old code asking again.
- **104f. The app: buying.** A `ReceiptStore` over Play Billing: offers at Google's prices, buy, "waiting for payment" (slow payments give nothing until paid), restore, One hidden when owned, upgrade. A fake Play for e2e.
- **104g. The app: moving.** "You bought Home with this Google account. Use it here?", what the old devices lose, how many moves are left. An "elsewhere" answer never blocks the Buy screen (`buy.ts`, `restored`, stops there today).
- **104h. The two copies.** Build flag, not config. The **Play** copy holds no website sale, link or QR; the **website** copy sells through `/buy` and says when a new version is out. **Done when** a scan of every file of the Play copy (lazy files, four catalogs and terms included) finds none of a named list: the `/buy` address (`licence/screens/phone.ts:60`), Paymentwall, the "Buy on your phone" keys' texts, the terms' website sentence. The same scan must find them in the website copy, or it proves nothing.

### 105. Release
- **105a. lablo.net:** Android on the home page, a download page with the checksum (file on R2) and what Lablo needs (Android 9, 2 GB of memory), terms and privacy in four languages.
- **105b. Security pass** on what is new: the bridge, the network route, exported parts, purchases, licence moves, trials. **Google's own phone backup must not copy Lablo's data.** Release logs never hold a URL. Findings go to the private repo, never here.
- **105c. Store pack:** listing in four languages, screenshots for TV, phone and tablets, data-safety answers, reviewer's playlist and licence, `release:check` for Android.
- **105d. `[needs the owner]` Play Console:** products and prices, devices under 2 GB left out in the device catalog, upload, closed test, TV review, release.

**Size:** 44 parts, so about 60 to 70 legs with PRs and fixes.

## 4. Verification
- **Each PR:** lint, typecheck, whole `pnpm test`, touched e2e; CI adds `android` and `android-emulator`.
- **End to end:** on emulators (API 28 TV, API 28 and 36 phone) and on the owner's devices: install, add a playlist from the mock provider, zap, guide, catch-up, switch AC3 track, background and return, lock and unlock by a Lablo code made on the LG, and a Play test purchase (inside 104c's dated window) that shows in the panel, moves to a second device, and ends after a test refund.
- **No harm to the TVs:** TV e2e, `verify:engines --self-test`, main.js under budget, and a look on a real TV before its store package.
- **Assumed until 100c or a device shows it:** how WebView 66 treats workers and 304s, video under a transparent page on a real 2 GB box, and which WebView older Fire TV devices have.

## 5. Beside the legal run
Another relay run (`lablo-legal-…`, plan in Lablo-docs `legal/`) rewrites the legal texts and will open PRs in this repo too.
- **One open PR in this repo at a time, across both runs.** The repo is public only while a PR's CI runs, and each run's watcher makes it private when its own PR ends, which stops the other's CI. Before the flip to public, read `C:/Users/Omarm/.claude/relay/*/pr.json`: if the other run's PR is open, go on with other work and arm yours after it.
- **Words:** 103l, 104h and 105a build on the texts as the legal run left them. Merge `main` first.
