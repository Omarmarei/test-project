# Spike results

What the Lablo Lab ([runbooks/lab.md](../runbooks/lab.md)) found on each device, spike by spike. The spikes and their pass criteria are in [architecture.md §5](../architecture.md); the decisions they led to are ADRs ([ADR-012](../adr/ADR-012-lg-minimum-webos5.md), [ADR-015](../adr/ADR-015-samsung-minimum-tizen55.md)).

- **Started:** 2026-11-04 (relay step 16a). Step 16 adds the Samsung TVs and the checks that need a person at the TV.
- **The first Samsung TV:** 2026-11-23 and 24, a session beside the relay. It ran the lab and also the app itself (steps 19b and 21, "The app on the Samsung TV" below).
- **The records** are the lab's NDJSON logs in `artifacts/lab-logs/<session>.ndjson` (gitignored, on the PC that ran the lab server). The session ids are below, so a later reader with the logs can check a number.
- **`info`** means a measurement the criteria don't judge on that run (S6 judges only at scale; S0, S2's first run and S9's `Intl` only record). **`skip`** means the check doesn't apply (AVPlay on webOS) or needs a person (it runs only when the spike is started from its row).

## The devices and runs

| Device | Engine | Where | Sessions (lab version) | pass / fail / info / skip |
|---|---|---|---|---|
| **LG OLED55A1PVA** (2021 A1 OLED; webOS 6, `sdkVersion` 6.5.3, firmware 03.53.45; 2 GB, 4 cores; 1920×1080 at DPR 2) | Chromium 79 | Omar's TV in Developer Mode, on the LAN (tv-setup.md 2.2) | `113731-h2rj` (0.1.0, leg 34); `120022-ir9s` (0.1.0 with 16a's fixes, installed over it); `120259-e4k0` (0.1.1, an update over 0.1.0); `120430-421k` (0.1.1 after an uninstall). All `webos-OLED55A1PVA-20261104-*`, all run at launch | 26/2/19/21; 27/2/18/21; 29/2/16/21; 26/2/19/21 |
| **webOS TV Simulator 6.0** | Chromium 79 | the Linux build in Docker (tv-setup.md 2.4) | `webos-WEBOS6.0_SIMULATOR-20261104-085408-1bm9`, `-085651-bh2l` (0.1.0) | 20/7/19/22 each |
| **webOS TV Simulator 24** | Chromium 108 | the same | `webos-WEBOS24_SIMULATOR-20261104-085511-qtsi` (0.1.0) | 20/7/19/22 |
| **Desktop Chromium 156** (Playwright) | Chromium 156 | `pnpm lab:media` (S5 only, a 1-minute soak) | `browser-Desktop-browser-20261104-073916-6sbc`, `-074123-jxnu` | S5: 5/4/1/0 each |
| **Old-engine harness** | Chromium 68 (53 and 56 until step 61b) | `pnpm verify:engines` (Docker; both bundles; no media) | CI job `engines` on every PR | every check as expected (architecture.md §5, steps 15a–15c2) |
| **Samsung UA32T5300AUXEG** (2020 T5300, 32" HD; Tizen 5.5, firmware T-KTS2UABC-2743.0; armv7) | Chromium 69 | a TV in Developer Mode on the LAN (tv-setup.md 3), driven from the PC (below) | `235813-wpev` (0.1.0, closed part-way during the set-up); `001024-cvj5` (0.1.0, run at launch, then S4 alone); `004301-scyp` (0.1.0, run at launch, then S4 alone with the soak, then S6 alone at scale). All `tizen-UA32T5300AUXEG-2026112*` | the runs at launch: 34/7/18/9; 35/6/18/9 |
| **The other Samsung TVs** | Chromium 69 (2020) to 130 | ~~the Remote Test Lab (2019–2026) and a used 2018 set~~ not needed since [ADR-015](../adr/ADR-015-samsung-minimum-tizen55.md) (Samsung starts at 2020); newer sets come through the closed beta (step 46) | — | — |

The Simulators' runs predate 16a: their S0 year and S1 CSS rows came from the old code (see "Fixed by these runs").

## Spike by spike

| Spike | LG TV (2021, webOS 6) | Simulator 6.0 | Simulator 24 | Desktop / harness |
|---|---|---|---|---|
| **S0** device | 2021, tier `full` from the engine (Chromium 79 → webOS 6); `deviceInfo` has no `sdkVersion` | year unknown (old code: firmware-like `02.00.94`) | year unknown (`02.11.66`) | harness: 53/56/68 by the UA |
| **S1** runtime | **pass** (9 checks, plus the API list); all built-ins native; Blob worker 83–428 ms; 600 KB streamed in 0.5 s; 10,000-item bulk write 4.2–4.8 s | pass | pass | harness: pass; the bundle filled 8 built-ins on 53, 6 on 56, 4 on 68 |
| **S2** storage | **pass**: 433 MB quota; 200 MB written in 29–36 s; localStorage and IndexedDB **survived an update** (0.1.0 → 0.1.1) and a same-version reinstall; an uninstall wipes both | quota ~960 GB (the host's disk); 200 MB in 1.6 s | the same | harness: as expected |
| **S3** device ID | **pass**: LGUDID available, the **same after an update and after an uninstall and reinstall** (hash `2fnvkl9rejj` in all four runs) | available, new per container | the same | desktop: no ID (expected) |
| **S4** AVPlay | skip (webOS) | skip | skip | Samsung: below |
| **S5** `<video>` | **pass 6, fail 1**: TS 1.1–1.8 s, HLS 1.6–2.5 s, 3 × 302 1.1–4.1 s, 4K HEVC 1.6–1.7 s; 5/5 audio tracks listed, switch 154–205 ms (`audioTracks`); AC3 and E-AC3 play; **in-band subtitles: no text track** (MKV SRT, MP4 mov_text) | fail: Electron's media, not webOS's (no TS, HLS, HEVC picture or `audioTracks`) | the same | desktop: HLS 150–210 ms, 302s, switch 265–370 ms, stalls recovered in ~6.1 s; no TS, AC3, in-band text or (headless) HEVC picture |
| **S6** scale | info (the small catalog): cold start 453–681 ms, presses median 12–15 ms (slowest 45–158 ms), 6 searches ≤ 22 ms, 25 items in 394 ms, a 1,369-programme guide in 0.9 s. **Not at scale yet** | info: cold start ~105 ms | info: ~114 ms | desktop at scale (`pnpm lab:scale`): every criterion passes widely (200k in 1.9 s, the 150 MB guide in 5.2 s) |
| **S7** network | **pass** 6/6: no-CORS XHR and fetch read, 302s followed with `responseURL` | pass 6/6 | pass 6/6 | desktop: no-CORS fails (a browser, expected) |
| **S8** avplaystore | skip (webOS) | skip | skip | Samsung: below |
| **S9** Arabic | **pass** 3/3: the four faces load, joining and lam-alef, the isolates hold; `Intl`: ar-SA Hijri with Arabic-Indic digits, ar-AE Arabic-Indic (the app uses Western, ADR-011) | pass 3/3 | pass 3/3 (ar-AE `Intl` gives Western digits here) | harness: pass on 53/56/68 |
| **S10** input | info: webOS delivers every key. Keys, pointer, keyboard: **not run (needs a person)** | the same | the same | harness: registration only |
| **S11** lifecycle, a11y | screensaver: no API (`unsupported`); Audio Guidance off; **`speak` fails: "Audio Guidance is off (8101)"** (the TTS service exists). Reading by ear: **not run** | `speak` fails: no TTS service | the same | — |

### Samsung UA32T5300AUXEG (2020 HD, Tizen 5.5, Chromium 69)

| Spike | Result |
|---|---|
| **S0** device | 2020, tier `full` (Tizen 5.5, Chromium 69); the TV's language en-GB |
| **S1** runtime | **pass**. The bundle filled `Object.fromEntries`, `globalThis`, `queueMicrotask`; missing and not filled: `DecompressionStream` (page and worker), `structuredClone`, `Intl.RelativeTimeFormat`. Blob worker 337–556 ms; 660 KB streamed in 0.43 s (page), 0.35 s (worker); the 10,000-item bulk write 3.2–3.5 s |
| **S2** storage | **fail: an 88 MB quota** (`storage.estimate`). The 200 MB write stopped at 84 MB with `QuotaExceededError` (17.6–20.4 s). localStorage and IndexedDB kept their markers from launch to launch (no update tested yet) |
| **S3** device ID | **pass**: the DUID answers, the same in every run |
| **S4** AVPlay | **pass 7, fail 2**, then the soak. TS 0.8–1.9 s, HLS 1.4–1.7 s, 3 × 302 0.7–0.8 s (the redirect probe 0.1–0.2 s first); 5/5 audio tracks listed, `setSelectTrack` 264–322 ms; AC3 and E-AC3 play. Subtitles: MKV SRT gives a cue in 3.8 s, **MP4 mov_text no cue**. **4K HEVC: no picture** (`UNKNOWN_ERROR_EVENT_FROM_PLAYER`; an HD model). `suspend` skipped: Home sent from the TV's network remote API never hid the app (needs the real remote). **Soak (60 min): fail**, see below |
| **S5** `<video>` | HLS 1.75 s, 3 × 302 (HLS) 1.55 s; 5/5 audio tracks, `audioTracks` switch 186 ms, AC3 and E-AC3 201–223 ms. **No TS** (no picture in 10 s), **no 4K HEVC** (`MEDIA_ERR_DECODE`), no in-band text tracks. So `<video>` is a working HLS fallback here, and TS needs AVPlay |
| **S6** scale | **At scale** (`scyp`, the 200k catalog and the 150 MB guide): ingest 200,000 items in 69.7 s (pass, ≤ 90 s); **search median 95 ms, slowest 305 ms** (fail: the first query, `lablo`; the other five ≤ 186 ms); keys during a refresh median 62 ms, slowest 129 ms (pass); the guide: 668,536 programmes for 7,079 of 20,000 channels in 202.8 s (pass, ≤ 4 min); **cold start 4.2 s** (fail, ≤ 3 s: boot 1.1 s, data to painted rows 3.2 s). Everything fit in the 88 MB quota. The small catalog: cold start 1.8–2.2 s |
| **S7** network | **pass** 6/6 |
| **S8** avplaystore | `getPlayer()` gave two players; **prebuffer passed once and failed once** (both prepared in 679 and 1,148 ms; then one not within 10 s); switch 212–242 ms (pass, ≤ 700 ms) |
| **S9** Arabic | **pass** 3/3. `Intl`: ar-SA Hijri (Umm al-Qura) with Arabic-Indic digits, ar-AE Gregorian with Arabic-Indic digits, `ar` Western digits |
| **S10** input | `registration` **pass** (27 keys). The key tester, pointer and keyboard test: not run by hand. The app's own fields did open the TV's keyboard with the right layout (URL, text, password; below) |
| **S11** lifecycle, a11y | screensaver held off while the lab is open (pass); Voice Guide off; Tizen has no speech API for web apps (`info`). Lifecycle and reading by ear: not run |

**The S4 soak.** The lab's stalling stream (`stall-ts`, 600 KB per response) never started on AVPlay: no answer within 10 s. AVPlay needs more than 600 KB before it plays, and today's generated live TS runs about 230 KB/s, not the 200 KB per 6 s segment that `LAB_STALL_TS_BYTES`'s comment assumes. Rerun with 4 MB per response (a local change, not committed): 20 stalls in 60 min, all recovered, median 7.3 s, **2 over 10 s** (11.4 s, and 26.5 s after 4 reopens), 23 reopens.

## What the runs decided or changed

- **The LG minimum is webOS 5 (2020)** ([ADR-012](../adr/ADR-012-lg-minimum-webos5.md), Omar, leg 34). Every supported LG TV is in the `full` tier; S6's low-tier run moves to the used 2018 Samsung.
- **Fixed by these runs (step 16a):**
  - **The webOS model year** came from `platformVersion`, which is the firmware (`03.53.45` read as 2017, tier `low`). It now comes from `sdkVersion`, else from the engine. The TV's `PalmSystem.deviceInfo` keys are `modelName panelType platformVersion platformVersionDot platformVersionMajor platformVersionMinor screenHeight screenWidth`: no `sdkVersion`, so the engine decides (S0 records `details.versionFrom`).
  - **S1's CSS row** asked for `typeof CSS === 'object'` and reported Grid, flex `gap`, sticky, logical properties and custom properties all missing on Chromium 79. It now checks `CSS.supports` alone: all five present on the TV. Our CSS rules (no Grid, no `gap`, physical properties) stay, for Samsung 2018's Chromium 56.
  - **`requiredACG`** is in both manifests (the app `[]`, the lab `deviceinfo.query`, `settings.query`); the lab installed and ran with it on webOS 6 exactly as before.
- **S2 answers the plan's worry for dev installs:** localStorage and IndexedDB both survived an update on webOS 6. The plan still keeps nothing important in localStorage, and a store update may differ: check again after the first real store update (architecture.md §5, S2).
- **S5 on webOS 6:** the native `<video>` plays everything we generate, including MPEG-TS, 4K HEVC and AC3/E-AC3, and `audioTracks` switches in about 0.2 s with no restart. So the luna `selectTrack` route stays a fallback, and the MSE engine is not needed for this TV. The three-302 chain took 3.7–4.1 s in two of the four runs (1.1–1.5 s in the others): step 18's first-frame timeout must allow for it.
- **In-band subtitles show no text track on the LG TV** (and nowhere else either). Step 20's subtitle overlay needs our own parser for text in MKV and MP4, or sidecar files only.
- **TTS needs Audio Guidance on.** The `speak` route is not in LG's ACG table either (ADR-012), so it stays a fallback; S11's reading-by-ear checks decide whether labelled focus is enough.
- **From the Samsung TV (2026-11-24), for the relay to act on** (nothing here is fixed yet):
  - **Storage: 88 MB on a 2020 budget Samsung.** The full scale run (200k items and the 150 MB guide's 668k programmes) fit, but S2's 200 MB write did not. The app's storage plan must stay under that, and every write path must survive `QuotaExceededError`. The 2018 floor may have less.
  - **4K HEVC is not a 2020+ given.** This 2020 HD model refuses it on AVPlay and `<video>`. Choose 4K by what the TV can decode (the panel and the decoder), not by model year. S4's and S5's `hevc-4k` notes ("only 2020+ TVs need it") need the same fix. **Done in step 39s5:** the lab's row and architecture.md §2 "Step 39s5" (the app had no year gate; AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` for the file is read as `network`: a later fix).
  - **MP4 mov_text subtitles give no cue on AVPlay** (MKV SRT does). With the LG's missing text tracks, step 20's own subtitle parser is needed for MP4 on both platforms. **Documented in step 39s5:** AVPlay listed both `mov_text` tracks and sent no cue; sidecar files work, and hiding those rows or demuxing `mov_text` is Omar's decision (architecture.md §2 "Step 39s5").
  - **S8 prebuffering is intermittent** (1 of 2 runs failed). A prebuffered zap must fall back to a plain open without a visible delay. **Noted in step 39s5** (architecture.md §2 and §7).
  - **The lab's stall row is miscalibrated for AVPlay:** `LAB_STALL_TS_BYTES` (600 KB) is below what AVPlay needs to start. Raise it (4 MB worked) or derive it from the media's bitrate, and fix its comment. The mock's `stalling-streams` scenario (64 KiB) has the same problem on AVPlay. **Done in step 39s3:** the row stalls after 18 s of the channel's media (104's loop runs 118 KB/s: 2.1 MB), `stalling-streams` 12 s into each response (architecture.md §2 "Built in step 39s3").
  - **AVPlay hides most held-socket stalls by itself** (the app section below). An injected stall that is meant to reach the app's watchdog must stop the data across AVPlay's own reconnects (an outage of several seconds), not one held response. **Done in step 39s3:** the mock's `stall:outage_ms`, and the `live-outages` scenario for step 21's soak; the 6.9 s stall was AVPlay's buffering, which waits 12 s by design (architecture.md §2 "Built in step 39s3").
  - **Launch to the last channel takes 8–9.5 s, against ≤ 4 s** (the app section below): the bundle's load, the start before the stream opens, and AVPlay's first frame under load all need to shrink.
  - **`pnpm device install tizen` fails on `dist/packages/Lablo Lab.wgt`** ("Failed to install Tizen application", no reason): the space in the file name. The app's `Lablo.wgt` installs. The workaround was to copy it to `LabloLab.wgt`, `sdb push` it to `/home/owner/share/tmp/sdk_tools/tmp/`, then `sdb shell 0 vd_appinstall LabloLab01 <path>`. Fix the lab's package name or quote it in tools/device. **Fixed in step 39s5:** the lab's package is `LabloLab.wgt`, and `pnpm device` asks for the exact name from the manifest.
  - **One app at a time:** launching the app closed the lab and the other way round (the lab recorded `hidden`, then a new session). A Home press sent from the TV's network remote API did not hide either app, so S4's `suspend` and S11's lifecycle need the real remote.
  - **The old name "Zoma"** showed on screen while the lab opened, Omar reports. It is not in the code, the built packages or the lab's records; look for it on the next run Omar watches.

## The app on the Samsung TV (RELAY 19b and 21)

The store build of `main` at `8932057` (`Lablo.wgt`, main.js 454.6 KB), against the mock on the PC, on the same TV, 2026-11-24.

- **Driven from the PC, with nobody at the TV:**
  - keys through the TV's remote-control API (`wss://<tv>:8002`; Node's built-in `WebSocket` gets no answer, a TLS socket with an `Origin` header does);
  - text through the same API's `SendInputString` while the TV's keyboard is open;
  - the app's state through the remote inspector (`sdb shell 0 debug`, then `sdb forward`): `Runtime.evaluate` reads `window.__LABLO_TEST__.focusPath()`, `webapis.avplay` and the User Timing marks. `Page.captureScreenshot` never answers on Tizen 5.5, so there are no screenshots.
  - The scripts stayed local (`artifacts/`, gitignored). Step 39s6 made them `pnpm tv` (`tools/tv`, [tv-setup.md 3.7](../runbooks/tv-setup.md)), with the TV's address and token in the gitignored `.tv.local.json`.
- **Onboarding: pass.**
  - English, the disclaimer, "Not now" for the device ID, then the Xtream form.
  - Each field opened the TV's keyboard in its own layout (`url`, `input`, `password`) and took the typed text.
  - The source loaded in about 2 s: 12 channels, 6 films, 2 series, the adult group locked. "Later" for the PIN, then the live screen with now/next.
- **19b, the AvplayEngine: pass.** Live TS on channel 1 played: `PLAYING`, with the position moving at real time. The overlay showed "Connecting…", then hid itself.
- **Zapping: pass.**
  - CH+ and CH− 8 s apart, five times: from the key to a moving picture in 1.63–1.85 s.
  - The digit 4: the number was taken about 1.7 s after the key, then it played.
  - **50 rapid zaps** (CH+ and CH− alternating, 1.2 s apart): no hang. The page got all 50 keys, landed on the right channel, and played 3.6 s after the last key; it had to finish the previous half-open channel first.
- **Stalls: AVPlay recovers most of them itself.**
  - The mock held each response to channel 104 after 4 MB. AVPlay sent a new request to the same URL (`Range: bytes=0-`, user agent `samsung-agent/1.1`) about 7 s after the data stopped, every 39 s or so.
  - Once its buffer had built up, nothing showed: over 100 s, 3 reconnects, and the position moved exactly 100 s. Only the first two stalls after tuning showed (7.2 s and 3.8 s, with "Connecting…").
  - Restarting the mock under the playing app showed nothing either.
- **The ladder and HLS:**
  - During a network outage (the TV's link dropped packets for a while), the ladder moved channel 104 to its `.m3u8`. From then on the app used HLS for that source: the 50 zaps (channels 104 and 112), and the next launch.
  - With that `.m3u8` answering 404, the app went back to TS after about 15 s. AVPlay asked for the playlist 28 times first.
  - On AVPlay, HLS starts slower than TS (S4: HLS 1.4–1.7 s; TS 0.8–1.2 s in three runs of four, 1.9 s in the first). Check that keeping HLS after one outage is what the ladder means to do.
- **Launch to the last channel: fail**, against ≤ 4 s.
  - The TV's launcher (`was_execute`): about 0.8 s to launch, the first stream request 6.5 s after the command.
  - With the inspector (`debug`, two launches), measured from the page's navigation start:
    - the page's start: 2.6 s after the command;
    - `DOMContentLoaded`: 2.4 s;
    - `lablo:resume`: 4.8–5.4 s;
    - `lablo:live-ready`: 43–55 ms after that;
    - `lablo:resume-frame`: 9.1–9.6 s.
  - Without the inspector, the launch to the first frame comes to about 8–9.5 s (the first request 6.5 s, then HLS's first frame).
  - The stream opens only 43–55 ms before the live screen is ready, so the start doesn't get ahead of the catalog by much. The first frame then takes 4.3 s, against 1.4–1.7 s for HLS in the lab.
- **The soak (2 h, channel 104: HLS answering 404, TS held after every 4 MB): pass**, but it didn't test the watchdog.
  - At the tune, AVPlay asked for the 404 playlist 27 times in 14.5 s, then the app fell back to TS (the 15 s above).
  - TS: 186 connections in 2 h, one every 38.6–39.9 s (mean 39.1 s), each AVPlay's own reconnect (`Range: bytes=0-`). None came off that rhythm, so the app never reopened the stream.
  - One visible stall: 6.9 s, 12 s after the monitor started (the first reconnect, before AVPlay's buffer had built up). That is just over the ladder's 6 s, yet the app didn't act; why is unchecked (AVPlay may have reported buffering, which waits 12 s). None over 10 s. The other 184 reconnects were invisible: the position moved 7,186 s in 7,206 s.
  - The JS heap stayed at 10 MB in all 25 five-minute samples. At the end: `PLAYING`, focus still on the player.

## From the Samsung TV (2026-11-25)

Omar's Samsung session (`iptv-df`), the same UA32T5300AUXEG (2020, Tizen 5.5), now at a new address because the hotspot changed subnet (Developer Mode's host IP reset). Builds from origin/main `8f67a10` (40b merged), the store app plus a lab built with `--lab-no-auto`. Raw files are outside the repo (`D:/tmp/lablo-samsung/artifacts/`: `lab-logs/*20261125*`, `tv-soak-2026-11-25T14-43-17-051Z.ndjson`, `outages-1125.log`, `soak-1125.log`).

- **A frozen picture on a held socket goes unseen (new step 39s7).** `pnpm mock --scenario live-outages` ran on channel 112 for 31 min. Through every 25 s outage AVPlay kept `getState()` = `PLAYING` and `getCurrentTime()` advancing at wall-clock speed (position minus wall time within ±1 s), while the burned-in "sec" counter froze, then jumped. The mock said "back (1 held closed)" each time: neither AVPlay nor the app's watchdog reconnected during an outage. The only freeze the clock showed (11.8 s) was when the mock restarted and the socket closed. The in-page probe of other signals got no readings (the inspector takes one client; a long `pnpm tv eval` collides with `soak watch`'s drains).
- **Passed:** `pnpm device install tizen <ip>:26101` (and `--lab`) installed both widgets at the first try; `pnpm tv` (`setup`, `keys` with `TEXT:`/`END`, `launch`, `state`, `inspect`, `screen`, `marks`, `eval`, `soak watch` for 31 min); update in place from the 11-24 build to `8f67a10` kept the profile, catalog and guide (it resumed on channel 4 with its programmes), and a full `vd_appuninstall LabloIPTV1.Lablo` plus reinstall gave a clean onboarding; onboarding on the TV (en, Xtream, typed through `TEXT:`): 12 channels, 6 films, 2 series; step 21's 50 zaps (CH_UP every ~560 ms): picture back 2 s after the last press, no error card, heap 10 MB before and after, the stream matches the channel shown; the soak's heap stayed flat at 10 MB for 31 min under constant outages and the app stayed alive (it ended when Omar closed it).
- **39s4 baseline** (store build, debug launch through `pnpm tv inspect`, marks from navigation start, 3 cold launches, ms): `DOMContentLoaded` 3433 / 2860 / 2833; `lablo:resume` 7435 / 5274 / 5272; `lablo:resume-frame` 11676 / 8098 / 8120; `lablo:live-ready` 40-60 ms after resume.
- **39s1, S2 with `unlimitedstorage` in config.xml:** quota 88 MB; the write stops at 84 MB with `QuotaExceededError`. The privilege does not lift the limit on Tizen 5.5.
- **S10** (session `...161816-vphm`): `registration` passed (27 keys); `keys` failed (no STOP, PREV_CH, AUDIO or SUBTITLES on this remote; every other Intent came, digits and colours from the 123 pad included); `pointer` skipped; `keyboard` failed: **no Arabic** (the IME offers none and the TV's language setting is greyed out; Done arrives as key 65376, Cancel as 65385) → step 40e, built.
- **S11:** `screensaver` passed; `screen-reader` reads 0/1 correctly; `focus-reading` (DOM focus with `aria-label`) and `live-reading` (`aria-live`) were both read aloud after 1 and 2 moves (session `...162733-ap43`): on Tizen `aria-live` works, so §5's S11 fallback (an explicit speak) is not needed there (→ step 43; the LG's Audio Guidance is still unrun). `lifecycle`: Home alone only shows the Home bar over the app (no event); Home followed by another app **ends the app**: a fresh start on return, twice (a `hidden` event, then a new session; no `visible` or `relaunch`) → step 40h.
- **S4** (`...161816`): ts 1938 ms, hls 1704 ms, redirect 616 ms, redirect-probe 178+580 ms; audio-tracks 5/5, switch 268 ms; ac3 and eac3 pass; hevc-4k fails (HD panel); subtitles: mkv cue at 3804 ms, mp4 no cue (known); suspend/restore cannot run (the TV ends the hidden app).
- **"Zoma"** is only in the locally cached test media (generated 2026-11-02, before the rename): the app shows "Lablo Test 1 SMPTE". `pnpm mock:media` regenerates it; no code change.

## From the Samsung TV (2026-11-26)

Omar's Samsung session (`iptv-b6`), the same UA32T5300AUXEG; the relay's tip after steps 49-50 (store app with local timing marks, a lab built with `--lab-no-auto`); Omar at the TV for 15 minutes, then unattended. Raw files outside the repo (`D:/tmp/lablo-samsung/artifacts/`: `lab-logs/*20261126*`, `tv-session-1126-notes.md`).

- **Omar by hand:** S10 (session `...003805-gkdl`): every Intent's key except STOP and AUDIO, which this remote lacks; play and pause arrive as 415 and 19; the TV keyboard typed English only (known; our keyboard, step 40e). His "3a" checks by eye: our keyboard in English and Arabic, Sources' menu, remove and add, Help, About Lablo, Test stream, Larger text on every screen, the caption look: all fine. No "Zoma" on screen.
- **Update in place** (the 11-25 build to this one): the profile came through whole: 2 sources, the last channel, 13 recent channels, a movie position, 471 catalog chunks.
- **Step 39s7, the held socket:**
  - The lab's `held-socket` row (`outage-ts`, 30 s of data then 30 s held, TS): `getCurrentTime` froze 4 s after the data stopped; `CURRENT_BANDWIDTH` stayed the same from the data's stop and read 0 about 10 s later; `onbufferingstart` once, when the buffer ran dry; `getState` `PLAYING` throughout; `IS_LIVE`, `GET_LIVE_DURATION`, `AVAILABLE_BITRATE` and `getCurrentStreamInfo` never changed; all back after.
  - The app under `live-outages` on channel 112 (Fast start), two runs, 8 TS outages: each time the bandwidth stopped, the position froze 2-5 s later with `onbufferingstart`, the app showed "buffering", reopened at 12 s and had the picture back about 1 s after the outage's end. The soak's 100 ms sampler running alongside changed nothing. In one run a fifth outage came 40 s after the fourth (any response that reaches 60 s starts one, and reconnects overlap) and the ladder gave up inside it; in the other the ladder's switch rung moved the channel to `.m3u8`, where the scenario never stalls (`/hls/**` segments, short responses).
  - A forced outage on HLS (a held `.ts` request from the PC put the stream down, so its playlist was held 25 s): the live window's end stopped at once; the position ran on about 18 s from the buffered segments, then `onbufferingstart`, `PAUSED`, the app's "buffering" for 10 s, and AVPlay recovered by itself when the outage ended. HLS has no `CURRENT_BANDWIDTH`.
  - So 2026-11-25's case (the position at wall-clock speed through 18 outages, only the first visible) did not come back in 14 outages. The app now also watches the inflow (architecture.md §2, "Built in step 39s7"): no change for 30 s while playing reopens.
- **A real panel (one connection, redirects before every play):** a channel took 42.7 s to its first frame: the first redirect probe took 4.7 s, which the open's 6 s fallback cap counted, so `.ts` got 1.3 s; three `.m3u8` attempts showed nothing (8.7 s each); `.ts` again played. 15 s later the panel dropped the connection (`PLAYER_ERROR_CONNECTION_FAILED`) and the app gave up at once, the start's four attempts still in the 60 s window. Fixed in step 39s7: the timer is armed again after the probe, and the first frame forgets the start's attempts. The same session's first try of that channel dropped the same way after about 25 s; why the panel drops (its one connection, the probe's, or the start's attempts) needs a run after the fix.
- **Number entry stopped at four digits:** the panel's channels are numbered past 9,999 (typing 10214 tuned 1021). Fixed: five digits.
- **39s4, where the start's time goes** (ms from navigation start, the last channel on the real panel): DOMContentLoaded 2549, main.js running 2450, profile read 3351, live screen painted 3607, the channel's check answered 4539, `lablo:resume` 5712 (the resume itself, synchronous, 1173), the engine's load 7054 (the blocklist's answer and the redirect probe, 1342), AVPlay prepared 8444, first frame 8740. main.js is 493 KB of its own code plus 910 KB of inlined workers. Finer marks: making the player took 0.75-0.9 s of it, synchronously, and the worker answers nothing before its first load (1.5-1.8 s after the profile). After step 39s4 (the check asked first, the player made after the first paint): the stream opened 0.33 s after the worker's answer instead of 1.18 s, first frame 6657 ms (3 cold launches; one first frame came after the panel dropped the connection).

## From the LG TV (2026-11-27)

Step 21's LG half (RELAY 21L, leg 171), on Omar's OLED55A1PVA (2021, webOS 6, firmware 03.60.96, Chromium 79), driven from this PC with nobody at the TV: `pnpm tv --webos` through `ares-inspect`'s tunnel, the mock at 192.168.1.x:8080. The store build of main `832d9c4`, installed in place (the profile kept: one source, تجربة, Xtream). Raw files outside the repo (`artifacts/`, gitignored): the soaks `tv-soak-2026-11-27T21-38-30-233Z.ndjson` (run 1), `…T21-44-08-677Z` (run 2), `…T22-04-02-163Z` (run 3a), `…T22-07-38-234Z` (run 3); the mock's logs `mock-21L-run*.log` (run 2 and 3 with this PC's time in µs on each line); the page's media events `events-21L-*.json`; screenshots `lg-21-*.png`.

- **Launch to the last channel: pass** (≤ 4 s). Four launches, each `ares-launch --close`, then a launch from this PC; each opened channel 1's player and played it.
  - From navigation start (ms), launches 1–4: DOMContentLoaded 463 / 419 / 435 / 395; `lablo:resume` 1021 / 772 / 856 / 807; `lablo:live-ready` 1057 / 786 / 869 / 821; first frame (`lablo:resume-frame`) **2335 / 1938 / 2085 / 2342**.
  - From the launch command on this PC (the TV's clock is 358 ms behind it, ±25 ms, measured over the inspector): first frame 3.99 / 3.02 / 3.24 s (launch 4 not timed). That includes the CLI's own start and SSH call (a launch that does nothing, `ares-launch --running`, takes 1.08–1.10 s), and for launch 1 pnpm's start too (`pnpm device launch`).
  - The Samsung's first frame came 8.1 s after navigation start, 6.7 s after step 39s4 ("From the Samsung TV (2026-11-26)" above).
- **100 rapid zaps: pass.** Two sets of 50 (`pnpm tv keys --webos`, keys about 570 ms apart), each in batches of 10: CH+/CH− alternating, ten CH+, alternating, ten CH−, alternating.
  - All 100 keys reached the page and each started a load; no `error` event and no error card; the focus stayed on the player.
  - After each batch the channel shown was the one playing (channel 1 → `101.ts`, channel 8 → `108.ts`), and the picture moved again 1.26–3.01 s after the last key (median 1.40 s; the 3.01 s once, after a 2.3 s gap between two keys).
  - The heap, exactly (`Runtime.getHeapUsage` after a forced GC): 2.08 MB before the second set, 2.15 MB after. `performance.memory` said 9.54 MB throughout: on this Chromium it is a coarse bucket, so the soak's own `heapMB` (and the Samsung's "10 MB flat") can't show a slow leak. Read the exact heap over the inspector instead.
- **The soak with stalls.** `live-outages` holds a channel for 25 s, 60 s into each live response. A small recorder in the page logged the `<video>`'s media events (each attempt's `loadstart` and URL, `error` and its code, `waiting`, `playing`).
  - **Run 1, `live-outages` as it is** (4 min): the first outage froze the picture for 23.9 s; inside it the ladder moved the channel to `.m3u8` (the switch rung), where the scenario never stalls, so no further stall would come. The Samsung's quirk (RELAY step 21).
  - **Run 2, the live `.m3u8` answering 404** (a local copy of the scenario; the Samsung's 2 h soak also had HLS on 404): **fail.** The first outage ended on "Your provider isn't sending this channel" (`PRV-UNREACHABLE`), 4.0 s after the stream came back. The same twice more, 4.6 and 4.0 s after (the second, run 3a, with the account allowing `ts` only, so the `.m3u8` got 403 while the player still held both URLs). From the media events, each time: the data stops; the picture freezes 1.9–2.5 s later; at 12 s of buffering the watchdog reopens `.ts` (held by the outage); 10 s later the open timeout switches to `.m3u8`, 0.4–0.9 s before the outage ends; the `<video>` reports the 404/403 as `MEDIA_ERR_SRC_NOT_SUPPORTED` ("Format error"), which the HTML5 engine counts as `network` (it may be an HTTP error, so it is retried); the backoff reopens (1 s, then 2 s) stay on the `.m3u8`; the fourth attempt in 60 s gives up. The `.ts` that played until the outage was never tried again → **RELAY step 59.** "Try again" on the card played `.ts` at once (1.1 s).
  - **The account's formats reached the player only after a relaunch:** "Change server and login" › Save stored `allowed_output_formats` = `ts`, yet run 3a still switched to `.m3u8`; after a relaunch the player held `.ts` alone (step 59 (b)).
  - **Run 3, `ts` only** (a copy of the mock's fixtures with the `lablo` account's `output_formats: [ts]`, `pnpm mock --fixtures <copy> --scenario live-outages`; the app relaunched, so the player held `.ts` alone): **pass, 86 of the 120 minutes** (00:07–01:34; the TV went to standby at about 01:34). 61 outages, 60 of them in the drained samples (the last came after the last drain); 60 stalls of 24.2–24.5 s against outages of 25.0 s. The picture froze 1.7–1.9 s after the data stopped, and **every stall ended 1.0–1.2 s after the stream came back** (median 1.13 s; the rule: ≤ 10 s), on `.ts` again: no `.m3u8` was asked. Still `PLAYING` at the last drain. The exact heap before was 1.93 MB after a GC (it couldn't be read after: the TV was off); `performance.memory` stayed at its 10 MB bucket in all 18 five-minute readings. The pairing of stalls and outages: `artifacts/pair-21L-run3.txt` (a script that replays the soak file through `StallDetector` and matches each stall with the mock's outage by time).
- **Not run:** the full 2 h (the TV's standby ended run 3 at 86 minutes) and a soak with a working `.m3u8` beside the `.ts` (run 1's case, where the switch rung ends the stalls). Both belong to the LG soak again after step 59.
- The tunnel (`ares-inspect`) dropped once on its own after about 25 minutes ("Unable to connect to the device", while the TV stayed on); `pnpm tv inspect --webos tv` again brought it back. The TV was in standby when the session began (23:18), until Omar turned it on (23:29), and went to standby again at about 01:34.

## From the LG TV (2026-11-29)

Relay leg 200, on Omar's OLED55A1PVA (webOS 6, firmware 03.60.96, Chromium 79), driven from this PC with nobody at the TV (`pnpm tv --webos` and `artifacts/lg-drive.ts` through `ares-inspect`; Lablo muted after the launch). The store build of main `4c41304` (step 68d1 merged), installed in place (the profile kept: one source, the mock at 192.168.1.x:8080 with its generated media). Media events from a recorder in the page; screenshots `artifacts/screenshots/lg200-*.png` (gitignored). The Samsung wasn't reachable (the PC on 192.168.1.x), so 66g, 67e and 68g keep their Samsung halves.

- **66g, the LG half: pass.** On "Lablo Test 1 SMPTE" (101, `.ts`, seven days of archive), full screen:
  - **PAUSE** (key 19): the `<video>` paused on the live `.ts` (its connection kept, a `stalled` event 30 s later); the bar "Paused · 29:51 · 1 min behind live · Go live". **PLAY** (415) after 90 s: the archive from the pause minute (`/timeshift/…/31/2026-11-29:19-29/101.ts`), the picture 0.75 s after the key.
  - **RW** (412) twice: 5 minutes back each (7, then 12 min behind live), a new archive URL each, the picture 0.8–0.9 s after the key. **RIGHT** on the seek bar: one minute on (a new `.ts` archive request); OK there pauses it.
  - **Go live** (the seventh button): live `.ts` again, the picture 0.8 s after OK. **Start over** (the seventh button on live): the archive from the programme's start (`/60/…:19-00/101.ts`), `currentTime` from 0, the picture 0.9 s after OK. With the bar hidden, the first OK only shows the bar.
  - Not run here: an HLS archive (the account gives `.ts` first; RIGHT in an HLS archive needs the `hls` account) and an archive's end.
- **67e, the LG half: pass.**
  - **The box's place and size:** the `<video>` at 1184,134, 640x360, exactly the hole (`.live__screen.is-on`, z-index -1 with its 1920 px shadow); in Arabic mirrored at 96,134. In 4:3 the picture is 480x360 80 px in (1264 in English, 176 in Arabic); full screen 4:3 is 240,0,1440x1080. `html` and `body` transparent while `data-preview='on'`.
  - **Moving fast:** the first DOWN stops the preview (`abort`/`emptied` 114 ms after the key); five more DOWNs 590 ms apart open nothing; the new channel loads 655 ms after the last key and plays 0.57 s later.
  - **OK and Back:** no media event at all: the same stream goes full screen (0,0,1920,1080) and back into the box; so no reload and no black from a reopen. Back from an archive played in full screen reloads live in the box (1.3 s).
  - **Black flashes by eye:** not checkable from the PC: the LG's video is on its own plane, so screenshots show the hole empty.
- **68g, the LG half: pass.** A reminder set in the guide (OK on channel 1's 22:00 programme, "Reminder set") alerted at 21:59 over the full-screen player playing 101 live: the card "Starting in 1 minute", the title and channel, Watch and Dismiss. Watch on the channel already playing live closed the card and changed nothing (no media event).
- **Settings › My teams on the TV:** the add dialog with the app's own keyboard: "clock" typed by arrows and OK (30 presses), Done, "Follow": the row "124 coming up · one is on now"; its page by day ("Today", "Tomorrow"), names and times as on the desktop. A scan of the mock's guide (1,369 programmes, one guide) took 63 ms cold and 5 ms cached on the TV. The scan at scale stays 68g's Samsung half.
- The TV's picture mode and language were put back (Fit, English) after the checks.

## From the LG TV (2026-11-30)

Relay leg 217, on Omar's OLED55A1PVA (webOS 6, firmware 03.60.96, Chromium 79), driven from this PC with nobody at the TV (`pnpm tv --webos` and `artifacts/lg-drive.ts` through `ares-inspect`; Lablo muted after the launch). The store build of main `c4f3af4` (step 70c merged), installed in place (the profile kept: one source, the mock at 192.168.1.x:8080 with its generated media, no scenario). A recorder in the page logged the `<video>`'s events and every write of its `muted` (`artifacts/217-tools/rec.js`); screenshots `artifacts/screenshots/lg217-*.png` (gitignored). The TV answered from 12:50 to about 13:10 and no longer at 14:40; the Samsung wasn't reachable (the PC on 192.168.1.x).

- **Settings › "Prayer times" on the TV (69c2, 69e1, 69f2):** the page opened from Settings (the lazy `settings.js`): three rows without a city, the Hijri line "Today 20 Jumada al-Akhirah 1448". OK on the city's row opened the picker (`cities.js`); "doha" typed on the app's own keyboard (23 presses) gave one result, "Doha, Qatar"; Done, DOWN, OK: twelve rows, the method "Qatar", and the times in the TV's zone and 24-hour clock (Fajr 03:41, Sunrise 05:02, Dhuhr 10:22, Asr 13:23 EET; Doha is an hour ahead). Asr's page: "Move the time" a minute per LEFT ("25 min earlier", "Today 12:58, computed 13:23"), "Alert" Off → Notice → Pause → Mute, "For" 5 minutes.
- **69g, Pause on the LG: pass** (live, channel 101 `.ts` with catch-up, full screen, the bar hidden).
  - The card came at the minute: the `<video>`'s `pause` at 12:58:00.078, the card "Asr · Prayer time: 12:58 in Doha, Qatar. Paused until 13:03 · Resume now" over the dimmed bar ("Paused · 58:00 · 1 min behind live · Go live"). The live connection was kept while paused (no media event for five minutes).
  - **The length's end, by the clock:** at 13:03:00.081 the card closed and the player asked the archive from the pause minute (`/timeshift/…/2/2026-11-30:10-58/101.ts`; the mock's zone is UTC); `playing` 3.0 s later, one more 3 s wait, then it played on ("5 min behind live").
- **69g, Mute on the LG: pass** (the same channel, live).
  - At 13:08:00.037 the app wrote `muted = true` on the `<video>` and the card showed: "Asr · Prayer time: 13:08 in Doha, Qatar. Sound off until 13:18 · Sound on". No other media event: the picture played on under the card (the position ran from 201 s to 238 s).
  - **"Sound on"** (OK, 40 s later): the app wrote `muted = false`, the `volumechange` came 5 ms later, and the card closed. (The session's own mute then silenced the element again, as it does after every launch.) The LG's mute is the stream's, so the Voice Guide rule isn't reached here.
- **Not run before the TV stopped answering:** a Pause on a movie and on the list's preview, "Resume now" and BACK on a card, the app hidden under a card, the cards in Arabic, the header's Hijri date and the Ramadan countdown, Home's "Coming up for you" and My teams after 68d2. 66g's HLS archive on the LG is still open (an HLS-only copy of the mock's fixtures is ready in `artifacts/217-tools/fixtures-hls`).
- **Seen, cause unknown:** live `.ts` buffered for 9.0 s twice (`waiting` at 12:56:46.99, `playing` at 12:56:55.99; again 13:06:43.43 to 13:06:52.38), 103 s and 130 s after each open, with no scenario on the mock and the same connection kept. Each ended by itself before the watchdog's 12 s. Leg 171's 86-minute soak on this TV had no stall outside the injected outages, so this may be the PC or the Wi-Fi today; step 41's soak on the LG should watch for it.
- **Left on the TV:** Lablo on the live list, muted, English; the city Doha; Asr's alert Off, its time still 15 minutes earlier ("Move the time": put it back to "Not moved" at the next session).

## From the LG TV (2026-11-30, leg 219)

Relay leg 219, on the same TV and build (main `c4f3af4`), driven from this PC with nobody at the TV (`pnpm tv --webos` through `ares-inspect`; Lablo muted after each launch). The mock ran with leg 217's HLS-only copy of its fixtures (`artifacts/217-tools/fixtures-hls`: the `lablo` account allows `m3u8` only), then with a scenario that answers the Xtream archive's `.ts` with 403 (`artifacts/219-tools/archive-ts-403.yaml`), so the app's next try is the archive's `.m3u8`. The recorder `artifacts/217-tools/rec.js` logged the media events and every write of `muted` (`artifacts/219-tools/alert*.log`; screenshots `artifacts/screenshots/lg219-*.png`, gitignored). The TV answered from 16:09 to the end of the session (17:00, EET); the Samsung wasn't tried (the PC on 192.168.1.x).

- **66g, RIGHT in an HLS archive: pass** (channel 1, `101`).
  - "Start over" asked `/timeshift/…/60/2026-11-30:14-00/101.ts` (403 by the scenario), then the same as `.m3u8` (200); `playing` 1.2 s after the ask.
  - RIGHT on the seek bar (the bar hidden): `seeking` from 16.7 s to 76.7 s inside the HLS archive, with no new request, and it played on.
  - Without the scenario this HLS-only account still gets the archive as `.ts` first, and the mock serves it (it refuses only live formats): the app tries the archive as `.ts`, then `.m3u8`.
- **The Hijri date (69f2) on the LG: pass.** Settings › "Prayer times" › "Hijri date" On: "20 Jumada al-Akhirah 1448" beside the live header's clock and in the player's info bar (over a movie and a channel); «20 جمادى الآخرة 1448» in Arabic.
- **Home's "Coming up for you" (68e2) on the LG: pass.** With no reminder the shelf isn't there (as designed). A reminder set in the guide (channel 1's 17:00 programme) made it Home's first shelf, focused: one tile, "La Mire du Matin 404 · Today 17:00". The reminder's card came at 16:59.
- **69g on the LG, the rest: pass.**
  - **A movie's pause and "Resume now":** Sintel playing; Isha moved to 16:43 with alert Pause. At 16:43:00.069 the `<video>` paused at 11:21 and the card showed "Isha · Prayer time: 16:43 in Doha, Qatar. Paused until 16:53 · Resume now" over the dimmed bar ("Paused · 11:21 / 14:48", the Hijri date beside the clock). "Resume now" (OK, 21 s later): `play` and `playing` at once from the same position (681.3 s); the card closed.
  - **The cards in Arabic, and BACK on a card:** Lablo in Arabic, live channel 1 (HLS), Isha at 4:50 PM with alert Pause. At 16:50:00.056 the stream paused under the card «العشاء» · «حان وقت الصلاة: 4:50 م في الدوحة، قطر. متوقف مؤقتًا حتى 5:00 م» · «استئناف الآن», laid out right to left. BACK (the card's one button): the player asked the archive from the pause minute (`…/10/2026-11-30:14-50/101.ts` 403, then `.m3u8`), `playing` 1.2 s later.
  - **The app hidden under a card:** Isha at 4:56 PM with alert Mute. At 16:56:00.037 the app wrote `muted = true` and the card «الصوت مكتوم حتى 5:06 م» · «تشغيل الصوت» showed. The TV's Home (`ares-launch com.webos.app.home`) hid Lablo at 16:57:03: the player paused and emptied the stream, the app wrote `muted = false` (the sound given back), and the card was gone. (The TV's Settings and User Guide open over Lablo without hiding it.) Lablo shown again (`ares-launch com.lablo.iptv`, the same page): live reopened, `playing` 0.7 s later, with no card and no second alert.
- **Seen, not a fault:** on live, UP and DOWN zap (only an archive or a movie keeps them for the bar). A driver that sends DOWN to show the bar after opening a channel ends on the channel below; OK shows the bar.
- **Seen once, cause unknown:** at 16:16:17 Lablo's page started again (`performance.navigation.type` 0, not a reload) right after OK on the radio channel's row. It came back in the player on that channel, with the session's mute gone (put back at once). The same steps at 16:20 didn't repeat it. When the session began (16:10) Lablo was already in the player on the radio channel saying "Connecting…" with no mock running, which suggests an earlier restart of the same kind. Steps 41 and 42 watch for it on the LG.
- **Not seen this time:** leg 217's 9 s buffering on live (this account serves live as HLS only; about 20 minutes of HLS played without a stall).
- **Left on the TV:** Lablo on the live list, muted, English, picture Fit; Prayer times: the city Doha, every prayer "Not moved" with its alert Off, "Hijri date" Off. The reminder for channel 1's 17:00 programme fired; it leaves "Coming up for you" when the programme ends.

## From the LG TV (2026-12-07, leg 390)

Relay leg 390, at Omar's word ("Lg tv is on, do pending lg steps"), on the store build of `71bd415` (step 84e2), installed in place over the November build. Driven from this PC with nobody at the TV (`pnpm tv --webos` through `ares-inspect`; Lablo muted after each launch and each restart). The TV and this PC both had new LAN addresses (the TV found by a port scan); the Samsung wasn't on the network (no port 8001 on the /24), so its halves stay open. The TV answered from 15:11 to the end of the session (15:30, EET).

**How the phone reached the TV without a deploy.** A TV build asks `127.0.0.1:3100` for the API and `127.0.0.1:8790` for the relay: on a TV, the TV itself. Dev Mode's SSH allows reverse forwards, so the TV's two loopback ports were forwarded to this PC's `next start` (port 3100, the dev database) and `pnpm relay:dev` (8790). The "phone" was Chromium on this PC (390 × 844) opening the TV's QR link (`data-link`). The TV registered its typed code through the forward ("910V MCQA"), and the phone page said "Your phone is connected to your TV" while the TV said "Phone connected". Through the forward the TV also fetched the dev config for the first time (config `fresh`, licence `exempt`: the dev config has no licence rule). The scripts are in `artifacts/390-tools/` (gitignored): `tv-forward.cjs`, `r78j.mjs`.

- **78j, a phone key to the TV's focus move: pass, far under 300 ms.** Each pad key was clicked on the phone 1 s apart. The phone page logged the press and the TV's answer (`ack`), and the TV logged each change of its focus path from a `requestAnimationFrame` loop. The two clocks were aligned by the fastest of 15 CDP evaluations (TV − PC = −1702 ms, ±23 ms).
  - First run, 17 presses (BACK from the phone remote screen, then arrows): BACK moved the focus to the live list in 87 ms. DOWN on the list's last row (the group "Test News" has 4 channels) moves nothing, and the TV's own DOWN doesn't either. The 8 other moves took 41-57 ms. All 17 answers came back to the phone, median 57 ms, longest 90 ms.
  - Second run, 24 presses (UP and DOWN in the list, RIGHT and LEFT along the header): 24 of 24 moved the focus, median 40 ms, longest 45 ms. Answers took a median of 58 ms, longest 66 ms.
  - **What this measures:** the TV's own handling plus a LAN relay and the SSH forward. The real relay (Cloudflare, step 34) and a phone on a mobile network add their own round trip, which 79f measures.
- **78j, typing into a TV field from the phone: pass.** Settings › Sources › تجربة › "Change server and login", with the focus on "Server address". The phone's box was labelled "Server address", and the mock's new address (`http://<this PC>:8080`) typed there filled the TV's field as typed (screenshot `artifacts/390-tools/lg-typed.png`). "Done" on the phone moved the TV's focus down to Username. Save on the TV fetched the source again from the mock ("Updated Mon 7 Dec, 15:19"). The same box gave the name of a new viewer (below).
- **81h, the picker and switching: pass.**
  - **Adding a viewer:** Settings › Viewers › "Add a viewer", "Nour" typed from the phone, Save. The list showed "Viewer 1 · Main viewer · Watching now" and "Nour · Adult".
  - **The header's button:** with two viewers, a person icon is last in the live header (`live/header/6`). OK started Lablo again into "Who's watching?", with both viewers and the focus on the stored one (`lg-picker.png`). Picking Nour started the app as Nour.
  - **Settings' row:** "Who's watching?" ("Switch to another viewer. Lablo starts again.") is Settings' last row. OK started the app again into the picker, with the focus on Nour, the stored viewer. BACK in the picker kept Nour: Settings › Viewers then said "Nour · Adult · Watching now".
  - **Each viewer's own data:** as Nour, the player's Favourites button added channel 2 to "Favourites", and Nour's rail gained "Favourites 1" (`lg-nour-live.png`). After switching back to Viewer 1 through the header, Viewer 1's rail had no Favourites group, as before.
  - The channel a start opens is the TV's last channel, not the viewer's, as designed (`packages/data/src/viewers.ts`: "the last channel… stays each TV's").
  - Nour was removed afterwards ("Remove Nour? Their favourites, lists and places go with them."). One viewer is left, so the app starts without the picker.
- **Seen, not a fault:** each switch restarts the page, which drops mute.js's hold. Once, channel 1 played for about 4 s before the mute was run again.
- **Left on the TV:** Lablo on the live list (group "Test News"), muted, English, picture Fit. The source تجربة now points at this PC's current address, port 8080. One viewer. The phone remote's session ended when the relay stopped. The dev config is cached.

## From the LG TV (2026-12-08, leg 411)

Relay leg 411, at Omar's word of 2026-12-08 ("lg tv is on when the relay want to finish its steps"): the LG halves of steps 41 and 42. Store build 1.1.0 of `1c59297` (main's TV code after 87e1), installed in place over leg 395's `e385b69`. Driven from this PC with nobody at the TV (`pnpm tv --webos` through `ares-inspect`; Lablo muted after each launch); the mock at 192.168.1.x:8080 with its log stamped in µs. Scripts in the gitignored `artifacts/411-tools/`.

- **Update in place (42): pass.** Before and after, a fingerprint of the stored data (counts and hashes, no values; `data.js`): the profile's four rows (current and three snapshots) with the same hash, `kv` 13 rows, the source's meta, `localStorage`. Only the catalog (generation 5 → 6) and the guide (45 → 56 buckets) changed, refreshed from the mock.
- **Cold start to the last channel (41): pass, within S6's 3 s.** Six launches (`ares-launch --close`, then launch; mute at once; marks read 12 s later):

  | Mark | Median | Range |
  |---|---|---|
  | `lablo:start-paint` | 906 ms | 843–991 ms |
  | `lablo:live-ready` | 1,070 ms | 1,012–1,113 ms |
  | `lablo:resume-frame` | 2.30 s | 2.06–2.46 s |

  The first launch after the update (no code cache yet): start-paint 1,393 ms, resume-frame 2.04 s. All from `navigationStart`; `ares-launch` adds about 1.1 s of its own before the TV acts (leg 171).
- **The guide two days back (41): pass.** A recorder (`presstime.js`) timed each key to the first frame that showed a change. 58 LEFT presses on channel 1 (`101`, seven days of archive) from now to Sun 6 Dec 12:00: median 13 ms, p90 19 ms, max 53 ms (the limit is 150). The header's details settle about 208 ms after each key. Archive marks drawn on both catch-up channels. Not run: holding LEFT, and a large guide (this source has 4 channels).
- **Catch-up on webOS (41, from 25d): pass.** The programme from the guide played `/timeshift/…/60/2026-12-06:10-00/101.ts` (the panel's UTC; 12:00 in Cairo) 0.86 s after Watch, "Aired at 12:00" at 0:20. FF eleven times sent one request after the last press (`/5/…:10-55`: "55:03 · Aired at 12:55"); RIGHT four times reached `/1/…:10-59` (59:02). **The end card from a real archive:** at 59:59 the `<video>` paused and "The programme has ended", the title, "Watch live" and "Back to the guide" took the focus; "Watch live" played live `101.ts` 0.84 s after OK.
- **Network drop (42): pass for the provider side.** The mock killed for 34 s under live `101.ts`: the buffer ran out 6 s later ("Reconnecting…"), the ladder asked `.ts`, `.m3u8`, `.ts` about 10 s apart, and the picture came back 0.2 s after the mock answered again. The TV's own network can't be cut from the PC (Dev Mode can't change settings).
- **Soak, 60 min (42): pass for the app.** Live `101.ts` from 22:42 to 23:42 (`pnpm tv soak watch --webos --minutes 60`): played throughout, `navigationStart` the same before and after (no page restart), the heap after a forced GC 2.22 MB before and 2.25 MB after (CDP `getHeapUsage`; `performance.memory` sat at 9.54 MB). 13 stalls of 9.2–9.6 s, none over 10 s, each a `waiting` then `playing` with no new request.
- **The stalls are the mock's.** Its live TS is paced one chunk per 300 ms `setInterval` tick with no clock correction, and on this PC the ticks come late: 120.06 s of wall time brought 122.2 s of video where real time plus the 6 s burst is 126 s (3.2% slow). The TV's 6 s lead drains about 1 s every 31 s; at empty webOS rebuffers about 9 s at a 1x inflow, then the lead drains again (a stall every 4.5–5 min, the first at 100 s). Leg 217's "9 s buffering 100–130 s after open" was this. RELAY step 42 holds the fix (pace from the clock) for before the next soak.
- **Left on the TV:** Lablo closed (`ares-launch --close`) after the checks, its data as before plus the refreshed catalog and guide; the test source still points at this PC's mock (192.168.1.x:8080), which is stopped.

## From the LG TV (2026-12-09, leg 424)

Relay leg 424, at Omar's word of 2026-12-09 14:42 ("i opened lg tv"): the LG's open parts of steps 41 and 42. Store build 1.1.0 of `4b2f7b1` (main after step 88) installed in place over leg 411's `1c59297`. The TV at 192.168.1.x, the mock at 192.168.1.x:8080 with its log stamped in µs; driven from this PC through `ares-inspect` with nobody at the TV, Lablo muted after each launch. Scripts in the gitignored `artifacts/424-tools/`.

- **Holding LEFT across a day (41): pass.** A held key sent as a remote sends it: one `rawKeyDown`, then `autoRepeat` keydowns at a fixed rate on a timer, then one `keyUp` (`hold.mjs`). A recorder in the page (`holdrec.js`) logged each keydown and every frame's focused minute. Channel 1 (`101`, seven days of archive, mostly 30-minute programmes):

  | Hold | Keys reached the page | Focus moved | Key to the frame that moved | Frames |
  |---|---|---|---|---|
  | LEFT, 20 a second | 60 of 60, a median 43 ms apart | from now (Wed 9 Dec 14:47) to Tue 8 Dec 01:00, across midnight | median 25 ms, p90 47, max 115 | median 17 ms, max 133, 2 over 100 ms; one 62 ms long task |
  | LEFT, 10 a second | 100 of 100 | every key one cell, to Sat 5 Dec 10:30, across three midnights | median 7 ms, p90 31, max 60 | max 67 ms |
  | RIGHT, 20 a second | 160 of 160 | back past now to Thu 10 Dec 13:00 | median 13 ms, p90 32, max 80 | max 84 ms |

  At 20 a second two keys sometimes land in one frame (the focus then jumps two cells in that frame); no key is lost and the focus stops on the last key's frame. The inspector's own acks came up to 2.6 s late at that rate, but the page's key timestamps show the keys arriving at the rate sent: the lag is the inspector's, not the app's.
- **A large guide (41): pass, and S6 at scale on the LG.** The scale fixtures (`pnpm fixtures`): the catalog of 20,000 channels, 120,000 films and 3,000 series, and the 150 MB XMLTV (672,680 programmes for 2,500 guide channels) with every time moved 38 days (`shift_xmltv.py`) so its fixed window (1 Nov ± 7 days) covers 2–16 Dec. Lablo has no "update now": the test source's last check was set 13 h back in its stored meta (`meta.js`) and Lablo relaunched, so its own 12-hour schedule refreshed it 15 s after the live screen (hiding with Home and showing again started no check within 90 s).

  | | The LG (this leg) | The 2020 Samsung (S6 `scyp`, above) | S6's limit |
  |---|---|---|---|
  | The catalog's refresh | 31 s (first request to commit) | 69.7 s | ≤ 90 s |
  | The 150 MB guide | 201 s from the request's start to commit (the mock took 36 s to send it; the 165 s first written here counts from the response's end, corrected 2026-12-12 by the side session's scale run) | 202.8 s | ≤ 4 min |
  | Cold start to the last channel's first frame, 5 launches | median 2.74 s (2.65–2.89 s) | 4.2 s (fail) | ≤ 3 s |
  | Storage with both in | 38.6 MB of a 433 MB quota | within 88 MB | |

  The cold start's other marks: `lablo:start-paint` median 757 ms (728–836), `lablo:live-ready` median 1,679 ms (1,546–1,700); with the small catalog (leg 411) the first frame came at 2.30 s. **Memory:** the JS heaps after a forced GC (CDP `Runtime.getHeapUsage` in the page and in each dedicated worker through `Target.setAutoAttach`, `heaps.mjs`): the page 2.5 MB, the two workers alive 6.45 MB and 0.49 MB, 9.4 MB in all. **The guide two days back with catch-up:** channel 757 (five days of archive, `default` catch-up, 2-hour programmes), the ninth row of its 168-channel group (the guide's rows follow the live list's group). 50 RIGHT presses from Sat 5 Dec to now: each press's first frame in a median 16 ms, p90 19, max 27; then 25 LEFT presses to Mon 7 Dec 12:00: median 16 ms, p90 20, max 22 (limit 150); the details settle about 207 ms after each key; archive marks drawn on the catch-up rows. **Holding LEFT there** at 20 a second from Mon 7 Dec to Fri 4 Dec 19:30: 39 of 40 keydowns reached the page and each moved the focus; key to move median 44 ms, p90 69, max 133; frames median 17 ms, max 150 (4 over 100 ms) while the guide read Fri 4 Dec in the background (its cells drawn as 30-minute placeholders until the day was read).
- **Afterwards:** the small catalog put back the same way (15:10: 12 channels, 6 films, 2 series, the guide's generation 7).
- **The TV's own network cut (42): not doable unattended.** Dev Mode can't change the TV's settings, the PC can only cut the provider (leg 411 did, and passed), and a Wi-Fi cut made on the TV itself would also cut the only link to it (SSH and the inspector) with no way back without a person at the TV. It stays open for a check with someone at the TV.
- **Soak on the fixed mock (42): 38 minutes, no stall at all; the 8 h soak stays open.** Live `101.ts` on the mock with leg 420's `livePacer`, 15:12–15:50: not one `waiting` event (the media-event recorder, `21L-tools/evrec.js`), the video's clock at 2,277 s after 2,277 s of wall time, `navigationStart` the same throughout (no page restart), the JS heaps after a forced GC flat (the page 2.31 → 2.37 MB, the two workers 0.70 and 0.49 MB both times). On the old mock the same play stalled 9 s first at 100 s, then every 4.5–5 min (leg 411): the pacing fix holds on the TV. Claude Code's low-memory reaper stopped this leg's background jobs at minute 12 (the soak runner, the mock's log pipe, the inspector's shell); the mock and inspector processes lived on, so the TV kept playing and the last 26 minutes come from the recorder, read in the foreground at the end. The soak was not started again (the standing rule after a reap). Storage read 61.9 MB right after the large catalog went out and 33.1 MB 37 minutes later (4.1 MB before it came in): the store frees the old generations as it compacts.
- **Left on the TV:** Lablo closed (`ares-launch --close`) at 15:50, with the small catalog and guide as before the leg; the test source still points at this PC's mock (192.168.1.x:8080), which is stopped.

## From the LG TV (2026-12-10, leg 430): production

Relay leg 430, at Omar's word of 2026-12-10 ~04:30 Cairo ("Tv is on."): the LG's first checks as a **production client**. The TV at 192.168.1.x, this PC at 192.168.1.x; driven through `ares-inspect` with nobody at the TV, Lablo muted after each launch. The "phone" is Chromium on this PC (Playwright), on the real pages at `https://lablo.net`. Scripts in the gitignored `artifacts/430-tools/`.

- **The install: store build 1.1.0 of main `cbaab20`** (PR #425, the relay on `relay.lablo.net`), `pnpm build:tv --platform webos --target app`, then `pnpm device install webos tv` in place over leg 424's `4b2f7b1` (data kept: the test source and its catalog were there after). Launched 04:27:32, muted 11 s later (the player sat on "Connecting…" with the mock stopped, so no sound). **The signed config: `fresh`**, issued 2026-12-09 19:45 UTC: the store build trusts production keys only, so it was read from `https://lablo.net` and verified. The build's only addresses are `https://lablo.net` and `https://relay.lablo.net`.
- **Step 34's TV check, a phone sends an M3U file: pass.** Settings › Sources › "Add from your phone": the TV asked production for a code and showed `lablo.net/p`. Its QR, read from the page (the SVG path decoded with jsQR), is `https://lablo.net/p#c=<the code on show>&k=<the TV's key>`. The phone opened it (the form 4.2 s after the start, the page load included), picked a 6.4 KB playlist (the mock's own `m3u_plus`: 12 channels, 6 films, 7 series, all at 192.168.1.x:8080), named it "Phone test" and pressed Send:

  | After Send | The phone | Requests |
  |---|---|---|
  | 0.4 s | | `POST lablo.net/v1/pair/<code>/upload-url` 200 |
  | 1.0 s | | `PUT <account>.r2.cloudflarestorage.com/lablo-pair/pair/<id>/<id>` (2xx: the page posts the payload only after one; Playwright marks it `ERR_ABORTED` because nothing reads its body) |
  | 1.1 s | | `POST lablo.net/v1/pair/<code>/payload` 200 |
  | 1.3 s | "sent" | |
  | 3.2 s | "received" | the TV fetched the file from R2 and opened it |
  | 5.2 s | "ok": "Your TV is loading the source now." | |

  The TV: "You're all set. Phone test is ready. 12 channels, 6 films, 7 series", then the adult lock's "Set a PIN / Later"; the profile keeps `{ id: 's2', type: 'm3u-file', name: 'Phone test' }`. No page error on the phone. "Phone test" stays on the TV (Omar can delete it in Settings › Sources).
- **The phone remote over `relay.lablo.net`: pass, with one 17 s gap.** Settings › Phone remote showed `lablo.net/r` and a code; the phone opened the screen's link (`https://lablo.net/r#r=…&k=…`) and read "Your phone is connected to your TV". Each press timed from the phone's click to the TV's focus move (the TV's rAF loop on `focusPath()`, the clocks aligned by the fastest of 15 CDP evals, ±24 ms), and to the TV's answer on the phone:

  | Batch | Presses | Press → the TV's focus moves | Press → the TV's answer on the phone |
  |---|---|---|---|
  | 2 | 24 arrows on Settings | 24 of 24: median 91 ms, max 111 | median 181 ms, max 225 |
  | 3 | 22 (OK, arrows on the remote screen, then Settings) | 22 of 22: median 92 ms, max 101 | median 180 ms, max 186 |
  | 1 | 26 | the first 4: 80–129 ms; then none for 17 s | the first 4: 184–268 ms |

  Over the LAN relay (leg 390) the same move took a median 40 ms: Cloudflare's round trip (colo MXP from this PC) adds about 50 ms. **Batch 1's gap:** from its 5th press (OK) the phone kept sending (its link said `up`) and nothing came back; about 17 s later the pad went disabled, about 17 s after that it worked again in the same session (the answers back, BACK moved the TV). That fits a socket gone quiet without a close: the next heartbeat (every 30 s), its 10 s pong wait, then the reconnect's waits (1, 2, 4, 8 s). Which side's socket went quiet is unknown. It did not happen again in the 46 presses after, nor in the four helper sessions below.
- **79f, a helper editing the LG through production: pass, but not from a phone network.** The connected phone asked to stay as "Test helper"; the TV asked "Keep Test helper as a helper?" 276 ms later; "Allow" (OK on the TV) and the phone read "This phone now helps your TV" 204 ms later; `/h` listed "LG TV". On `/h`, over four sessions:
  - **Connect:** the phone connected in 1.4–2.4 s; the TV's mark "Test helper is connected" came with it.
  - **A new list** "Helper test": in the TV's profile 169 ms after Save. **Deleted** from the phone: gone 139 ms after "Delete".
  - **Larger text on:** on the TV in 151–188 ms (5 times). **Off:** 139–184 ms 5 times of 6. **Once the off never arrived**: clicked 1.5 s after an on that had landed, it hadn't reached the TV 20 s later, and the phone gave no sign. Three more on-and-off pairs at the same pace all landed. Cause unknown; the TV was put back to normal text from the phone.
  - **Disconnect:** the TV's mark gone in 114–137 ms.
  - **Removal:** Settings › Trusted phones › "Test helper" › Remove; then the phone's Connect read "Couldn't connect to LG TV. Lablo isn't open on that TV" after about 2.4 s. The TV doesn't answer a removed phone, so the phone can't tell removal from a closed app.
  - **The network:** the phone's requests went only to `lablo.net` (to be kept: 11) and `relay.lablo.net` (2 for each session): nothing to the home network, so a phone network changes only the round trip. Not run: a real phone on mobile data, "Allow" with the parental PIN (this TV has none), and a source added through `/h` (it would put a third test source on Omar's TV; the e2e of 79e2 covers it).

## From the LG TV (2026-12-10, legs 434-441): the 8 h soak, lost to the TV's standby

- **Started 09:55:45 Cairo** (leg 434) on the store build of `cbaab20`: live `101.ts` from the fixed mock, muted, with the media-event recorder; readings every 60 min (`artifacts/434-tools/readings.log`).
- **Hour 1: pass.** Same `navigationStart`, one 5 s stall (during a mutation run's builds on the PC), heaps after GC flat: the page 1.99 → 2.02 MB, the workers 0.47 and 0.69 MB.
- **Hours 2-4: the TV silent** (no ping, the inspector refused) from between 10:56 and 11:56: most likely the LG's own standby. Leg 441 stopped the reader and the mock at 13:58. Lablo couldn't be closed, because the TV didn't answer.
- **The 8 h soak stays open (step 42).** It needs a TV that stays awake for 8 hours. Dev Mode can't change the LG's standby settings.

## From a second Samsung TV (2026-12-12, a side session in Omar's tab)

- **The TV:** Samsung UA55BU8000UXEG (2022), **Tizen 6.5**, UA `Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36` (**Chromium 85**, no `Chrome/` token), `deviceMemory` 2, 4 cores, 1920x1080, armv7, the TV's locale Arabic. Omar ran the day's Samsung checks on it instead of the 32-inch ("ignore the 32 we will do on this tv"). Whether it replaces the 2020 set for good (ADR-015's floor, the every-5th-leg smoke) is not decided.
- **The build:** the store build 1.1.0 of main `534e2c7` (`pnpm build:tv --platform tizen --target app`), signed `lablo-dev` (a new distributor certificate with both TVs' DUIDs; the author certificate unchanged), `tizen install`. The mock on the PC (`forever` account), driven by `pnpm tv` from the PC, Lablo muted.
- **Install and first run in Arabic: pass.** Backup lookup → language (Arabic preselected) → disclaimer → TV-ID consent → add source → the Xtream form through our own keyboard → "كل شيء جاهز" with 12 channels, 6 films, 2 series (Arabic plurals right) → adult PIN "Later" (RTL: LEFT reached the second button). The production config `fresh` from lablo.net. The licence view said `exempt` (not looked into; likely purchases off in the production config).
- **Playback (AVPlay): pass.** Live TS, H.264 960x540 with MPEG audio, `PLAYING`, the position advancing.
- **Zaps (step 21): pass for 30.** 30 CH+ in 19 s; the last channel `PLAYING` and advancing 3 s later.
- **Cold start to the last channel (steps 21, 41): about 5.7 s, accepted by Omar** ("ignore the 3 second role for samsung", "ignore the code edit 5.7 s is accepted"). Without the inspector (a test copy of the store build recording the `lablo:` marks to localStorage, installed in place; normal launches; ms from navigation start):

  | Launch | DCL | start-paint | live-ready | resume-frame |
  |---|---|---|---|---|
  | 1 (first after the update, no code cache) | 1,458 | 3,944 | 4,456 | 8,643 |
  | 2 | 1,310 | 2,463 | 2,574 | 5,779 |
  | 3 | 1,342 | 2,553 | 2,726 | 6,020 |
  | 4 | 1,130 | 2,283 | 2,430 | 5,655 |
  | 5 | 1,083 | 2,199 | 2,306 | 5,592 |

  Under the inspector (three debug launches) the same: resume-frame 5,698–5,960 ms. **AVPlay's own part** (live TS, launch 2 of four more): open 2,732 → prepareAsync 2,962 → buffering starts 4,149 and fills its 5 s by 4,241 (the mock's burst) → prepared 5,685 → play 5,714 → first `oncurrentplaytime` 5,758. About 2.8 s is AVPlay's; the app's part is 2.4–2.8 s, of which about 1.2 s between DCL and `lablo:resume` is `showLive`'s `resumeCheck` (`itemsByKey` through the query worker, which waits for the catalogs). Offered and declined: resuming from the last channel alone instead of waiting for the catalog, and opening AVPlay while the screen draws (roughly 1 s off).
- **Update in place on Tizen 6.5: pass** (the timing copy over the store build kept the data).
- **Alert over AVPlay (68g): pass.** An Arabic alert over the playing channel; OK answered `ok`; AVPlay `PLAYING` throughout.
- **66g on AVPlay: pass.** KEY_PAUSE on live channel 6 (catch-up): `PAUSED`, "متوقف مؤقتًا", 39:11 of 45:00, "1 minute behind live", "Go to live"; KEY_PLAY: a new stream from the pause point. Seeking in the archive: LEFT x3 → 36:03 "3 minutes behind live", RIGHT x2 → 38:02 "2 minutes behind live" (Arabic dual right), each played within 2.5 s (TS or HLS not recorded). **Start over:** OK, LEFT x6 (RTL) to "ابدأ من البداية", OK: the programme from 0:03 of 45:00, "15 minutes behind live". Test-side trap: the bar hides 5 s after the last key and a `pnpm tv` call takes about 2 s, so send OK and the arrows in one `pnpm tv keys` burst (LEFT on a hidden bar on live rewinds a minute, by design).
- **69g, mute and Home: pass.** `mute(true)` → `device`, mark `1`; Home → the TV unmuted, mark cleared, AVPlay `PAUSED`; back (`was_execute`, about 0.2 s) → muted again, mark `1`, `PLAYING`. An earlier leftover state (the TV muted, mark null, so Lablo took it for the viewer's mute) came from debug relaunches killing the page without `pagehide` with `mute(true)` called right after start: probably a test artifact; worth one look at the order of `recoverTvMute` and an early mute.
- **The TV's own Wi-Fi cut (step 42), 33 s at the TV, live channel 6, an in-page recorder:** AVPlay kept `PLAYING` from its buffer for 10 s; "جارٍ إعادة الاتصال…" at +14 s; at +22 s the ladder gave up: AVPlay `NONE` and the `NET-OFFLINE` card ("لا يوجد اتصال بالإنترنت", Retry, Channels). `online` came back at +33 s, but **90 s later the card was still up: nothing retries when the network returns** (the player reads `navigator.onLine` only when it classifies a failure; there is no `online` listener). Retry → "جارٍ الاتصال…" → `PLAYING` about 2 s after the key. Proposed as step 42a (Omar's call).
- **English with Larger text (root 35 px): pass by probe.** An overflow probe (text wider or taller than its box, or off screen) on Settings, Appearance, the live list, Guide, Movies, Series and Home: only provider names ellipsised in fixed columns and tiles, and poster titles clamped to their lines. Nothing clipped without an ellipsis, nothing off screen. No screenshots on Tizen, so not seen by eye.
- **Developer Mode on 2022 firmware** (tv-setup.md 3.3): 12345 on the Apps tab did nothing; it worked from Apps → the bottom → App Settings → 12345. The first host address was stored byte-reversed (sdb refused while port 26101 was open); retyped and the TV unplugged, it worked. No "Permit to install" was needed on 6.5 either.
- **The scale run (steps 41 and 68g), 19:51–20:10, by the side session's subagent.** Kit and logs in `D:/tmp/lablo-mama/artifacts/scale-kit/` (`RUN.md`, `logs/`). Fixtures from `pnpm fixtures` (byte-identical to leg 424's), the 150 MB guide shifted +41 days; the app the store build's test copy (the start recorder), muted after each inspector launch.

  | Measure | The 55" Samsung | S6 limit | LG (leg 424) | 2020 Samsung |
  |---|---|---|---|---|
  | Catalog refresh, 20,000 / 120,000 / 3,000 (login to commit) | 80.1 s (TV clock; 80.6 s PC), with two key batches during it (the ingest yields to keys). Pass | ≤ 90 s | 31 s | 69.7 s |
  | Keys during the ingest (2 × 20 DOWN/UP) | median 8 ms, p90 14/33, max 50/49; frames max 170/133 ms. Pass | < 200 ms | – | median 62, max 129 |
  | 150 MB guide, request start to commit | 217.2 s (sent in 28.3 s; 188.9 s after the response's end). 668,536 programmes read, 634,964 kept, 7,079 of 20,000 channels, 34,748 buckets. Pass | ≤ 240 s | 201 s from the request's start | 202.8 s |
  | Cold start to the last channel's first frame (5 launches, channel 757) | median 7.09 s (6.72–7.23); start-paint 2.55, resume 3.83, live-ready 3.94; AVPlay opens 4.0–4.7 s | 3 s dropped for Samsung; 5.7 s accepted (small catalog) | 2.74 s | 4.2 s |
  | Storage with both in | 53.1 MB of a 263 MB quota (0.7 before, 26.0 after the restore) | – | 38.6 of 433 MB | within 88 MB |
  | JS heaps after GC | page 3.69 + workers 6.48 + 0.44 = 10.61 MB | – | 9.4 MB | – |
  | Search, the first query `lablo` after 3 fresh launches | 289, 265, 281 ms. **Fail** | ≤ 200 ms | – | 305 ms (fail) |
  | Search, the other queries | `sport` 148, 146, **236** ms; `لابلو` 84, `night` 76, `ki` 81, `الليل` 45 | ≤ 200 ms | – | ≤ 186 ms |
  | 68g's guide scan | `Match Day` cold 22.6 s (634,964 programmes, 500 matches), cached 22 ms; `Wild Planet` cold 22.5 s | none set | 63 / 5 ms (small guide) | – |
  | The guide: 20 LEFT presses on 757's row | key to move median 4, p90 14, max 33 ms; archive marks drawn. Pass | 150 ms | max 27 ms | – |
  | The guide: held LEFT, 30 keys at 20 a second | median 83, p90 159, max 175 ms; frames max 187 ms; reached Thu 10 Dec | – | max 133 ms | – |

  - **The cold start at scale is 7.1 s**, about 1.4 s over the 5.7 s Omar accepted with the small catalog: the resume moves from about 2.4 s (before the first paint) to about 3.8 s (after it), `resumeCheck` waiting for the big catalogs (step 41).
  - **Search's first query fails** (265–289 ms), as on the 2020 set (305 ms): step 41's open S6 failure.
  - **A removed last channel is asked for again and again:** after the catalog swap the app requested the gone channel 101 75 times in 74 s (`.ts`/`.m3u8`, a 404 each), and 100757 50 times after the restore (step 42b). `KEY_6` on the player's failure card did not change channel (step 42b checks whether that is meant).
  - **Tizen 6.5 facts:** the inspector attaches worker targets (`heaps.mjs`), `Input.dispatchKeyEvent` works (`hold.mjs`), `KEY_CYAN` opens Search, `KEY_GUIDE` the guide.
- **Not run here:** the 2 h soak with stalls (21), the 8 h soak (42), the LG and the Samsung linked (80i), Samsung Checkout on a real TV (blocked on Partner approval).
- **Omar's answers (2026-12-12 ~20:30):** the 7.1 s cold start at scale and search's first query on Samsung are accepted; the removed channel's repeated requests are to be fixed (step 42b).

## The LG's store country (step 94c1, 2026-12-12, leg 500)

- **Not asked: the LG was unreachable.** This PC was on another network (192.168.4.x, where only the 55" Samsung answered); no LG on 9922 or 3001. So the luna call (`luna://com.webos.settingsservice/getSystemSettings`, `{category: 'option', keys: ['smartServiceCountryCode2', 'smartServiceCountryCode3']}`, group `settings.query`, already in `LUNA_ACG`) is still untried.
- Until it is tried, the LG sends no store country (the spec's signs 2 and 3 only); step 94c4 tries the call again when the LG answers.
- **Step 94c4 (2026-12-12, leg 506): still unreachable** (this PC on 192.168.4.x again; 192.168.1.10:9922 closed). So 1.1 ships with `Platform.storeCountry` on Tizen only (`tizenServiceCountry`, read once); the webOS adapter has none and its check sends no `storeCountry`. Trying the call on the LG, and adding it to `platform-webos` if it answers, is a later TV check (omar-checklist has nothing to do here: Claude runs it when the PC is on the LG's network).

- **Answered on 2026-12-16 (leg 670):** the LG gives it; the next section has the answers.

## From the LG TV (2026-12-16, leg 670): the content policy, and the store country

The OLED55A1PVA (webOS 6, `sdkVersion` 6.6.0, firmware 03.60.96, Chromium 79), the store build of 1.1.0 installed over the old one. Omar's own playlist was on it, so every play was short.

- **The first build was a black screen.** With `'self'` alone for the app's own files, the TV refused `app.css` and `main.js`: webOS gives the app the origin `file://com.lablo.iptv-webos`, while its files are at `file:///media/developer/apps/usr/palm/applications/com.lablo.iptv/`. Desktop Chromium and Chromium 68 take `'self'` on a `file://` page as any `file:` address, so no test saw it. The policy now says `'self' file:` (`OWN_FILES` in `tools/build/src/content-policy.ts`), and `e2e/content-policy.spec.ts` starts both builds where `'self'` matches nothing.
- **With the fix, `refused: 0`** (`artifacts/668-tools/policy-log.mjs`, the page and its workers) after this walk: the start, "Who's watching?", a live channel, zapping by the TV's remote, the list's preview, the guide, Settings, Appearance, About, the movies' posters, a film, Search and the phone remote.

| Check | What the TV showed |
|---|---|
| The app starts, the list is there | Yes. The update kept the source, both profiles and the stored data |
| A live channel | 1280x720, then 1920x1080 after a zap, the clock running, one audio track. Not listened to: the app was muted |
| Channel logos | 9 of 9 on the screen drawn (turned on for the check, then back to Off) |
| Posters | drawn, over http and https |
| A film | a 1080p `.mkv` over http played. Another, 4 h 20 min long, stayed on "Connecting…" for about 15 s with nothing refused: that file or its server, not followed up |
| The relay | "Phone remote" showed its code and waited for a phone |
| Fonts | all four loaded |

- **About shows the version and the TV ID, not the model.** The runbook said the model; corrected.
- **"Send a report to support" sends at once** when its row is pressed: one report left this TV during the check.
- **The store country answers.** `luna://com.webos.settingsservice/getSystemSettings`, category `option`, under `settings.query`:

| Key | Answer |
|---|---|
| `smartServiceCountryCode2` | `EG` |
| `smartServiceCountryCode3` | `EGY` |
| `country` (the broadcast setting) | `TUN` |
| `countryRegion`, and a key that doesn't exist | `Access denied` |

- So `platform-webos` has `storeCountry` now, from the first key. A key the TV doesn't know fails the whole call, so it is asked alone.
- **The licence pages could not be opened:** the production config has no licence rule until the sale opens, so this TV is `exempt` and Settings has no "Licence" row.

## Android: the shell's probe on the emulator (step 100c, 2026-12-18, leg 672)

The proof shell (`platforms/android/`, one activity, a WebView over a video surface) opened its probe page (`app/src/main/assets/probe/`) on the **Android TV API 28 emulator** (x86, 1920 × 1080 at density 320, so 960 × 540 dp). Its WebView is **66.0.3359.158** (`com.google.android.webview`): the oldest engine PLAN-3 targets, so the emulator stands for Android 9. Every result in the first table is a `PROBE` line the shell copies from the console to logcat; the Lab's spikes follow it.

| Question (PLAN-3 100c) | Answer on WebView 66 |
|---|---|
| Does a **Blob worker's** request reach the native interceptor? | **Yes.** `fetch` and a synchronous `XMLHttpRequest` from a Blob-URL worker to `https://appassets.androidplatform.net/net/?u=…` both came back with the native route's body. |
| Can a **304** pass? | **Not as a status:** Android refuses it (`statusCode can't be in the [300, 399] range`). **As a header, yes:** 200 with `X-Lablo-Status: 304` and an empty body reaches the page and the worker. Real answers keep their status in `X-Lablo-Status` too. |
| IndexedDB in a Blob worker | **Yes** (open, write, read back). |
| A 1920-wide page on a 960-wide screen | **Yes:** with `<meta name="viewport" content="width=1920">`, `useWideViewPort` and `loadWithOverviewMode`, the page is 1920 × 1080 at `devicePixelRatio` 2. |
| Secure context | **Yes:** pages under `https://appassets.androidplatform.net/assets/` have `isSecureContext` and `crypto.subtle`. |
| The network route to a real server | **Yes:** the mock provider on the PC through `adb reverse tcp:8080 tcp:8080`, from the page and from the worker. |
| Start time | The page's script ran 0.63–0.75 s after the activity's `onCreate`; `am start` reported 0.63 s. |
| The remote's keys | The page gets `keydown` with a proper `key` for the arrows, OK and Enter, play/pause, fast-forward, Channel Up/Down, the four colour keys (`ColorF0Red`…`ColorF3Blue`), digits, Info, captions (`ClosedCaptionToggle`) and audio track (`MediaAudioTrack`). **`keyCode` is 0** for the colour keys, Info, captions and audio track, and Channel Up/Down arrive as **33/34, the same codes as PageUp/PageDown**, so 101c maps by `key`. `code` is always empty. Volume and Guide never reach the app; Menu reaches native code but not the page. |
| Video visible through the page | **Yes, with a real decoder** (leg 673). The shell's `--ez play true` plays an MP4 with `MediaPlayer` into the view under the WebView: in the probe page's clear hole the picture shows and moves between two screenshots a second apart, while the page's opaque panel covers it. A **`SurfaceView`** (the window punches a hole for it) and a **`TextureView`** both work, under the host GPU (`-gpu host`, headless) and under software GL (`-gpu swiftshader_indirect`, as in CI). Leg 672's black and its crash came from the test's own painting: the API 28 image's gralloc crashes on a CPU-locked surface (`lockCanvas`, SIGSEGV in `gralloc_lock` → `QemuPipeStream::allocBuffer`), now and then under the host GPU too. **Decision for 101e:** Media3 renders into a `SurfaceView` under the transparent WebView (cheaper than a TextureView, and the one that can take HDR and tunnelled playback); the page keeps its player screen clear where the picture is. |
| The API 36 phone emulator | **Not run here:** it needs 7.2 GB free for its data partition and D: has 6.2 GB (the plan keeps everything off C:). Omar's checklist question (Android item, point 7) went unanswered, so the default holds: the phone half runs only in CI, from step 101b. |
| The emulator never reaches lablo.net | **Yes** (leg 673). `pnpm android:dns serve` (`tools/engines/src/dns-guard.ts`) answers NXDOMAIN for `lablo.net` and every name under it and passes other names to the machine's resolver; the emulator starts with `-dns-server 127.0.0.1`. `pnpm android:dns check emulator-5554 --control example.com`: `lablo.net`, `relay.lablo.net` and a made-up `android-check.lablo.net` are "unknown host" on the device and `example.com` resolves. On the same emulator booted without the guard, the check failed (`lablo.net` and `relay.lablo.net` resolved). The WebView and native code both ask the system's resolver, so one guard covers the page, its workers and the native route. |

### The Lablo Lab in the shell (leg 673)

The webOS Lab bundle (`dist/tv-lab/webos`, lab 1.1.0) copied into the shell's `assets/web/`, its server `http://127.0.0.1:8080` (the mock provider on the PC through `adb reverse`), on the API 28 TV emulator behind the DNS guard. "Run all" took 38 s: 18 pass, 8 fail, 19 info, 24 skip (session `webos-unknown-20261218-184413-6mgd`). The webOS bundle has no Android adapter yet, so device facts come out as "webos, unknown"; what matters is the engine and the page's origin.

| Spike | Result on WebView 66 in the shell |
|---|---|
| **S0** device | Chromium 66, 4 cores, `deviceMemory` 2 GB (so the webOS bundle picked the `low` tier; Android always takes `full`, PLAN-3 101c), UTC. The page was **981 × 552 CSS px**: the webOS page has no `<meta name="viewport" content="width=1920">`, which the probe page had (1920 × 1080). **101a's Android page needs that tag.** |
| **S1** runtime | **pass** 10/10: boot 1.09 s from navigation; the bundle's polyfills (`Object.fromEntries`, `Array.prototype.flat`, `globalThis`, `queueMicrotask`) work; Preact; the Blob worker in 61 ms; streamed fetch in the page and in the worker (660 KB, 11 chunks); IndexedDB, 10,000 items written from a worker in 1.3 s. Missing, as on Chromium 68: `DecompressionStream`, `structuredClone`, `Intl.RelativeTimeFormat`. |
| **S2** storage | **pass** 4/4: `storage.estimate` quota 330 MB on the emulator, 200 MB written at 53.6 MB/s and deleted. |
| **S3** device IDs | **fail**, expected: the webOS bundle asks for the LG's `LGUDID`. 101c's bridge gives Android's own ID. |
| **S7** network | **3 of 6:** CORS-enabled XHR and fetch, and redirects with CORS, pass; **no-CORS XHR, fetch and redirect fail**, as in a desktop browser. On the TVs all six pass (their packaged pages skip CORS); the shell's page is an https origin (`https://appassets.androidplatform.net`), so CORS applies. This confirms the design: a provider's lists, guides and pictures go through the native route `/net/?u=` (101d), never fetched by the page itself. |
| **S10** keys | Run alone from its row, keys sent by `adb shell input keyevent`. The webOS bundle's key table recognised the arrows, OK, CH+/CH− (33/34), and the digits; **it missed play/pause, stop, forward, rewind, the four colours, Info, Guide, audio track and subtitles** (Android sends `keyCode` 0 or other codes; the probe above has each key's `key`), and **Back closed the app** (native `onBackPressed`), so S10's record never reached the collector. 101c: an Android key table by `key`, and Back into the page. Volume keys stay with the system. |
| Also seen | S9 fonts, Arabic shaping and bidi pass. The `<video>` battery (S5): HLS and redirects play; TS, HEVC 4K, audio tracks and subtitles don't. Not a concern: Android plays through Media3 (101e), not `<video>`. S6 (the data engine on the mock's 25 items): ingest 209 ms, guide 974 ms, cold start 1.06 s. |

## Still to run (step 16, closed in step 60)

Step 16 closed on 2026-11-28 (relay step 60, leg 173). Samsung starts at 2020 since [ADR-015](../adr/ADR-015-samsung-minimum-tizen55.md), so the 2018 set and the Remote Test Lab are no longer needed. Each row below is **run**, **moved** to the step that now owns it, or **not needed**.

| What | Where | Status (2026-11-28) |
|---|---|---|
| S10 keys, Magic Remote pointer, the TV keyboard (en and ar) | LG TV | **Moved to step 86's TV checks.** Partly covered: leg 171 drove the keys the player uses (100 zaps, BACK, OK, the arrows) through the inspector; our own keyboard (step 40e) replaced the TV's for typing, in English and Arabic; the pointer was built in step 11b. The S10 key tester, the pointer and the keyboard by hand still need a person at the TV |
| S11 reading by ear (focus and `aria-live`), lifecycle (Home and back) | LG TV | **Reading by ear: moved to step 86's TV checks**, on an LG that offers Audio Guidance (Omar's OLED55A1PVA doesn't; Tizen's Voice Guide read focus and `aria-live`, 2026-11-25). **Lifecycle: moved to step 42** |
| S5 suspend (Home while playing) and the 60-minute soak | LG TV | **The soak: run** ("From the LG TV (2026-11-27)": 86 minutes with 60 outages, each stall ended 1.0–1.2 s after the stream came back). **Suspend: moved to step 42**, with the lifecycle |
| S6 at scale (200k items, the 150 MB guide) | LG TV, ~~then the 2018 Samsung~~ | **The 2020 Samsung: run** (above; search's first query and the cold start failed, step 41). **The 2018 Samsung: not needed** (ADR-015). **The LG at scale: run in step 41** (leg 424, "From the LG TV (2026-12-09, leg 424)": all pass, the cold start at 2.74 s) |
| Step 21's soak with stalls that reach the app's watchdog | the Samsung (the LG: run) | **Moved to step 21** (its Samsung half: the 2 h soak on today's main). The 39s7 runs on 2026-11-26 passed (8 TS outages, the picture back about 1 s after each) |
| S2 across a **store** update | LG and Samsung | **Moved to step 42** (update in place: the Samsung passed by developer install on 2026-11-26, the LG on 2026-11-04) and to the release checklist for the first real store update |
| Everything on Samsung: S0–S11 with S4 and S8 on AVPlay | ~~Remote Test Lab (2019–2026) and the used 2018 set~~ | **The 2020 Samsung: run** (above). **The 2018 set and the Remote Test Lab: not needed** (ADR-015). 2021+ Samsung sets: the closed beta (step 46) and Samsung's Beta Test |
| A low-end 2020 LG (webOS 5, ~1.5 GB) | none owned | **Stays with step 41.** ADR-015 keeps the `low` tier as a seam with no supported TV in it; a lighter tier comes back only if a measured TV fails a tier-gated check |
