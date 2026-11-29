# RELAY: Lablo IPTV v1 to store submission

**Objective:** build Lablo IPTV v1 for Samsung Tizen and LG webOS as approved in [docs/PLAN.md](docs/PLAN.md), up to the first store submissions (LG in the US and GCC, Samsung in the US).
**Source:** the planning conversation of 2026-11-01 (leg 0). Plan: [docs/PLAN.md](docs/PLAN.md) (it wins on conflicts). Detailed design: [docs/architecture.md](docs/architecture.md). Research: [docs/research/](docs/research/). Session breakdown follows architecture.md section 6, plus the v1 additions in PLAN.md section 4.

This file replaces the `ROADMAP.md` that PLAN.md mentions: these steps are the per-session checklist.

**Extended on 2026-11-28 (phase 2):** the first store build also carries 14 new features and a paid licence. [docs/PLAN-2.md](docs/PLAN-2.md) holds the plan; it wins over PLAN.md where they differ. Its steps are phases 11–19 below (steps 60–86), taken in order after the open v1 steps that need no TV or Omar.

## Definition of done (global DoD applied to Lablo)
1. **Tests and build:** `pnpm verify` is green (lint incl. boundaries, typecheck, tests, both TV builds, ES2016 syntax gate, bundle budgets; each part counts once it exists).
2. **PR and CI:** a PR to `main` on private repo `Omarmarei/Lablo` with green CI, merged with a merge commit (not squash, so the long-lived `relay/<run>` branch stays mergeable).
   - **Standing approval from Omar (2026-11-01):** the relay merges its own PRs (about one per phase) once CI is green, and lists the 3 riskiest changes in that leg's handover. Production deploys and migrations still need his word. Step 1 copies this rule into CLAUDE.md.
3. **Migrations:** N/A until step 29. After that, Neon production migrations are applied and the schema is checked with a query. Each one is `[needs Omar]`.
4. **Deploy:**
   - **Backend (Vercel):** each production deploy is `[needs Omar]`; verify the live endpoint afterwards.
   - **TV app:** the "deploy" is a store submission (`[needs Omar]`). Before that, check the change installed on a real TV once the test TVs exist.
5. **Handover** last.

UI steps also end with a short "press these keys" checklist that Omar can run in the desktop browser (`pnpm dev`) or on a TV.

**TVs, autonomous and muted** (Omar, 2026-11-28 01:43, in leg 171's tab: "Proceed autonomous don't ask me to do anything in tv. Mute tv sound."; memory iptv-tv-autonomous-muted):
- Never ask Omar to act at a TV (turn it on, accept a prompt, change a setting, disable standby). A leg uses a TV only when it answers by itself (`tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`); otherwise the TV check stays open and the leg goes on. A TV alone is never a needs-you: TV items go in the handover's "Checks for Omar".
- After every launch or relaunch of Lablo on the LG, mute it: `pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"` (gitignored; check the answer says "muted"). The TV's own mute is out of reach.
- No Wake-on-LAN at night without his word.

**Phase 2: Omar's decisions** (2026-11-28, the planning session after leg 172; detail and reasons in docs/PLAN-2.md §2):
1. **A paid app with no free tier.**
   - Each TV gets the full app for 6 weeks from its own install, with a countdown from day 1. Then the app locks.
   - After the lock, Settings, Check the connection, Send a report, Help, Backup, About and Licence stay open.
   - The trial length is a config value.
2. **The licence:** 5 TVs, transferable, 14-day refund. Two one-time products priced per country: a 1-year pass and lifetime. No auto-renew.
3. **Purchase is in the launch build.** The lock is switched per store and country by the signed config. Where it is switched on late, TVs get 6 weeks from that day.
4. **Closed-beta testers get a free lifetime licence** (vouchers).
5. **Samsung minimum: 2020** (Tizen 5.5). 2018–2019 Samsung sets are dropped (ADR-015, step 60).
6. **Retarget the build to Chromium 68 first** (step 61).
   - Omar's word for the CLAUDE.md change is his choice of this option in the planning session.
7. **"These TVs are mine" is a Lablo code, with no email.**
8. **All 14 features are in the first store build;** no Ramadan deadline.
9. **Names** (Omar, later the same day):
   - **v1** is the app as it stands: git tag `v1` at `daa8d58`. Never move or delete the tag.
   - A built copy is kept ready at `D:/Claude Code PlayGround/Lablo-v1/` (`Lablo.wgt` signed with `lablo-dev`, the LG `.ipk`, a README with the install commands).
   - **What phase 2 builds is Lablo 1.1;** its store build is version 1.1.0.
   - When Omar asks for v1: install from that folder, or rebuild from the tag (its README).

Not planned: faster zapping, multiview, USB recording, new platforms, B2B, DRM, white-label.

## Steps

*(Slimmed in leg 159, 2026-11-25: the detail of finished steps and the older progress rows moved verbatim to [docs/relay-archive.md](docs/relay-archive.md), keyed by step id.)*

### Phase 0: Foundations
- [x] 0. Research, plan, architecture docs (leg 0). Commit `4581e54`. Commits: `4581e54`. Detail: docs/relay-archive.md, "Step 0".
- [x] 1. **Workspace scaffold (architecture.md 0.1).** PR #1. Commits: `2415c0e`. Detail: docs/relay-archive.md, "Step 1".
- [x] 2. **TV build pipeline and hello app (0.2).** Commits: `18d2b3a`. Detail: docs/relay-archive.md, "Step 2".
- [x] 2b. **Old-engine test harness (the main substitute for missing TVs).** Commits: `e632376`. Detail: docs/relay-archive.md, "Step 2b".

### Phase 2: Mock provider and fixtures (hardware-independent, done before the lab work)
- [x] 3. **`apps/mock-provider` (2.1).** Commits: `8977442`. Detail: docs/relay-archive.md, "Step 3".
- [x] 4. **Legal media set and scale fixtures (2.2).** Detail: docs/relay-archive.md, "Step 4".

### Phase 3: Data engine
- [x] 5. **core, part 1 (3.1).** Detail: docs/relay-archive.md, "Step 5".
- [x] 6. **core, part 2 (3.2).** Detail: docs/relay-archive.md, "Step 6".
- [x] 7. **data, part 1 (3.3).** Detail: docs/relay-archive.md, "Step 7".
- [x] 8. **data, part 2 (3.4).** Detail: docs/relay-archive.md, "Step 8".
- [x] 8b. **App wiring and the data workers on real old engines (rest of 3.4).** Detail: docs/relay-archive.md, "Step 8b".
- [x] 9. **EPG (3.5), core part.** Detail: docs/relay-archive.md, "Step 9".
- [x] 9b. **EPG (rest of 3.5): storage, refresh and the app.** Detail: docs/relay-archive.md, "Step 9b".
- [x] 9c. **Short-EPG fallback (rest of 3.5).** Detail: docs/relay-archive.md, "Step 9c".

**Main bundle budget (decide before step 11).** The TV build inlines every worker into `main.js`, and the 500 KB main budget counts them. With the EPG worker and the short EPG, main was 459.1 KB (step 9c); with the focus engine it is 470.3 KB (step 10), so the rest of the UI (design system, i18n, screens) has only about 30 KB. Options for Omar when that runs out:
1. count inlined workers against their own 150 KB budgets only, and keep the 500 KB for the main thread's own code (recommended: a worker string is not parsed as code until the worker starts);
2. ship the workers as separate files in the package (needs spike S1 to show `file://` workers on the TVs);
3. raise the main budget.

**Decided by Omar on 2026-11-03 (in leg 15's tab): option 1.**
- Each inlined worker counts only against its own 150 KB budget.
- The 500 KB main budget covers the main thread's own code: about 103 KB today, that is main.js minus the four worker strings.
- He also authorised the matching edit to the CLAUDE.md `build:tv` row.
- Applied in leg 16 (`tools/build`, the first commit of the step-11 PR): workers go into main.js as placeholders and their code replaces them after terser, so the build knows the inlined bytes exactly.
  - The build prints `main.js (tizen): 102.2 KB own code of 500.0 KB (20%), plus 368.1 KB of inlined workers` (webos 100.8 KB); the files stay 470.3 and 468.9 KB.
  - The workers' own 150 KB checks are unchanged. ADR-003, CLAUDE.md's `build:tv` row and runbook tv-build.md say so.

### Phase 4: UI shell
- [x] 10. **Focus engine (4.1).** Detail: docs/relay-archive.md, "Step 10".
- [x] 11. **Design system (4.2).** Detail: docs/relay-archive.md, "Step 11".
- [x] 11a. **Design system foundations: the main budget, the CSS pipeline, tokens and fonts.** Detail: docs/relay-archive.md, "Step 11a".
- [x] 11b. **Design system: components, virtual list, pseudo-locale, screenshots (rest of 4.2).** Detail: docs/relay-archive.md, "Step 11b".
- [x] 11c. **The gallery on the old engines (rest of 4.2).** Detail: docs/relay-archive.md, "Step 11c".
- [x] 12. **i18n (4.3).** Detail: docs/relay-archive.md, "Step 12".
- [x] 12a. **i18n runtime, catalogs and formats.** Detail: docs/relay-archive.md, "Step 12a".
- [x] 12b. **i18n: the lint, the language switch, the old engines (rest of 4.3).** Detail: docs/relay-archive.md, "Step 12b".
- [x] 13. **Onboarding (4.4).** Detail: docs/relay-archive.md, "Step 13".
- [x] 13a. **Onboarding: the flow, the screens and TV text input, on a fake loader.** Detail: docs/relay-archive.md, "Step 13a".
- [x] 13b. **Onboarding: validation and load progress against the mock provider (rest of 4.4).** Detail: docs/relay-archive.md, "Step 13b".
- [x] 13c. **Onboarding on Chromium 53/56/68 (the old-engine harness).** Detail: docs/relay-archive.md, "Step 13c".
- [x] 14. **Live browse screen (4.5).** Detail: docs/relay-archive.md, "Step 14".
- [x] 14a. **The live screen: category rail, virtual channel list, now/next.** Detail: docs/relay-archive.md, "Step 14a".
- [x] 14b. **`RemoteDriver`, the throttled and low-tier runs.** Detail: docs/relay-archive.md, "Step 14b".
- [x] 14c. **The live screen on the old engines.** Detail: docs/relay-archive.md, "Step 14c".

### Hardware lab
Omar has **one LG TV and no Samsung TV** (2026-11-01). Testing relies on several layers:
1. The old-engine harness (step 2b).
2. The Tizen TV Emulator/Simulator and the webOS Emulator/Simulator, for APIs, lifecycle and keys only (no real media).
3. Omar's LG TV, for real webOS media.
4. A Samsung real-device option that Omar chooses at step 16.

- [x] 15. **Lablo Lab build and test strategy without TVs (1.2 + 1.3).** Detail: docs/relay-archive.md, "Step 15".
- [x] 15a. **The Lablo Lab build and the runtime spikes (S0–S3, S7).** Detail: docs/relay-archive.md, "Step 15a".
- [x] 15b. **The scale spike (S6).** Detail: docs/relay-archive.md, "Step 15b".
- [x] 15b2. **The Arabic and lifecycle spikes (S9, S11).** Detail: docs/relay-archive.md, "Step 15b2".
- [x] 15b3. **The input spike (S10).** Detail: docs/relay-archive.md, "Step 15b3".
- [x] 15c. **The `<video>` battery (S5).** Detail: docs/relay-archive.md, "Step 15c".
- [x] 15c2. **The AVPlay batteries (S4, S8) and S5's luna route.** Detail: docs/relay-archive.md, "Step 15c2".
- [x] 15d. **The docs (research).** Detail: docs/relay-archive.md, "Step 15d".
- [x] 15e. **The lab in an emulator.** Detail: docs/relay-archive.md, "Step 15e".
- [x] 16. **[needs Omar] Run the spikes on the available hardware.** **Closed in step 60 (leg 173, 2026-11-28):** results.md's "Still to run" marks each row run, moved (to 21, 41, 42 or 86's TV checks) or not needed (ADR-015: no 2018 Samsung, no Remote Test Lab).
  - **Omar:**
    - tell the relay the LG TV's model and year (which webOS version)
    - put it in Developer Mode on the LAN
    - pick the Samsung option (`docs/testing-without-tvs.md`; recommended: the free Remote Test Lab TVs for 2019–2026 plus one used 2018 set, and a tunnel or a VPS as the lab server the remote TVs can reach)
    - create the Samsung certificate (runbook)
  - **Claude:** runs the lab on the LG TV, the emulators and the chosen Samsung route. Then it writes `docs/spikes/results.md` and ADRs, and **re-orders or edits the remaining steps here** to match the results.
  - **Decided by Omar (2026-11-04, leg 34):**
    - Samsung: the Remote Test Lab now, plus one used 2018 set (he buys it);
    - the lab server for the RTL TVs: a tunnel from this PC during a session;
    - the LG TV: he follows tv-setup.md 2.2 (step-by-step list given in leg 34), pairs it with `ares-novacom --getkey` in his own terminal, and sends the model and IP.
  - **Gaps:** if the LG TV is 2020 or newer, no 2018 low-end LG exists to test S6, so decide between buying one or raising the LG minimum year.
    - **Decided by Omar (2026-11-04, leg 34): raise the LG minimum to 2020 (webOS 5+, Chromium 68+).** Samsung keeps 2018 (Tizen 4, Chromium 56). Step 16a writes the ADR.
  - **Leg 34: the LG TV is paired and ran the lab.**
    - **The TV:** `OLED55A1PVA` (2021 A1 OLED), webOS 6 (`sdkVersion` 6.5.3), firmware 03.53.45, Chromium 79, 2 GB, 4 cores. Device `tv`, at 192.168.1.x; the key is in `%USERPROFILE%\.ssh\tv_webos`.
    - **Signing in:** Developer Mode needed a second LG account with an email and a password (Google sign-in is refused; tv-setup.md 2.2).
    - **First run** (session `webos-OLED55A1PVA-20261104-113731-h2rj`, run at launch, 75 s): 70 records; 26 pass, 2 fail, 19 info, 21 skip.
      - S1 10/10: the 10,000-item bulk write takes 4.8 s.
      - S2: a 433 MB quota; 200 MB written in 36 s.
      - S3: the LGUDID answers.
      - S7: 6/6.
      - S9: 4/4. `Intl` gives Arabic-Indic digits for ar-SA (Hijri) and ar-AE.
      - **S5 on the TV:**
        - TS 1.8 s, HLS 1.7 s, the 302 chain 1.1 s, 4K HEVC 1.6 s;
        - 5 of 5 audio tracks listed, the switch 154 ms;
        - AC3 and E-AC3 play;
        - **in-band subtitles: no text track** (fail).
      - **S11 `speech` fails:** "Audio Guidance is off (8101)" (the TTS service exists).
      - S6 (the small catalog): cold start 681 ms.
    - **Found: the webOS model year is wrong.** `PalmSystem.deviceInfo.platformVersion` is the firmware (`03.53.45`), so `webosModelYear` read 2017 and the tier `low`. LG's webOSTV.js reference: `version` is the TV's software version, and `sdkVersion` is "the webOS TV SDK version". Fixed in 16a.
    - **Not run yet:** S10 by hand (keys, pointer, keyboard), S11 by ear, S5's suspend and soak (Omar at the TV), S6 at scale (no person needed: the scale fixtures and a launch), and all of Samsung (the RTL with the Samsung account, certificate and tunnel; the used 2018 set).
    - **Done in leg 35 without a person at the TV:** S2 across an update (lab 0.1.0 → 0.1.1 installed over it: localStorage and IndexedDB both kept their markers) and S3 across an uninstall and reinstall (the same LGUDID hash). See `docs/spikes/results.md`.
  - **Order (Omar, leg 34):** 16a next, then step 17 onward while the rest of 16 waits for Omar. Legs skip step 16 until Omar says the Samsung route is ready or he has time at the TV.
  - **Done when:** results.md has a row per spike per device. Spikes that couldn't be run are listed with the plan to cover them.
  - **2026-11-28 (Omar, phase 2):** Samsung 2018–2019 is dropped, so no 2018 set and no Remote Test Lab route is needed. Step 60 closes this step: results.md's "Still to run" lists each spike as run, moved to step 21, 41 or 42, or no longer needed.
- [x] 16a. **The webOS model year, the LG minimum, and the first results.** Detail: docs/relay-archive.md, "Step 16a".

### Phase 5: Player and live TV
- [x] 17. **PlayerController (5.1).** Detail: docs/relay-archive.md, "Step 17".
- [x] 18. **Html5Engine (5.2).** Detail: docs/relay-archive.md, "Step 18".
- [x] 19. **AvplayEngine (5.3).** Detail: docs/relay-archive.md, "Step 19".
- [x] 19b. **[needs Omar] AvplayEngine on a Samsung TV (split out of 19 in leg 38).** PR #171. Commits: `8932057`. Detail: docs/relay-archive.md, "Step 19b".
- [x] 20. **Player UI (5.4).** Detail: docs/relay-archive.md, "Step 20".
- [x] 20a. **The player in the app: live playback, zapping and the error cards.** PR #38. Commits: `aa299fb`. Detail: docs/relay-archive.md, "Step 20a".
- [x] 20b. **Tracks and subtitles.** Detail: docs/relay-archive.md, "Step 20b".
- [x] 20b1. **The track menu and the language preferences.** PR #39. Commits: `853bdfb`, `363a7cf`. Detail: docs/relay-archive.md, "Step 20b1".
- [x] 20b2. **The subtitle overlay.** Detail: docs/relay-archive.md, "Step 20b2".
- [x] 20b2a. **The subtitle parser.** Detail: docs/relay-archive.md, "Step 20b2a".
- [x] 20b2b. **The overlay and its feeds.** Detail: docs/relay-archive.md, "Step 20b2b".
- [x] 20c. **Player UI, the rest.** Detail: docs/relay-archive.md, "Step 20c".
- [x] 20c1. **The profile's player memory and start-on-last-channel.** Detail: docs/relay-archive.md, "Step 20c1".
- [x] 20c2. **Aspect/zoom, stream info, `allowed_output_formats`, the full checklist.** Detail: docs/relay-archive.md, "Step 20c2".
- [x] 20c2a. **`allowed_output_formats` and stream info.** Detail: docs/relay-archive.md, "Step 20c2a".
- [x] 20c2b. **Aspect/zoom and the full checklist.** Detail: docs/relay-archive.md, "Step 20c2b".
- [ ] 21. **[needs Omar] On-TV player check.** 50 rapid zaps, 2 h soak with injected stalls (each recovered in ≤ 10 s), launch to last channel in ≤ 4 s on 2020+ TVs. Run by the lab self-test, or by Omar from the checklist. Covers Omar's LG and the Samsung route chosen at step 16.
  - 2026-11-26 (`iptv-b6`, Samsung): the soak was cut after 2 min when Omar needed the TV (one outage, recovered; nothing conclusive). Still to do: the 2 h soak with stalls on the merged build (main after #196 and #198). Its quirks: back-to-back `live-outages` can outlast the ladder, and the switch rung moves the stream to HLS, where the scenario never stalls.
  - [x] 21L. **Done in leg 171** (docs/spikes/results.md, "From the LG TV (2026-11-27)"): launch to the last channel 4/4 (first frame 1.9–2.3 s from navigation start, 3.0–4.0 s from the PC's launch command with the CLI's ~1.1 s), 100 zaps pass (picture back 1.3–3.0 s after the last key, exact heap 2.08 → 2.15 MB), the soak with `ts` only pass for 86 of 120 min (60 stalls, each ended 1.0–1.2 s after the stream came back; the TV went to standby), with a failing `.m3u8` **fail** (the card 4.0–4.6 s after the stream came back) → step 59. **The LG half, now** (Omar's "1", 2026-11-27, in leg 170's tab: the LG stays on in Lablo for about 3 h). On main `832d9c4`, his OLED55A1PVA (device `tv`, webOS 6, Chromium 79), driven from the PC with nobody at the TV: `pnpm build:tv --platform webos --target app`, `pnpm device install webos tv` (in place), `pnpm mock` with an outage scenario (memory iptv-mock-provider-gotchas: fault syntax; the source تجربة points at `http://192.168.1.x:8080`), `pnpm tv inspect --webos tv` in the background. Three checks:
    1. **Launch to the last channel:** close and relaunch the app (`pnpm device launch webos tv`, then `inspect --webos` again), then `pnpm tv marks --webos`: the start's `lablo:` marks, playing in ≤ 4 s. Three launches.
    2. **50 rapid zaps:** `pnpm tv keys --webos CH_UP 600 CH_DOWN 600 ...` (one short sequence at a time), as the Samsung run did (results.md line ~100): no hang, no error card, the last channel shown is the one playing, the picture back within a few seconds. Note the heap before and after (`eval --webos`).
    3. **The 2 h soak with stalls:** `pnpm tv soak watch --webos --minutes 120 --every 60` (the `<video>` position: stalls of 1.5 s or more, each must end within 10 s; no inflow reading on webOS). The inspector takes one client: no other `pnpm tv` while it drains. Resumable: if `ares-inspect` drops, `inspect --webos` again and start a new soak file.
    - Done when: the three results are in docs/spikes/results.md (a "From the LG TV" section, with numbers) and a progress row; anything that fails becomes a new step. The TV left in English, Larger text off, the mock and ares-inspect ended. Step 21 itself stays open for the Samsung half (Omar's word).

### Phase 6: EPG and catch-up
- [x] 22. **EPG sources (6.1).** Detail: docs/relay-archive.md, "Step 22".
- [x] 22a. **The refresh schedule in the running app.** Detail: docs/relay-archive.md, "Step 22a".
- [x] 22b. **The guides screen.** Detail: docs/relay-archive.md, "Step 22b".
- [x] 22b1. **The guide list in the profile, and what the screen needs from the refresh.** Detail: docs/relay-archive.md, "Step 22b1".
- [x] 22b2. **The guides screen and its way in.** Detail: docs/relay-archive.md, "Step 22b2".
- [x] 22b2a. **The settings and guides screens.** Detail: docs/relay-archive.md, "Step 22b2a".
- [x] 22b2b. **The guides screen's full e2e and checklist.** Detail: docs/relay-archive.md, "Step 22b2b".
- [x] 23. **Grid guide (6.2).** Detail: docs/relay-archive.md, "Step 23".
- [x] 23a. **The grid's data: channels × hours from the query worker.** Detail: docs/relay-archive.md, "Step 23a".
- [x] 23b. **The grid component** Detail: docs/relay-archive.md, "Step 23b".
- [x] 23c. **The guide screen in the app.** Detail: docs/relay-archive.md, "Step 23c".
- [x] 23d. **The grid's throttled e2e.** Detail: docs/relay-archive.md, "Step 23d".
- [x] 23e. **The grid on Chromium 53/56/68.** Detail: docs/relay-archive.md, "Step 23e".
- [x] 24. **Programme details (6.3).** Detail: docs/relay-archive.md, "Step 24".
- [x] 24a. **The programme details.** Detail: docs/relay-archive.md, "Step 24a".
- [x] 24b. **The time offset per guide.** Detail: docs/relay-archive.md, "Step 24b".
- [x] 24c. **Match diagnostics.** Detail: docs/relay-archive.md, "Step 24c".
- [x] 24d. **Manual mapping, the data.** Detail: docs/relay-archive.md, "Step 24d".
- [x] 24e. **Manual mapping, the screens.** Detail: docs/relay-archive.md, "Step 24e".
- [x] 25. **Catch-up and tuning (6.4).** PRs #60–#63. Detail: docs/relay-archive.md, "Step 25".
- [x] 25a. **Catch-up from the programme details (Xtream).** Detail: docs/relay-archive.md, "Step 25a".
- [x] 25b. **The M3U modes, and the zone of an Xtream-shaped playlist.** Detail: docs/relay-archive.md, "Step 25b".
- [x] 25c. **The catch-up days in the guide, the archive marks, and the low-tier tuning.** Detail: docs/relay-archive.md, "Step 25c".
- [x] 25d. **The catch-up player: position, pause, seeking and the end.** Detail: docs/relay-archive.md, "Step 25d".

### Phase 7: Movies, series, search
- [x] 26. **Movies.** Detail: docs/relay-archive.md, "Step 26".
- [x] 26a. **The movies screen: categories and a poster grid, with tiered image caps.** Detail: docs/relay-archive.md, "Step 26a".
- [x] 26b. **The poster grid at scale and on the old engines.** Detail: docs/relay-archive.md, "Step 26b".
- [x] 26c. **The movie details and playing a movie.** Detail: docs/relay-archive.md, "Step 26c".
- [x] 26q. **Fix the old-engine walk's guide step near midnight** PR #66. Detail: docs/relay-archive.md, "Step 26q".
- [x] 26r. **Rename the product "Zoma" to "Lablo" everywhere** Detail: docs/relay-archive.md, "Step 26r".
- [x] 26d. **Resume.** Detail: docs/relay-archive.md, "Step 26d".
- [x] 26e. **"Recently added".** Detail: docs/relay-archive.md, "Step 26e".
- [x] 27. **Series.** PRs #76-#84. Detail: docs/relay-archive.md, "Step 27".
- [x] 27a. **The series screen.** Detail: docs/relay-archive.md, "Step 27a".
- [x] 27b. **A show's details: seasons and episodes.** Detail: docs/relay-archive.md, "Step 27b".
- [x] 27c. **Playing an episode: progress and auto-next.** Detail: docs/relay-archive.md, "Step 27c".
- [x] 27c1. **Playing an episode, its place, and the show's last episode.** Detail: docs/relay-archive.md, "Step 27c1".
- [x] 27c2. **Auto-next.** Detail: docs/relay-archive.md, "Step 27c2".
- [x] 27d. **"Continue watching".** Detail: docs/relay-archive.md, "Step 27d".
- [x] 28. **Search and Home.** Detail: docs/relay-archive.md, "Step 28".
- [x] 28a. **Search.** Detail: docs/relay-archive.md, "Step 28a".
- [x] 28b. **Home.** Detail: docs/relay-archive.md, "Step 28b".
- [x] 28b1. **The header's icons, and Home with "Continue watching", "Recently added" and "Recently updated".** Detail: docs/relay-archive.md, "Step 28b1".
- [x] 28b2. **The channels watched last on Home.** Detail: docs/relay-archive.md, "Step 28b2".

### Phase 8: Backend (local development until step 34)
- [x] 29. **Backend skeleton.** Detail: docs/relay-archive.md, "Step 29".
- [x] 29a. **The web app, its database, its lint and CI.** Detail: docs/relay-archive.md, "Step 29a".
- [x] 29b. **`protocol` and `crypto` with shared test vectors; the R2 and Upstash interfaces.** Detail: docs/relay-archive.md, "Step 29b".
- [x] 29b1. **`crypto` and its shared test vectors.** Detail: docs/relay-archive.md, "Step 29b1".
- [x] 29b2. **`protocol`, the R2 and Upstash interfaces, the Next.js bump.** Detail: docs/relay-archive.md, "Step 29b2".
- [x] 29b2a. **`protocol` on zod, proved on the old engines; the blob store and rate limiter fakes.** Detail: docs/relay-archive.md, "Step 29b2a".
- [x] 29b2b. **The Next.js bump.** Detail: docs/relay-archive.md, "Step 29b2b".
- [x] 30. **Signed config.** PRs #98-#112. Detail: docs/relay-archive.md, "Step 30".
- [x] 30a. **The signer, the config files and `GET /v1/config`.** Detail: docs/relay-archive.md, "Step 30a".
- [x] 30b. **The TV's config client (no UI yet).** PRs #100, #102. Detail: docs/relay-archive.md, "Step 30b".
- [x] 30b1. **The config client's pure parts and its service (`packages/data`, not yet used by the app).** Detail: docs/relay-archive.md, "Step 30b1".
- [x] 30b2. **The config client in the app (no UI yet).** Detail: docs/relay-archive.md, "Step 30b2".
- [x] 30c. **Enforcement in the app.** PRs #104-#112. Detail: docs/relay-archive.md, "Step 30c".
- [x] 30c1. **The config plumbing: `?api=`, `refreshNow`, the test hook, the hello screen's config row on the old engines.** Detail: docs/relay-archive.md, "Step 30c1".
- [x] 30c2. **The kill modes and the update screen.** Detail: docs/relay-archive.md, "Step 30c2".
- [x] 30c2a. **The config gate: `disable-app`, the "update Lablo" screen and the notices.** Detail: docs/relay-archive.md, "Step 30c2a".
- [x] 30c2b. **`block-new-sources` and `disable-playback`.** Detail: docs/relay-archive.md, "Step 30c2b".
- [x] 30c3. **The blocklist checks.** PRs #110, #112. Detail: docs/relay-archive.md, "Step 30c3".
- [x] 30c3a. **The blocklist at add and on refresh, and where it shows.** Detail: docs/relay-archive.md, "Step 30c3a".
- [x] 30c3b. **The blocklist before playing.** Detail: docs/relay-archive.md, "Step 30c3b".
- [x] 31. **Pairing.** Detail: docs/relay-archive.md, "Step 31".
- [x] 31a. **The pairing API** Detail: docs/relay-archive.md, "Step 31a".
- [x] 31b. **The phone page `/p`** Detail: docs/relay-archive.md, "Step 31b".
- [x] 31c. **The TV's pairing screen** Detail: docs/relay-archive.md, "Step 31c".
- [x] 31c1. **The QR encoder and the pairing client** Detail: docs/relay-archive.md, "Step 31c1".
- [x] 31c2. **The TV's pairing screen, its add path and its statuses** Detail: docs/relay-archive.md, "Step 31c2".
- [x] 31c2a. **The pairing screen and its add path** Detail: docs/relay-archive.md, "Step 31c2a".
- [x] 31c2b. **The pairing screen on the old engines** Detail: docs/relay-archive.md, "Step 31c2b".
- [x] 31c3. **The pairing e2e** Detail: docs/relay-archive.md, "Step 31c3".
- [x] 31d. **The M3U file relay.** Detail: docs/relay-archive.md, "Step 31d".
- [x] 31d1. **The file's way up and down** Detail: docs/relay-archive.md, "Step 31d1".
- [x] 31d2. **The TV's side of the file** Detail: docs/relay-archive.md, "Step 31d2".
- [x] 31d2a. **The file's bytes on the TV** Detail: docs/relay-archive.md, "Step 31d2a".
- [x] 31d2b. **The TV's add path and the stored file source** Detail: docs/relay-archive.md, "Step 31d2b".
- [x] 31d2b1. **The TV's stored file source and its add path** Detail: docs/relay-archive.md, "Step 31d2b1".
- [x] 31d2b2. **The file sent from a phone, end to end** Detail: docs/relay-archive.md, "Step 31d2b2".
- [x] 31d2b2a. **The file by phone against the stand-in, and on the old engines** Detail: docs/relay-archive.md, "Step 31d2b2a".
- [x] 31d2b2b. **The file by phone against the real API, and the phone page's wording** Detail: docs/relay-archive.md, "Step 31d2b2b".
- [x] 31e. **The "no plaintext" test, end to end** Detail: docs/relay-archive.md, "Step 31e".
- [x] 32. **Backup.** Detail: docs/relay-archive.md, "Step 32".
- [x] 32a. **The backup API** Detail: docs/relay-archive.md, "Step 32a".
- [x] 32b. **The TV's backup keys** Detail: docs/relay-archive.md, "Step 32b".
- [x] 32c. **Upload and restore** PR #130) and 32c2 (PR #131. Detail: docs/relay-archive.md, "Step 32c".
- [x] 32c1. **The envelope and the backup worker's upload and restore** Detail: docs/relay-archive.md, "Step 32c1".
- [x] 32c2. **The app: the look-up, "Welcome back" and the upload schedule** Detail: docs/relay-archive.md, "Step 32c2".
- [x] 32d. **Settings, the backup code and the proof** Detail: docs/relay-archive.md, "Step 32d".
- [x] 32d1. **The proof: a simulated webOS wipe restores automatically** Detail: docs/relay-archive.md, "Step 32d1".
- [x] 32d2. **Settings' backup page** Detail: docs/relay-archive.md, "Step 32d2".
- [x] 32d2a. **The backup's status, off, and a held backup, in the worker** Detail: docs/relay-archive.md, "Step 32d2a".
- [x] 32d2b. **Settings' backup page** Detail: docs/relay-archive.md, "Step 32d2b".
- [x] 32d3. **"Restore with a backup code" at the first start** Detail: docs/relay-archive.md, "Step 32d3".
- [x] 32d3a. **The TV bundle as UTF-8** Detail: docs/relay-archive.md, "Step 32d3a".
- [x] 32d3b. **The typed code's restore** Detail: docs/relay-archive.md, "Step 32d3b".
- [x] 32d3c. **"Restore with a backup code" at the first start** Detail: docs/relay-archive.md, "Step 32d3c".
- [x] 32d3d. **The old-engine walk with the code** Detail: docs/relay-archive.md, "Step 32d3d".
- [x] 32d4. **"Include login details" off** Detail: docs/relay-archive.md, "Step 32d4".
- [x] 32d4a. **The backup without logins, on the data side** Detail: docs/relay-archive.md, "Step 32d4a".
- [x] 32d4b. **The toggle and the way back for sources** Detail: docs/relay-archive.md, "Step 32d4b".
- [x] 32d4c. **The way back for guides** Detail: docs/relay-archive.md, "Step 32d4c".
- [x] 32e. **Logins at rest under `localKey`** Detail: docs/relay-archive.md, "Step 32e".
- [x] 33. **Telemetry.** PRs #143 to #149. Detail: docs/relay-archive.md, "Step 33".
- [x] 33a. **The scrubber and the telemetry API** Detail: docs/relay-archive.md, "Step 33a".
- [x] 33b. **The TV's telemetry** PRs #144, #145. Detail: docs/relay-archive.md, "Step 33b".
- [x] 33b1. **The sender and the start events** PR #144. Detail: docs/relay-archive.md, "Step 33b1".
- [x] 33b2. **The four other events** PR #145. Detail: docs/relay-archive.md, "Step 33b2".
- [x] 33b3. **The switch's Settings row and the consent sentence** PR #146. Detail: docs/relay-archive.md, "Step 33b3".
- [x] 33c. **The crash handler** PR #147. Detail: docs/relay-archive.md, "Step 33c".
- [x] 33d. **The diagnostics report and its support code** Detail: docs/relay-archive.md, "Step 33d".
- [x] 33d1. **The report's schema and `POST /v1/diag`** PR #148. Detail: docs/relay-archive.md, "Step 33d1".
- [x] 33d2. **The TV's "Send a report"** Detail: docs/relay-archive.md, "Step 33d2".
- [ ] 34. **[needs Omar] Production infrastructure.** **Deferred by Omar on 2026-11-19 (after leg 120): the relay goes on with step 35; step 34 waits until he says the accounts and keys are ready.** Legs skip it until then.
  - **Omar:** creates the Vercel/Neon/R2/Upstash accounts and the domain, and puts the keys in `.env` himself.
  - **Exactly what Omar creates** (step 65b; runbook web.md "Deploying" holds the order and the checks):
    1. **Vercel:** a project on `Omarmarei/Lablo`, root directory `apps/web`, and the domain (`https://<domain>`: the API, the phone page `/p`, and the TV's `PRODUCTION_API_BASE`).
    2. **Neon:** a Postgres 17 database → `DATABASE_URL`.
    3. **Cloudflare R2:**
       - the pairing bucket, private (no public access, no custom domain) → `R2_BUCKET`; the account ID → `R2_ACCOUNT_ID`;
       - an R2 API token, "Object Read & Write", scoped to that bucket only → `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`;
       - a second, public bucket on a custom domain of Lablo's zone (e.g. `media.<domain>`) for the speed test file and the test stream.
    4. **Upstash:** a Redis database near Vercel's functions → `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (not the read-only one).
    5. **`LABLO_RATE_SECRET`:** 32+ random characters, in his password manager.
    6. **Into Vercel himself** (Production, and Preview if wanted): all eight names above. `R2_ACCOUNT_ID` is read at build time too: a Vercel build fails without it.
    7. **A Cloudflare login on this PC** (`npx wrangler login`) or the commands run by him: `pnpm web:r2-config` prints them (lifecycle and CORS on the two buckets need more than the app's token). Applying them needs his OK.
    8. **The config keys** (below) and the phase 2 keys (further below).
  - **Omar, the config key ceremony** (`docs/runbooks/config.md`, from step 30a): `pnpm sign-config keygen` twice (the current key and the next one, for rotation) on his own machine, each seed into his password manager and on paper, never into the repo or the chat; he gives Claude the two public keys for `config/keys.json` and signs the production config himself (`pnpm sign-config sign --key <file>`).
  - **Claude:** the first production migration and deploy, each with Omar's one-word OK; then verifies the live endpoints.
  - **Added by phase 2 (2026-11-28):**
    - **More accounts for Omar:** Cloudflare Workers for the relay (step 77) and an email provider for the opt-in (step 83).
    - **More keys:** the licence-signing key (step 71), backed up in two places like the config keys; its public key goes into the signed config.
    - **More env vars:** the Samsung DPI key and the Paymentwall keys (steps 75–76), which Omar puts in Vercel himself.
    - **Code:** the R2 and Upstash adapters are built before this step, in step 65.

### Phase 9: Personalization
- [x] 35. **Favourites and groups.** PR #150), 35b (PR #151, PR #152) and 35d (PR #153. Detail: docs/relay-archive.md, "Step 35".
- [x] 35a. **The data side** PR #150. Detail: docs/relay-archive.md, "Step 35a".
- [x] 35b. **[needs Omar] The size pass.** PR #151. Detail: docs/relay-archive.md, "Step 35b".
- [x] 35c. **The lists in the live screen** PR #152. Commits: `87ebcbe`. Detail: docs/relay-archive.md, "Step 35c".
- [x] 35d. **Settings › "Channel groups"** PR #153. Commits: `4adad53`. Detail: docs/relay-archive.md, "Step 35d".
- [x] 35e. **Settings loaded on first open** PR #154. Commits: `4035b0f`. Detail: docs/relay-archive.md, "Step 35e".
- [x] 36. **Channel management.** PRs #155–#159. Detail: docs/relay-archive.md, "Step 36".
- [x] 36a. **The data side** PR #155, 36a2 in PR #156. Detail: docs/relay-archive.md, "Step 36a".
- [x] 36a1. **The profile's changed channels, their edits and re-match; core's `cleanName`.** PR #155. Commits: `3f97a7c`. Detail: docs/relay-archive.md, "Step 36a1".
- [x] 36a2. **The query worker's view** PR #156. Commits: `7d86801`. Detail: docs/relay-archive.md, "Step 36a2".
- [x] 36b. **The live screen** PR #157. Commits: `dc5194f`. Detail: docs/relay-archive.md, "Step 36b".
- [x] 36c. **The editing screens** PR #158. Commits: `71f3f9f`, `7ee5864`. Detail: docs/relay-archive.md, "Step 36c".
- [x] 36d. **Multiple sources merged:** PR #159. Commits: `1ab5ef6`. Detail: docs/relay-archive.md, "Step 36d".
- [x] 37. **M3U→Xtream and radio.** PR #160, PR #161. Commits: `2d58ea7`, `7c46ff3`. Detail: docs/relay-archive.md, "Step 37".
- [x] 37a. **The upgrade at add:** PR #160. Commits: `2d58ea7`. Detail: docs/relay-archive.md, "Step 37a".
- [x] 37b. **Radio:** PR #161. Commits: `7c46ff3`. Detail: docs/relay-archive.md, "Step 37b".
- [x] 38. **Parental and settings.** PRs #162–#169. Detail: docs/relay-archive.md, "Step 38".
- [x] 38a. **The gate:** PR #162. Commits: `69d100a`, `8b1f3d1`. Detail: docs/relay-archive.md, "Step 38a".
- [x] 38b. **Unlocking:** PR #162. Commits: `69d100a`, `bda3eca`. Detail: docs/relay-archive.md, "Step 38b".
- [x] 38c. **Settings › "Parental control"** PR #163, 38c2 PR #164, PR #165, 38c4 PR #166. Detail: docs/relay-archive.md, "Step 38c".
- [x] 38d. **The complete settings screen** PR #167, 38d2 PR #168, PR #169. Detail: docs/relay-archive.md, "Step 38d".
- [x] 39. **Comfort features** PR #170, 39b PR #172, PR #173, 39d PR #174. Detail: docs/relay-archive.md, "Step 39".
- [x] 39a. **"Clock while watching" and the Guide key:** PR #170. Commits: `4ac5201`. Detail: docs/relay-archive.md, "Step 39a".
- [x] 39b. **The colour keys** PR #172. Commits: `ddaa00b`. Detail: docs/relay-archive.md, "Step 39b".
- [x] 39c. **"Still watching?" and the sleep timer** PR #173. Commits: `8880cf5`. Detail: docs/relay-archive.md, "Step 39c".
- [x] 39d. **"Fast start / Stable"** PR #174, PR #171. Commits: `2868c35`. Detail: docs/relay-archive.md, "Step 39d".
- [x] 39s. **Ticked 2026-11-28 (phase 2 planning): every sub-step is done.** The checks left on the Samsung are in steps 21, 41 and 42. **Fixes from the first Samsung TV session** (Omar's "1a" of 2026-11-24, asked in his Samsung session: add the fixes as relay steps after step 39). The source: docs/spikes/results.md "From the Samsung TV (2026-11-24)" and "The app on the Samsung TV" (PR #171). The TV: UA32T5300AUXEG, 2020 HD, Tizen 5.5, Chromium 69. Steps 19b and 21 keep their own lines; their ticks wait for Omar's word.
  - [x] 39s1. **The storage quota** PR #175. Commits: `ac2781e`. Detail: docs/relay-archive.md, "Step 39s1".
  - [x] 39s2. **The ladder's HLS stickiness.** PR #176. Commits: `694a298`. Detail: docs/relay-archive.md, "Step 39s2".
  - [x] 39s3. **Stall injection that reaches the watchdog** PR #177. Commits: `7e947fe`. Detail: docs/relay-archive.md, "Step 39s3".
  - [x] 39s4. **[needs TV] Launch to the last channel in ≤ 4 s on the Samsung.** **Ticked in leg 166** on session `iptv-b6`'s message (2026-11-26, Omar's tab): PR #198 merged as `e48dfee` (checked): the last channel's check asked first, the player made after the first paint; the first frame 6.7 s from the page's start (was 8.5–8.7 s). The 4 s from the launch is not reached; Omar accepted the gap ("biggest gain, then accept"), written in architecture.md §2 "The start's order". Untick it if that is wrong.
    - It takes 8–9.5 s now. From the page's start: `DOMContentLoaded` 2.4 s, `lablo:resume` 4.8–5.4 s, `lablo:live-ready` 43–55 ms later, `lablo:resume-frame` 9.1–9.6 s. The page itself starts 2.6 s after `was_execute`.
    - Leads:
      - the last channel's stream opens only about 50 ms before the live screen is ready: start it earlier;
      - its first frame took 4.3 s, partly because the source had stuck on HLS (39s2);
      - what main.js does before `resume`.
    - **Done when:**
      - the start's order is changed and measured on the desktop (marks in e2e);
      - the Samsung measurement repeats it (step 21's session, or 39s6's tools) at ≤ 4 s, or Omar accepts a written gap.
  - [x] 39s5. **Small fixes.** PR #178. Commits: `b0a3033`. Detail: docs/relay-archive.md, "Step 39s5".
  - [x] 39s6. **A `tools/` step to drive a TV unattended** (Omar's "2a"; Samsung first, then webOS through `ares-inspect`). **Built and merged in leg 152: PR #179 as `9e775a0`** (`pnpm tv`, `tools/tv`, docs/runbooks/tv-setup.md §3.7) on green CI at the second run (changes, verify 17 m, media 10 m, web 3 m, engines 29 m; the first run's `verify` found the Node 22 bug in "Refined while building" point 6, and its `engines` hit the 35-minute cap). **Open for the run on the Samsung** (Omar, or a leg he hands the TV to), as 39s4 is:
    - remote keys and text over the TV's remote API: `wss://<tv>:8002` over a raw TLS socket with an `Origin` header (Node's built-in WebSocket gets no answer); `SendRemoteKey`; `SendInputString` (base64), then `SendInputEnd`, while the TV's keyboard is up;
    - the app's state through the inspector: `sdb shell 0 debug <appid>` prints a port, then `sdb forward`, then CDP `Runtime.evaluate`. `Page.captureScreenshot` never answers on Tizen 5.5;
    - the launch timing through `sdb shell 0 was_execute <appid>` (about 0.8 s; `tizen run` takes about 10 s);
    - the running state from `http://<tv>:8001/api/v2/applications/<id>`;
    - a soak monitor: AVPlay's state and position every 100 ms, the stalls, the heap.
    - The reference scripts are local, outside the repo (`D:/tmp/lablo-samsung/artifacts/`: `tvraw.mjs`, `cdp.mjs`, `soak-monitor.js`, `soak-report.js`, `soak-loop.sh`, `stalls.js`). They hold a LAN address and read a token file. **The repo is public:** no addresses or tokens. The TV's address and the token go in a gitignored file.
    - **Done when:**
      - `pnpm tv …` commands with unit tests of their message framing (no TV);
      - a README section in `docs/testing-without-tvs.md` or tv-setup.md;
      - one run on the Samsung by Omar or a leg he hands the TV to.
    - **Refined before building** (leg 152, against the six reference scripts and the Samsung session's notes; the raw session transcript wasn't found, so the parsers follow the documented shapes; no question for Omar: one conventional shape, and the TV run stays open as 39s4 does):
      1. **Where:** a workspace package `tools/tv` (`@lablo/tools-tv`), root script `"tv": "tsx tools/tv/tv.ts"`. The entry only calls `main()` from `src/main.ts`; the logic is pure functions and small I/O wrappers in `src/`, each tested. No import from another tool: the Tizen app id rule is a copy, held to tools/device's by a root test (`test/tv-app-ids.test.ts`), as 39s5 did for the `.wgt` names.
      2. **The config:** `.tv.local.json` at the root, gitignored: the TV's `host`, its sdb `serial` (default `<host>:26101`), the remote's client `name` (default `LabloLabPC`, the session's, so its token still works), the `token` the TV gives, the forwarded `cdpPort`. `pnpm tv setup <host>` writes it; the token is never printed. Nothing in the repo holds an address or a token.
      3. **`src/ws.ts`, a raw WebSocket client:** tvraw's hand-written upgrade (Host, `Upgrade`, `Connection`, a random `Sec-WebSocket-Key`, version 13, `Origin`), the TLS socket with `rejectUnauthorized: false`, masked client frames with 7-, 16- and 64-bit lengths, server frames parsed across chunk splits (masked ones too, and continuations joined), a ping answered with a pong, and a close answered. Only the 101 status is checked: tvraw never checked `Sec-WebSocket-Accept`, and the TV's answer to it is unrecorded. Tested against a local server written with the same codec, and the codec against Node's own `WebSocket` (both directions).
      4. **`src/remote.ts`, Samsung's remote:** the path with the base64 name and the saved token; `SendRemoteKey` (`Click`), `SendInputString` (base64), `SendInputEnd`; a script of tokens as tvraw's (`KEY_DOWN 800 KEY_ENTER TEXT:abc END`), an unknown token refused before connecting; the events `ms.channel.connect` (a new token saved), `ms.channel.unauthorized` (a clear refusal: allow the PC on the TV), `ms.remote.imeStart`/`imeEnd` (logged, so a `TEXT:` sent with no keyboard up shows). tvraw's pauses stay (500 ms after a key, 800 ms after text).
      5. **`src/cdp.ts`, the inspector:** `sdb shell 0 debug <appid>` prints `port: N` (new at each launch; the command relaunches the app), then `sdb forward tcp:N tcp:N`, the `/json` list's page target and `Runtime.evaluate` (`awaitPromise`, `returnByValue`) over Node's built-in `WebSocket` (Node 22 has it). No screenshot command (`Page.captureScreenshot` never answers on Tizen 5.5): `pnpm tv screen` reads `__LABLO_TEST__.focusPath()` and the page's text, `pnpm tv marks` the `lablo:` User Timing marks and `DOMContentLoaded` (39s4's measurement). `--port` takes any forwarded port, so `eval`, `screen`, `marks` and the soak work on webOS through `ares-inspect`'s port; LG's own remote keys (SSAP) are a later part.
      6. **Launch and state:** `pnpm tv launch [--lab]` runs `sdb shell 0 was_execute <appid>` and prints its time; `pnpm tv state [--lab]` reads `http://<tv>:8001/api/v2/applications/<id>` (`running`, `visible`, else the raw answer). The ids come from `platforms/tizen/config.xml` and the staged lab's `config.xml`, as `pnpm device` reads them.
      7. **The soak:** the injected sampler only records `[time, state, position]` every 100 ms into a buffer (AVPlay's `getState`/`getCurrentTime`, or the page's `<video>` where there is no AVPlay) and the heap every 5 minutes, capped at an hour of samples. `pnpm tv soak watch` drains it every interval, appends each drain to an ndjson file in `artifacts/`, re-injects the sampler after a reload, and reconnects sdb and the forward once when a drain fails (soak-loop.sh's fix). The stall rule is a pure `StallDetector` (the position frozen ≥ 1.5 s while `PLAYING`, from the last move to the next; soak-monitor.js's rule), so `pnpm tv soak report <file>` reruns it over a recorded soak.
      8. **Done when, for this leg:** unit tests of the framing, the messages, the parsers, the detector and the sampler (in a `vm` context), with no TV; a section in tv-setup.md (§3.7); lint, typecheck; mutation with the list written first; the PR, CI and the merge on green. No TV source changes, so no `build:tv`. The run on the Samsung waits for the TV: 39s6 stays open, as 39s4 does.
    - **Refined while building** (leg 152):
      1. **The handlers come with the open:** a server may send its first message in the packet that carries its 101 (the TV sends `ms.channel.connect` at once), and a handler set after `await openRawWebSocket(...)` missed it: the first test run lost three tests' first frames. `onText` and `onClose` are options of `openRawWebSocket`; `onClose` fires only after an upgrade (a refusal is the promise's rejection).
      2. **The frame parser lost two redundant checks:** a partial mask key is caught by the payload's length check, and a message's first frame always finds the parts empty.
      3. **`parseDebugPort` takes any digits and the range decides** (mutant 35 survived while `\d{2,5}` refused `port: 0` itself).
      4. **Readable output:** `formatJson` keeps an array of one-line items on one line; `marks` prints aligned lines; the stall list gives minutes from the soak's start (`recent`), not epoch milliseconds.
      5. **Run locally with no TV:**
         - headless Chromium 156 with DevTools on a port, a page with a playing MP4 from `.cache/media`, `__LABLO_TEST__` and two `lablo:` marks: `screen`, `marks`, `eval` (a value, and an exception: exit 1), `soak start`, a 1-minute `soak watch` with a 3 s pause injected (one stall of 3.2 s, the 100 ms samples on each side), then `soak report` of its file (the same stall);
         - a fake TV over TLS on port 8002 (a throwaway self-signed certificate, outside the repo): `setup 127.0.0.1`, `keys KEY_UP 300 KEY_ENTER TEXT:... END` (the token saved and never printed, both keyboard events logged), a second `keys` that sent the token back, and the refusal (exit 1, nothing sent).
      6. **Node 22's `WebSocket` fires `error` again from inside `close()`** on a socket that never opened. The inspector client's error handler closed the socket, so on CI (Node 22; this PC runs 24) it called itself until the stack ran out (PR #179's first run, `verify`'s "Maximum call stack size exceeded" in "rejects when the debugger URL fails"). Each path now settles first and closes after, and the error path never closes. The socket is injectable (`evaluateOnPort`'s fourth argument), so a test reproduces Node 22's behaviour on any Node, and two more tests check that no timer outlives a settled call (an armed 60 s timer would hold `pnpm tv eval` open).
    - **Gates (leg 152):**
      - unit: tools/tv 92 tests in 9 files (the codec, the client against a local server and against Node's own `WebSocket`, the remote's messages and script, the inspector against a local server and a Node-22-like fake socket, the stall rule, the sampler and the probes in a `vm` page, the config, the arguments, the formatter), the new root test `test/tv-app-ids.test.ts` (2); with tools/device and 39s5's root test, 107 in 12 files;
      - lint, typecheck (the root and the package);
      - mutation 78 of 78 (`artifacts/mutate39s6.py`, the list written first; 35 survived at the first run and was closed, point 3; 75–78 were added for point 6 before they ran);
      - CI's first run: `verify` failed on point 6; `engines` hit its 35-minute cap during Chromium 56 (Chromium 53 alone took 28 minutes; no TV source changed, the lockfile made it run); `media` and `web` passed;
      - no TV source changed, so no `build:tv`; the PR's CI runs every job (the root `package.json` and the lockfile changed);
      - not done: the run on the Samsung (Omar, or a leg he hands the TV to); webOS through `ares-inspect` (`--port`) untried.
  - **Waiting for Omar at the TV** (his "3a"): S4's `suspend`, S10 by hand, S11's lifecycle and reading by ear on the Samsung, which need the TV's own remote (the network remote's Home doesn't hide the app); and the "Zoma" he saw on screen. docs/spikes/results.md's "Still to run" table lists them.
- [x] 40. **Ticked 2026-11-28 (phase 2 planning): every sub-step is done.** Counsel's text replaces the draft legal pages (step 85, Omar), and the test stream shows once step 34's config names one. **Diagnostics and legal pages.** Diagnostics screen ("app or provider?"), test stream, help, in-app legal pages.
  - **Refined before building** (leg 153, against PLAN.md §4 pillar 4 and "Legal surfaces", §7's legal track, architecture.md §2 "Error classifier" and "Built in step 33d2", and the code):
    1. **What exists:** the player's error card (four categories, the code, the account's expiry and connections after a provider failure, step 20a); the info bar's "Stream info" (codec, resolution, frame rate, bitrate while watching); Settings' "Send a report to support" (a support code, step 33d2); the guides' match diagnostics (step 24c); onboarding's disclaimer ("Lablo is a player…") and the device-ID consent (steps 13, 32). No page answers "is it the app or my provider?" outside a failed play, and there is no help, no "Test stream", no terms or privacy text in the app or on the web (`apps/web/src/app` has `p`, `v1`, `dev`).
    2. **The split:** 40a, the diagnostics page (no decision needed); 40b, "Test stream" (where the stream lives: Omar's); 40c, help (the support address: Omar's); 40d, the legal pages (counsel's text: Omar's). The connection speed test is v1.1 (PLAN §6), not here.
    3. **Omar's answers (2026-11-25, leg 153):**
       - **The legal text:** a factual draft now: what Lablo really collects and keeps, in plain words, marked "Draft for counsel" in the app and on the web; a release check refuses a store build while a draft mark remains. Counsel's text replaces it.
       - **The test stream:** its link comes from the signed remote config; the button shows only when the config names one. Step 34 hosts a Lablo test pattern on our storage; dev and e2e use the mock's stream.
       - **Support:** the address `lablo.iptv@gmail.com`, built into the app's Help (public on purpose: the repo is public).
  - [x] 40a. **Settings › "Check the connection"** PR #180. Commits: `ddaacf7`. Detail: docs/relay-archive.md, "Step 40a".
  - [x] 40ci. **Done in leg 154: PR #181 merged as `018b4fc`.** PR #181. Commits: `018b4fc`. Detail: docs/relay-archive.md, "Step 40ci".
  - [x] 40b. **Done in leg 155: PR #182 merged as `8f67a10`** PR #182. Commits: `8f67a10`. Detail: docs/relay-archive.md, "Step 40b".
  - [x] 40c. **Done in leg 156: PR #183 merged as `3f57785`** PR #183. Commits: `3f57785`. Detail: docs/relay-archive.md, "Step 40c".
  - [x] 40d. **Done in leg 157: PR #184 merged as `4c1d7d2`** PR #184. Commits: `4c1d7d2`. Detail: docs/relay-archive.md, "Step 40d".

  - [x] 40e. **The app's own on-screen keyboard, Arabic and English** Detail: docs/relay-archive.md, "Step 40e".
  - [x] 40f. **Sources on the TV: edit, remove and add** (**Done in leg 160: PR #188 merged as `50fd1a0`**, CI green after one rerun of the `auto-next` flake; the refinements and gates are below) (Omar's decision from `iptv-df`, 2026-11-25: "Edit + remove + add", over "edit only" and "leave as is"). On Settings › Sources: change a source's server and login, remove a source, and add another source on the TV itself (today the header has only "Add from your phone"; `sources-state.ts` says "no actions yet"). Why: the reinstalled app's source pointed at the PC's old address after the hotspot's subnet changed, and the only fix was a full uninstall and onboarding. Refine first against `sources-state.ts`, `source-login.ts` (the login form exists for refreshes), onboarding's source form (`form.ts`), the data engine's source calls, the parental locks, the backup (a removed source in the backup) and architecture.md's "no source can be edited yet" line. Uses 40e's keyboard for typing. A removal needs a confirm and clears the source's items, guides and mappings; say what a removal does to favourites and locks.
    - Done when: unit and e2e in the three locales (edit the server and login, remove with confirm and Back, add on the TV, the lists refresh, the backup follows); mutation; PR merged on green CI.
    - **Refined before building (leg 160):** (1) A source's id is stored in: `sources`, `guides` (the one onboarding typed has the source's id), `favourites` (`src`) and `favouriteLists[].keys`, `hiddenGroups`/`groupOrder` (`src`), `channelEdits` (`src`), `parental.groups` (`src`), `player.last`, `channels`, `containers`/`redirects` (by id), `tracks`, `progress`, `shows` (keys), `epgOffsets` (`<src>:xmltv`, `<src>:tvg<n>`, `u~<src>`), `epgOverrides` (the channel's key, and pins into the source's guides); the catalog and its generations (`deleteSource`); the source's own EPG records (`<src>:xmltv`, deleted by the next EPG refresh, which lists none of them). The backup is the profile document whole, so it follows by itself. (2) One pure transform, `removeSourceFromProfile` (`packages/data/src/source-removal.ts`, TV subset: no regex or split), applied in the INGEST worker next to `deleteSource` (not the query worker: it was 149.3 of 150 KB), then the query worker reloads. The catalog goes first: a crash between the two leaves the source listed with an empty catalog, and removing it again works. (3) The confirm names the pool's favourites of the source (`sourceFavouriteCount`, each item once, whatever lists hold it); user lists stay, only emptied of its keys. (4) Ids: `nextSourceId` takes one past the highest id used, so the id of the last source removed can be handed out again; that is safe because everything naming it goes, the typed guide included. (5) Edit = the login form already there (`source-login.ts`), now opened from the row's menu for any source with a login or link (a phone's file has none). (6) Add on the TV: its own dialog state (`source-add.ts`: kind, onboarding's `FORM_FIELDS` and `checkForm`, the same `createEngineLoader` the phone's add uses, the config's `block-new-sources` refusal, refreshes held while it runs, "Set a PIN" when locked groups came in) and page (`SourceDialogs.tsx`, onboarding's label-beside-box layout: five fields do not fit under a header otherwise); the header has "Add from your phone", then "Add a source". (7) OK on a row now opens its menu (was: the login form at once for a source needing its login): "Change server and login", "Remove", "Cancel"; a row being removed has no menu. (8) en/ar/en-XA texts: `sources.add`, `addTitle`, `menuTitle`, `menuLine`, `editLogin`, `editLink`, `remove`, `removing`, `removeTitle`, `removeBody` (the favourites' plural, six Arabic forms); the rest are onboarding's and the pairing's.
  - [x] 40g. **`pnpm tv` fixes from the Samsung TV (39s6)**, found by `iptv-df` today: (a) `pnpm tv inspect` fails with "error: cannot install forward listener" while a stale `sdb forward` holds the port: remove the serial's forwards (`sdb forward --remove`) before forwarding; (b) `sdb shell 0 debug LabloIPTV1.Lablo` hangs with no output while the app already runs (the tool then says "No inspector port in sdb's answer:"): run `sdb shell 0 kill LabloIPTV1` first (it prints "Pkgid: LabloIPTV1 is Terminated"); (c) `sdb shell 0 vd_appuninstall` needs the full app id `LabloIPTV1.Lablo` (the package id alone answers "was get app info failed"). Done when: unit tests with the fake sdb for each case, mutation, PR merged. No TV needed.
  - [x] 39s7. **[needs TV for the check] A frozen AVPlay picture on a held socket goes unseen** **Ticked in leg 166** on `iptv-b6`'s message (2026-11-26): PR #196 merged as `91ce58f` (checked; CI 11/11, mutation 21/21): the no-data rule on the inflow (`CURRENT_BANDWIDTH`, 30 s), the open timer re-armed after the blocklist and the probe, the start's attempts forgotten at the first frame, a remembered `.ts` given the whole open timeout. TV readings: docs/spikes/results.md "From the Samsung TV (2026-11-26)" (13 TS and 1 HLS outages all seen; 11-25's hidden case did not reproduce). **Still open: the check of the new rule on the TV** (Omar's list). (from Omar's Samsung session `iptv-df`, 2026-11-25; facts in docs/spikes/results.md "From the Samsung TV (2026-11-25)"). User-facing: a frozen picture with no "Reconnecting…" until the provider drops the socket, which may be never. During `live-outages` AVPlay kept `getState()` PLAYING and `getCurrentTime()` advancing at wall-clock speed through every 25 s outage, so neither AVPlay nor the watchdog reconnected.
    - What to do: probe candidate signals on the TV in the lab (a new S4 row): `getStreamingProperty('CURRENT_BANDWIDTH')`, plus `GET_LIVE_DURATION`, `IS_LIVE` and `AVAILABLE_BITRATE` for TS; the `onbufferingstart` and `onbufferingprogress` callbacks; `getCurrentStreamInfo()`. Then give the player's watchdog the signal that works (a held socket must reach the reconnect ladder), and make `pnpm tv soak`'s stall rule use it (its position-only rule counted 1 stall where there were about 20).
    - Step 21's soak waits for 39s7. Omar is using the Samsung himself (2026-11-25 ~17:30 local): no `pnpm tv`, sdb or `pnpm device` against it until he says it is free; park TV-only parts.
    - Done when: the signal is chosen from TV readings, a unit test with a fake AVPlay shows a held socket reaching the ladder, mutation, PR merged; the TV check of it waits for Omar.
  - [x] 40h. **A hidden app is ended by the TV: save what must survive at `hidden`** (from `iptv-df`, 2026-11-25; small). On the Samsung, Home followed by another app ends the app (a fresh start on return). Check that VOD and series positions (and anything else that must survive: an open screen's state is lost by design) are saved at `hidden`, not only at the next periodic save; if not, fix it. Done when: a unit test shows the save on `hidden` (fake lifecycle), mutation, PR merged.
  - 40g additions from the same session: (d) the inspector allows one client at a time (say so in `pnpm tv`'s error); (e) `pnpm tv soak`'s stall rule uses the wall clock against position and the signal 39s7 finds. Do 40g in 40f's leg (Omar's speed-up). **(e) done in PR #196** (`91ce58f`, `iptv-b6`): the soak's inflow column and its no-data count (architecture.md §2).
    - **Done in leg 159 (a-d): PR #187 merged as `b27e3ba`** on green CI (changes, verify, web, media, engines).
    - **Built in leg 159 (code, no TV used):** (a) `inspectApp` drops the saved and the new port's forwards before forwarding; (b) it ends the app (`kill <package id>`) before `debug`; (c) new `pnpm tv uninstall [--lab]` with the full app id; (d) the inspector's two failure messages say it allows one client at a time; tests with a fake sdb (`commands.test.ts`), 8 of 8 hand mutants killed, tv-setup.md §3.7 updated. **(e) the soak's stall rule is parked on 39s7:** the picture froze while the position kept advancing at wall-clock speed, so a wall-clock-versus-position rule alone cannot see it; it needs the signal 39s7 finds on the TV.
  - 39s6's real-TV run: `iptv-df` relays "tick 39s6" as Omar's word (2026-11-25); recorded here, and the tick left for Omar's own word in his tab (a handover reserved it). 40g carries the fixes. **Ticked in leg 164** on session `iptv-b6`'s message (2026-11-26 ~00:35): Omar typed "Tick 39s6" in that session, his own tab. Untick it if that is wrong.
  - **The TV steps belong to session `iptv-b6`** (Omar, 2026-11-26 ~00:35, in that session's tab, relayed to leg 164). It holds the Samsung today and overnight (step 42's 8 h soak). It works in its own worktree under D:/tmp, with its own branch and PRs off main, and messages its results and PR numbers for the relay to record here. Its steps: 39s7's TV run plus the watchdog code, 39s4 (the start order and the measurement), 40g(e), step 21's zaps and soak, and step 42's Samsung part. Relay legs skip these, keep to 51–52, and still run no `pnpm tv`, sdb or `pnpm device` against the Samsung.
  - **Omar's answers (2026-11-25, via iptv-df; his rule: "faster without losing quality or features"). Don't stop for these again:**
    - **Speed-ups.** (1) Right after 40e merges and before 40f: slim RELAY.md in ONE docs-only commit (CI's changes job runs nothing for it): move every ticked step's detail (refinements, gates, notes) and the older progress rows, verbatim, to `docs/relay-archive.md` under the step ids as headings (`grep "step 25c"` must still find them); RELAY.md keeps objective, DoD, each finished step as one line (PRs, commits, pointer to its archive heading), every open step in full, Omar's parallel track and the last ~15 log rows; target under ~100 KB; check no open step loses text. (2) Combine: 40g's `pnpm tv` fixes in 40f's leg; all of step 44's documents in one leg.
    - **40e (built in leg 158 to this):** our keyboard opens by default in every text field, with a key that hands over to the TV's own keyboard; QWERTY plus the standard Arabic layout, not alphabetical.
    - **40f:** removing a source removes its channels from favourites lists and from locks; the confirm dialog names how many favourites go; re-adding the source later starts fresh.
    - **39s4:** "biggest gain, then accept": reorder the start (open the last channel's stream first), measure on the Samsung, accept the number reached if it is a clear gain; one leg. Baseline (store build, debug launch via `pnpm tv inspect`, marks from navigation start, 3 cold launches, ms): `DOMContentLoaded` 3433/2860/2833; `lablo:resume` 7435/5274/5272; `lablo:resume-frame` 11676/8098/8120; `lablo:live-ready` 40-60 ms after resume.
    - **43:** large text = ONE "Larger text" on/off row in Settings (about +25% text, layouts fitted, en and ar), not three sizes. Captions: add a background box (none / dark / solid) and text-colour presets to today's size and timing. Evidence (Samsung S11, Voice Guide on, session tizen-UA32T5300AUXEG-20261125-162733-ap43): `focus-reading` (DOM focus + `aria-label`) and `live-reading` (`aria-live`) were both read aloud, so on Tizen architecture.md §5's S11 fallback (an explicit speak) is not needed; the LG's Audio Guidance is still unrun.
    - **44:** the store listing name is "Lablo IPTV Player" (LG and Samsung); the app's title on the TV stays "Lablo".
    - **41:** the 2018 low tier goes through Samsung Remote Test Lab, not a bought set; that part becomes `[needs Omar]`: the tunnel so RTL TVs reach the lab server (tv-setup.md 3.2-3.6).
    - **New finding to check (step 40h, small):** on this Samsung a backgrounded app is ended by the TV (Home, another app, return = a fresh start twice: a `hidden` event, then a new session, no `visible`/`relaunch`; lab sessions ...161816, ...162733, ...163117). Anything held only in memory is lost on Home: a VOD or episode position since the last save, an open screen. Check that VOD and series positions (and anything else that must survive) are saved at `hidden`; if not, fix it. S4's suspend/restore row cannot run on this TV for the same reason.
### Phase 10: Hardening and release
- [ ] 41. **[needs TV] Performance.** **Rewritten 2026-11-28 (phase 2, Samsung 2020 and up, ADR-015):** a performance and memory pass against the S6 thresholds on the oldest supported sets. That is Omar's 2020 Samsung (UA32T5300AUXEG, Tizen 5.5, Chromium 69) and the LG, with the phase 2 build (all features in).
  - Since ADR-015 no `low` tier by year remains. **Decided in step 60 (ADR-015): no memory signal.** The 32" Samsung reports `deviceMemory` 1 and passed every tier-gated S6 check in `full`, and an unknown year and engine now give `full`. A lighter tier comes back only if this step measures a TV failing a tier-gated check (the guide's window, the duty cycle, posters, motion).
  - Measure cold start to the last channel with the phase 2 main.js, the licence check off the start path, and the alert host and extras worker idle.
  - From step 25c (architecture.md §4, "Built in step 25c"): the guide's two days back with archive marks, each press within 150 ms over channels with catch-up; the marks drawn; holding LEFT across a day; two past days of a large guide with catch-up channels within the tier's memory.
  - From step 25d (architecture.md §1.2, "Built in step 25d"), on each TV: a catch-up's position (an HLS archive's and a TS timeshift's media time must start at 0 at the URL's start, or "Aired at" is off); RIGHT inside an HLS archive (AVPlay `seekTo`, webOS's `<video>`); a seek by URL's reconnect time; the remote's PLAY and PAUSE keys (webOS maps both to one toggle); a programme's end card from a real archive.
- [ ] 42. **[needs TV] Resilience.** 8 h soaks, network-drop tests, update-in-place data survival on both platforms.
  - 2026-11-26 (`iptv-b6`): **update in place passed on the Samsung** (profile, sources and catalog kept). Still to do: the 8 h soak (Samsung and LG), network drops, the LG's update in place.
- [x] 43. **Accessibility.** Leg 162 (Omar chose option 1: lazy budget 150 to 200 KB). Settings › Player rows 9-11: Caption background (Dark/None/Solid), Caption colour (White/Yellow/Cyan/Green), Larger text (+25% via tokens.css `html[data-large-text]`), kept in `player.options` (`captionBg`, `captionColor`, `largeText`); `player/appearance.ts`. Voice Guide on Tizen needs nothing more (S11 evidence); Magic Remote pointer was built in step 11b. The LG's Audio Guidance is still unrun (`[needs TV]`).
- [x] 44. **Store documents.** Leg 162: drafts in `docs/store/` (README index; en/ar listings, screenshot rules and method, LG UX scenario + self-checklist answers, Samsung UI Description outline + tester notes, test-server runbook). The real screenshots, the PPTX, LG's current checklist re-map and the test-server deploy wait for step 47 / Omar.
  - en/ar store copy, test-pattern screenshots, LG UX scenario + self-checklist, Samsung UI Description PPTX + tester notes.
  - The LG listing's minimum is webOS 5.0 (2020, ADR-012). `requiredACG` is already in the manifests and build-checked (step 16a).
  - **[needs Omar]** public test-server deploy.
- [x] 45. **Release engineering.** Leg 163: versioning was already one source (`apps/tv/package.json` to both manifests and About); signed packages: webOS `.ipk` and Tizen `.wgt` code already exist in `package.ts` (the `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`, Omar's); new `pnpm release:check` (`tools/build/release-check.ts`, `src/release-check.ts`): legal gate, version consistency, store-doc placeholders, tracked keys/packages/env/secrets/TV address, then `build:tv --release` and the `.ipk`. Fails today on counsel's text, `<official domain>` and the test-server placeholders, as intended. Runbook: tv-build.md "The release checklist".
- [ ] 46. **[needs Omar] Beta.** Native Arabic review and a closed beta (10–30 users in GCC + North America).
  - **Phase 2 (2026-11-28):**
    - The beta runs the phase 2 build.
    - Each tester gets a free lifetime licence: a voucher from step 71d's CLI.
    - The kit (`docs/store/beta.md`) adds three checks: the trial countdown, the lock with a short trial set by voucher, and purchase in each store's sandbox.
    - It also adds native reviews of French (Canada) and Spanish (US).
    - Testers' TVs are 2020 and newer on both brands.
- [ ] 47. **[needs Omar] Store submissions.** LG (US, AE, SA, KW, QA, BH, OM) and Samsung US. Samsung GCC/Canada follow once the Partner contract is signed.
  - LG: webOS 5.0 and newer (ADR-012); Samsung: **Tizen 5.5 (2020) and newer** (ADR-015, 2026-11-28; was Tizen 4.0).
  - **Phase 2 (2026-11-28):**
    - **The listings describe a paid app:** a 6-week trial, then a 1-year pass or lifetime, 5 TVs (step 85).
    - **Each store's lock is switched on in the signed config only after that store has approved payments.**
    - **Samsung Checkout most likely needs Partner status** (docs/PLAN-2.md §4). Until the Samsung Gulf contract is signed, Samsung US may ship with the lock off.
    - **Reviewers get** a voucher, a test card and test buyers (Samsung), and the Paymentwall test route (LG).

**Work that needs no TV** (Omar 2026-11-25, in leg 163's tab: "Proceed to what doesn't need the tv now"). Legs take these in order while the TVs are busy; the TV parts stay in 39s7, 41, 42.
- [x] 48. **Leftovers of 43 and 45.** Leg 163 (cont.): 11/11 mutants killed (5 on 43, 6 on release-check); the player root now carries `data-caption-bg`/`data-caption-color` so e2e sees the caption look (the overlay draws only with cues, which the desktop has none of); `settings.playerHint` en/ar names the caption look and larger text. Mutation on 43 (drop `appearance.setCaptionBackground` in main's settings wiring; drop the `data-large-text` write; change the `captionBg` default) and on `tools/build/src/release-check.ts` (drop a secret pattern, a placeholder, the `.env.example` allowance, the 0.0.0 rule); `settings.playerHint` (en/ar) names captions and larger text. Done when: every mutant killed (or noted equivalent), unit/e2e pins updated, PR merged on green CI.
- [x] 49. **39s7 prep: the held-socket probe in the lab (no TV).** (**Done in leg 164: PR #194 merged as `dd19cba`**, with step 50; CI green after one rerun of the `media` flake.) A new S4 lab row that, while a stream plays and the mock provider holds the socket (`live-outages`), samples every candidate signal once a second (`getStreamingProperty` CURRENT_BANDWIDTH, GET_LIVE_DURATION, IS_LIVE, AVAILABLE_BITRATE; `onbufferingstart`/`onbufferingprogress`; `getCurrentStreamInfo()`; `getState()`, `getCurrentTime()`) and reports which ones change at the outage. On webOS/desktop the row reports "n/a". So the TV run is one lab launch when Omar frees the Samsung. Done when: unit tests with a fake AVPlay (the sampler, the report), lab e2e on desktop, runbook line, PR merged. The watchdog change itself stays in 39s7 (needs the TV's readings).
  - **Refined and built (leg 164), PR #194:** (1) the held socket is the mock's new `/__lab/media` item `outage-ts` (`stall:after_ms=30000:outage_ms=30000`, `LAB_OUTAGE`): `live-outages`' fault on the URL, so the row needs no scenario switch and runs under any. (2) The row (`apps/tv/src/lab/held-socket.ts`, id `held-socket`) sits in S4 before `suspend`; it needs nobody, so the run at launch has it (about 90 s); off Tizen S4's guard skips it with the rest. (3) Polled once a second: `getState`, `getCurrentTime`, `getStreamingProperty` `CURRENT_BANDWIDTH`/`GET_LIVE_DURATION`/`IS_LIVE`/`AVAILABLE_BITRATE` (Samsung's AVPlay reference: READY, PLAYING, PAUSED only; the four the method lists), `getCurrentStreamInfo`, the last `oncurrentplaytime`; counted: `onbufferingstart`, `onbufferingprogress`, `onbufferingcomplete`, `oncurrentplaytime`, `onevent`, `onerror`, `onerrormsg` (Tizen 6.0+), as raw `signal` events from the lab's AVPlay player. (4) Phases from the fault's numbers: before (2 s after the first frame to the stop), drain (10 s from the buffer), outage (frozen for sure), reconnect (10 s), after (to 84 s, before the next stop). A callback is judged from the stop (one that fires once as the buffer runs dry counts; one that fires only when the provider closes the socket does not), a polled value once the picture is surely frozen. (5) A change: moving then still or the reverse, a new value while still, a clock's rate or a level halved or doubled, a callback starting, stopping or 3× faster or slower; the note says which changed and whether each was back after; every sample is in the record (`value.columns`, `value.samples`). (6) The lab's check rows 60 to 56 px so S4's twelve fit. (7) Not covered: HLS (the Samsung's case was TS) and the app's buffering parameters, which the lab's player does not set (39s7 reads the app on the TV). Gates: unit 1050 in lab, mock, platform-tizen, tools/engines; `e2e/lab.spec.ts` 8/8 (a new test runs the row in the Tizen lab bundle with a scripted `webapis.avplay` on a 6 s outage); mutation 33/33 (one gap closed: a callback still changed after); lint, typecheck, `build:tv` (app bundles unchanged).
- [x] 50. **Small fixes from the handover list (no TV).** (**Done in leg 164: in PR #194 with step 49, merged as `dd19cba`.**) (a) the `auto-next` `endEpisode` race behind the CI flake `auto-next.spec.ts:151`; (b) removing a source while its refresh runs ends with a generic row failure: cancel or wait for the refresh, then remove; (c) a playing test stream keeps playing after the provider's `disable-playback`: stop it. Done when: a failing test first for each, then the fix, mutation, PR merged.
  - **Built in leg 164 (commit `b39a163`):** (a) found deterministically: an `ended` fired the moment `data-movie` names the episode reaches no stream (`#stage video` has no `src` yet: the controller closes the last stream and asks the blocklist, a worker's answer, before `engine.load`), and the player stays "opening", the CI flake exactly. Fixed in the test: `endEpisode` waits for the episode's `src`; the loop's second pass fires an early `ended` on purpose (`endTooEarly`) and expects "opening". (b) Refined: main's `quiet` already held the scheduled refreshes (dispose cancels a running one) and waited for the slot, so no removal fails today; the hole was the one on/off hold: the first holder to finish (the phone's or the TV's add, a login's refresh) started the refreshes again under a removal still waiting, which then waited out a whole refresh nobody cancelled. Fixed: `apps/tv/src/data/refresh-hold.ts`, holds nest (`hold`, `quiet`, `holders`); the gate's resume starts nothing under a hold. The old switch is mutant 1 and fails the new tests. (c) `connection-check.ts`: an `effect` on the host's `link()` (main's reads the config's refusal) stops the test stream when playback is turned off; the bar says "Playback is turned off" (`player.refused.title`, phase `off`) until Close; Close drops the "Test stream" button. Gates: unit 769 in settings + data, e2e `auto-next` 4/4 (en, ar, twice) and `connection-check` 6/6 (a new en step), mutation 12/12, lint, typecheck, `build:tv` main.js 492.8/500, settings.js 151.0/200.
- [x] 51. **Keyboard polish (no TV).** (**Done in leg 165: PR #195 merged as `5c10f35`**, CI green after one rerun of the `media` flake `epg-declared-300mb`.) (a) a text field low on the screen sits under our keyboard panel: scroll it above the panel; (b) a caret in the field while our keyboard types (main-safe CSS, physical only, no `gap`). Done when: unit + e2e (en, ar), a screenshot checked by eye, PR merged; the TV look joins Omar's "3a" checks.
  - **Built in leg 165 (commit `31519e1`):** (a) the keyboard lifts the body's child that holds the field (`closest('.z-field')`, then up to the body) with `translateY` until the field and its note line sit `LIFT_GAP` (24 px) above the panel; recomputed on each page of keys (four or five rows), from the field's unlifted bottom; put back on close or on another field. (b) `TextEditor.typing` / `FieldEditing.typing` (the hand-over to the TV keyboard clears it and notifies; `bindEditor` keeps it in a signal); `TextField` draws the text (dots for a password, `maskText`) with a blinking caret at its logical end and sets the input to zero width (still focusable for the hand-over). (c) Found while building: a long text showed its start; now the box runs opposite to the text (`dir`), so the spill goes out at the text's start and its end with the caret stays in sight, in the field and on the panel's line (side borders in the line's colour, so the spill is cut inside them). Gates: unit 5383 (ui + tv app), e2e `keyboard.spec.ts` en/ar/en-XA (lift and reset, caret place, long link's end, clip by hit test, hand-over) and 32 specs with fields; mutation 38/38 (`artifacts/mutate51.py`; one gap closed with a growing-panel test); lint, typecheck; `build:tv` main.js 493.9/500 (+1.1 KB, no new polyfill). Screenshots checked by eye: the lifted password field (en, ar), a long link with its caret (en, ar). Not done: the TV look (Omar's "3a").
- [x] 52. **46 prep: the beta kit (docs only).** (**Done in leg 165: PR #197 merged as `5dc344a`.** `docs/store/beta.md`: Samsung's store Beta Test reaches only 2021+ TVs in the app's service countries (a Public Seller: the US only); LG's Alpha Test needs a commercial contract; so Developer Mode installs for GCC testers and older TVs, the route per store left to Omar at 46. All 43 quotes checked word for word on the official pages, 16 links answer 200, two forum claims marked unconfirmed.) How testers get a build before release on LG (Seller Lounge) and Samsung (Seller Office beta test), from official pages with quotes; the invitation text (en/ar); the feedback questions; what Lablo collects during a beta (the telemetry step 33b); a checklist for Omar. Done when: `docs/store/beta.md` with sources, linked from `docs/store/README.md`, PR merged. The beta itself stays 46 `[needs Omar]`.

**No-TV fixes, round 2** (Omar 2026-11-26, in leg 165's tab: "1", adding these as steps 53+ and going on; the list came from the handovers' "later fixes").
- [x] 53. **The `epg-declared-300mb` CI flake.** **Done in leg 166: PR #199 merged as `93b6786`** (commit `42a6b02`): budgets in calibrations, medians of 9 (store 2.5, first 0.9, each search 0.33); the media job passed at the first run (store 1.06, first 0.51); 10 local runs under 14 busy cores passed; `LABLO_SLOWDOWN=3` fails all three. Method: memory timing-budgets-calibrated; the test's own comment has the measured ranges. `test/epg-declared-300mb.media.test.ts:116`: storing 5,000 declared channels must take ≤ 60 **ms** (`LIMIT_MS.store`; earlier handovers said "s" by mistake). CI runners took 61.7, 70 and 89 ms (PRs #194 and #195), and each time cost a `rerun --failed` of the media job. All three of its budgets flake (memory iptv-ci-media-ffmpeg-apt): the store at 74.1, 74.5, 63.7, 86, 62 and 61.7 ms against 60; the first search at 28.6 and 22.0 against 20; a search at 5.53 against 5. Fix all three, not only the store. Refine first: what the 60 ms guards (the S6 budget it came from, step 24 or 25's archive entry), whether the store time is best-of-N like the searches beside it (it is a single run), and the runner's spread. Then make the check stable without making it blind: best of 3 for the store too, or a budget scaled by a calibration loop as `e2e/throttled` does (memory: iptv-throttled-e2e), with the local budget kept. Done when: the test passes 10 runs in a row locally under CPU load, the media job passes on the PR without a rerun, a seed that makes the store 3× slower still fails, PR merged.
- [x] 54. **Media job only when media code changes.** **Done in leg 166: PR #199 merged as `93b6786`** (commit `b08a638`): `.github/scripts/changes.mjs` (media for core, crypto, data, player, platform-api, platform-browser, protocol and the media paths; not ui, platform-tizen, platform-webos or the screens), `test/ci-changes.test.ts` (recorded PRs, a new package must be listed; 8/8 hand mutants killed), a nightly `schedule` at 01:17 UTC running media alone on main, mock-provider.md "Validation". `.github/workflows/ci.yml`'s `changes` job runs `media` for any `^packages/[^/]+/src/` change, so a UI-only PR (like #195) pays its ~10 minutes and its flakes. Narrow it to the packages the media tests exercise (find them: the imports of `test/*.media.test.ts`, `e2e/*-media.spec.ts`, `pnpm lab:media`; likely `core`, `data`, `player`, `platform-*`), keep `shared` and the test-file rules, and add a nightly `schedule` run of the media job on main so nothing goes unrun for long. Done when: the filter's own test or a dry run of the `changes` script on recorded file lists (a UI-only diff says `media=false`; a `packages/data/src` diff says `true`), the schedule in the workflow, a runbook line (tv-build.md or the CI section), PR merged with CI green.
- [x] 55. **Done in leg 167: PR #200 merged as `eb47dde`** (commit `7d24ffa`; CI 11/11 once Omar made the repo public again). **Player settings' accessibility rows on a page of their own.** Settings › Player has 11 rows; rows 9–11 (Caption background, Caption colour, Larger text, step 43) move to their own page, opened from one row at the end of Player settings (en/ar/en-XA words from the catalogs; the page in settings.js, lazy budget 200 KB). Refine against `apps/tv/src/settings/player-settings.ts` and memory iptv-player-settings-rows (which tests pin row counts and positions) first. Done when: unit and e2e in en and ar (open the page, change each of the three, Back returns to the row), `e2e/accessibility.spec.ts` and the player-settings pins updated, a screenshot checked by eye, mutation, PR merged.
- [x] 56. **Done in leg 167: PR #200 merged as `eb47dde`** (commit `56e6da5`; the run on Omar's LG is on his "At the LG TV" list: `pnpm tv inspect --webos tv`, then `screen`/`eval`/`marks`/`soak --webos`). **`pnpm tv` on webOS (code; the LG run waits for Omar).** `tools/tv` drives the Samsung (sdb, the inspector, `eval`, `screen`, `soak`); on the LG the same commands should go through `ares-inspect`'s port (tv-setup.md §3.7 says webOS is untried; handover: "`pnpm tv eval --port N`, `screen` and `soak` through `pnpm device inspect webos tv`'s port"). Refine against `tools/tv/src` and `tools/device` first (tools never import each other: memory iptv-tools-test-gotchas). Done when: unit tests with a fake `ares-inspect` and a fake inspector socket, tv-setup.md updated, mutation, PR merged; the run on Omar's LG joins his "At the LG TV" list.
- [x] 57. PR #202, merged as `2cb74f2` (leg 168). Proven on the public runners only: Omar made the repo public again ("2", 2026-11-27) after GitHub billing refused the private run; on 2-vCPU runners only the fixes' causes are shown (leg 167's logs), not a green run. Commits: `ed8eab9`. **CI on a private repo: the throttled job on 2-vCPU runners, before the next merge** (Omar's "2" of 2026-11-26: keep the repo private, the nightly media run off, this fix before the next merge). Private repos run `ubuntu-latest` on 2 vCPU / 8 GB (Node's default heap 2096 MB): `search-throttled.spec.ts`'s Playwright worker dies out of memory every run, and guide/movies timings fail some runs (a press 178 ms against 150; posters started 1-11 ms after a key in the full tier), on main's own commit too (leg 167's rows). Leg 167's probe: with `--max-old-space-size=4096` the search spec only misses its 300 ms estimate by 11 ms. Refine first: the worker's memory (the 200k catalog in the spec's mock; can it be smaller, or the heap raised for e2e only?), and what competes for the 2 cores while the throttled specs time (the Vite dev server compiling, the mock, the test worker), e.g. a built bundle instead of the dev server, or budgets in calibrations as step 53 did (memory timing-budgets-calibrated). Probe on a scratch `on: push` branch (billed minutes now: keep the rounds few). Done when: three runs in a row of the throttled job pass on the private repo's runners, the budgets still fail a slowed build (`LABLO_SLOWDOWN` or the specs' own can-fail tests), mutation of any changed budget code, PR merged.
- [x] 58. PR #203, merged as `832d9c4` (leg 170; CI 11/11 on the second run). Commits: `7dafdc0`, `d1a7466`, `a461d02`, `f6b405a`, `015c4fd`, `c1768a1`. Checked on the LG in leg 170 (`artifacts/lg-58-01..30.png`): Settings top and bottom, Player, Accessibility, Live TV, search with results and the keyboard, en and ar, normal and Larger text; every line in its box, the icon keys drawn, the Guide dot clear; every `pnpm tv` command ended by itself. **Fixes from the first LG session (leg 168, Omar's LG OLED55A1PVA, webOS 6, firmware 03.60.96).** Found by driving the store build on the TV from the PC: `pnpm tv inspect --webos tv` holds the tunnel; CDP `Input.dispatchKeyEvent` (keys 37-40, 13, 461) and `Page.captureScreenshot` both work on webOS 6 through it (`artifacts/lg-drive.ts`: `screen`, `keys`, `type`/`tap` on the app's own keyboard, `shot`, `eval`; screenshots `artifacts/lg-01..20.png`).
  - (a) **Text overflows fixed-height rows** (the main one). Settings rows are 120 px (`settings.css` `.settings__row`), search results 88 px (`SEARCH.rowHeight`), both virtual lists with a fixed pitch. Step 55's longer Player hint ("…buffering and larger text") wraps to two lines at the normal size and spills out of its row (on the desktop too: the font is bundled, so the metrics match). With Larger text (step 43: fonts about +25%, row pitches unchanged) Channels and Player overflow in Settings (the focus border crosses the second line) and every search result's second line is clipped, in en and ar. accessibility.spec.ts only checks rows are in the safe area. To do: an in-page overflow detector (a text box outside its row's box), run over every screen in en/ar at both text sizes in desktop Chromium; fit what it finds (a pitch that grows with Larger text where text grows, or one line with an ellipsis where a hint may be cut; `fits()`/`*_VISIBLE` follow the pitch); keep the detector as an e2e check so it can't come back.
  - (b) **The keyboard's backspace key draws an empty box** on every layout: Lablo Sans has no ⌫ (U+232B); ⇧ and ⌨ render. Draw it without a font glyph (inline SVG or CSS) or use one the bundled font has; a unit test that every action key's glyph is in the font's character set.
  - (c) The live header's "Guide" chip: its green dot sits on the "e".
  - (d) `pnpm tv eval|screen|marks|soak --webos` do their work but never exit: through ares-inspect the WebSocket's close handshake never completes (readyState stays 2, the TCP socket stays open; `artifacts/probe56-exit.ts`). End the process when a command ends. Add `pnpm tv keys --webos <keys…>` and `pnpm tv shot --webos <file>` (what lg-drive.ts does), so later legs check the LG without Omar.
  - Not fixable here: **Audio Guidance is not offered on this TV** (no row in Accessibility, a long press on mute opens nothing; the setting reads `off`, LG's TTS answers 8101, `setSystemSettings` is refused to a Dev Mode app). It needs another LG (`[needs TV]`). The test stream shows only once step 34's config names one.
  - Done when: the overflow check green in en/ar at both text sizes; unit tests for (b) and (d); mutation of the detector and the exit; LG screenshots show (a)-(c) fixed (Omar leaves the TV on in Lablo; no remote needed); PR merged (the repo public only while CI runs, memory iptv-repo-public-lablo).
- [x] 59. **Merged in PR #204 as `daa8d58` (leg 172); the LG's 2 h soak under `live-outages-hls-404` and with both containers working waits for the TV (step 21).** **The retry ladder gives up when its switch to the other container fails at once** (found by 21L on the LG, leg 171). Three times under `live-outages` (25 s down, 60 s into each live response) with the live `.m3u8` failing (404 from a local copy of the scenario; 403 when the account allowed `ts` only but the player still held both URLs): "Your provider isn't sending this channel" (`PRV-UNREACHABLE`) 4.0–4.6 s after the stream came back, and the `.ts` that played until the outage was never tried again. The page's media events each time (docs/spikes/results.md, "From the LG TV (2026-11-27)"): the data stops; the picture freezes about 2 s later; at 12 s of buffering the watchdog reopens `.ts` (held by the outage); the open timeout (10 s) switches to `.m3u8` 0.4–0.9 s before the outage ends; the `<video>` reports the 404/403 as `MEDIA_ERR_SRC_NOT_SUPPORTED`, which `mediaError` (packages/player/src/html5-engine.ts) maps to `network` by design (it may be an HTTP error); `RetryLadder.plan` (packages/player/src/ladder.ts) then reopens the failed `.m3u8` with backoff (`current = failed`: 1 s, 2 s), and the fourth attempt in 60 s gives up. So with a provider whose `.m3u8` fails, any outage that outlasts the reopen (about 24 s after the data stops) ends on the card though `.ts` is back. With the `.m3u8` working the same outage ends on HLS; with one URL (`ts` only) every outage ended by a backoff reopen of `.ts` (21L's run 3).
  - (a) **The ladder:** after the switch rung, a URL that hasn't shown a frame in the session and fails before showing one should hand the next attempts back to the URL that last showed a frame (or the backoff reopens alternate between the two), so a `.m3u8` that never played doesn't take the last attempts. Refine against `ladder.ts`'s rules 1–3 (RELAY 20a, 39s2, 39s7) and its tests first; AVPlay's path must keep working (on the Samsung an HTTP 404 is `http`, definitive).
  - (b) **The player's formats after a login given again:** on the LG, Settings › Sources › "Change server and login" › Save stored the account's new `allowed_output_formats` (`ts` only), yet the next outage still switched to `.m3u8` (403); after a relaunch it didn't. `sourceAdded` → `readFacts` (apps/tv/src/main.tsx) should re-read them: find why it didn't (the order against the store's write, or a path that never calls it).
  - Done when: failing tests first (the ladder: a framed `.ts`, a stall, the reopen times out, the switch to `.m3u8` fails as `network` before a frame → the next plan opens `.ts`; (b) a test of the re-read after a login given again), the fixes, an e2e under `live-outages` with the live `.m3u8` on 404 (a fixture scenario: update `faults.test.ts`' list and the runbook table) that recovers on `.ts` after the outage, mutation, PR merged.
  - **Built in leg 172** (architecture.md "Built in step 59"):
    - (a) `RetryLadder.recovered(candidate, first)` records the URL that showed the frame; past the rungs the backoff reopens it while it hasn't failed definitively (before any frame: the URL that failed). Commit `03d0f83`.
    - (b) found three gaps, not one: the login's refresh compared bytes, and another account's lists on the same server are the same bytes, so it ended `unchanged` with the OLD login's URLs (`refreshSource` now forces a rebuild); the query worker kept the sources' metas from its last load, so even a re-read after `unchanged` saw the old formats and the schedule the old check time (`DataEngine.refresh` has it reload after `unchanged`); the schedule re-read the facts only after a commit (`onFacts`). Commit `398c5ad`.
    - The fixture scenario `live-outages-hls-404`. **No e2e reaches the ladder's path:** Playwright's Chromium plays no TS (the `.ts` is `unsupported`, definitive, rule 3), so the controller's fake-engine test is the proof, and the LG soak the real one. Then, with Omar's word and the LG on, the full 2 h LG soak under that scenario and once with both containers working (21L's way: `pnpm tv soak watch --webos`, the page's event recorder, the mock's log timestamped; results.md "From the LG TV (2026-11-27)").

### Phase 11: phase 2's enabling work (docs/PLAN-2.md §6.0)
**Standard done, for every step in phases 11–19.** Each step's "Done when" says "standard done" plus its own items.
- **Before building:** refine against the files the step names, and write into the step what that changed.
- **Tests:**
  - failing tests first, then the change;
  - unit tests;
  - mutation of new logic, with the hand list written before the run.
- **UI:**
  - e2e in en and ar;
  - the text-fit check (`e2e/text-fit.spec.ts`) for every new screen and row, at both text sizes;
  - a "press these keys" list for Omar.
- **Budgets:** main 500 KB, each lazy file 200 KB, each worker 150 KB. The sizes go in the progress row.
- **Data that crosses our server:** sealed on the device, plus a "no plaintext" test over every new row and object (`e2e/no-plaintext.ts`'s pattern).
- **Row or list CSS changes:** run `pnpm verify:engines --self-test` on the oldest engine before CI.
- **Merge:** PR merged on green CI, with a merge commit and the branch kept. The repo is public only while CI runs (memory iptv-repo-public-lablo).
- **`[needs TV]` sub-steps:** run only when the TV answers by itself. Otherwise they go to the handover's "Checks for Omar" and the leg goes on.

- [x] 60. **Samsung 2020 and up (ADR-015), and phase 2's bookkeeping.** Omar's decision 5. 1 leg. **Done in leg 173** (PR #205 as `b37d1d8`): ADR-015; `required_version="5.5"` checked by `checkConfigXml` (build and `release:check`); the `low` tier kept as a seam with no supported TV in it (no memory signal: the 2020 Samsung reports `deviceMemory` 1); an unknown year and engine give `full`; the store pack and beta kit say 2020; step 16 closed.
  - **Refine first against:**
    - ADR-012;
    - `platforms/tizen/config.xml` (`required_version="4.0"`);
    - `packages/core/src/device.ts` (`deviceTier`) and `packages/platform-tizen/src/device.ts`;
    - `tools/build/src/release-check.ts`;
    - `docs/store/samsung-submission.md`, `beta.md` (lines 17, 107, 130 and 186) and the listings;
    - `docs/testing-without-tvs.md`;
    - results.md's "Still to run".
  - **ADR-015** amends ADR-012's "Samsung keeps 2018": Samsung needs Tizen 5.5 or newer. It also says what the `low` tier means now: a memory signal, or nothing. Decide by what each code path that reads the tier does with the 2020 Samsung's numbers in results.md.
  - **The manifest and docs:**
    - `required_version` becomes 5.5, with a build test that pins it;
    - the store pack and the beta kit say 2020, in en and ar;
    - `release:check` knows the new line.
  - **Close step 16:** mark each row of results.md's "Still to run" as run, moved to 21, 41 or 42, or not needed. Then tick 16.
  - **Refined in leg 173 (before building):**
    - **What reads the tier, and the 2020 Samsung's numbers** (results.md, run `scyp` in the `full` tier):
      - the guide's window (`EPG_WINDOWS`, `packages/core/src/epg-guide.ts:65`; `GUIDE_DAYS`/`GUIDE_REACH`, `apps/tv/src/guide/guide-state.ts:107-113`; the ingest's basis, `packages/data/src/epg-ingest.ts:195`): full keeps 7 + 7 days and 1,000-character descriptions. The Samsung kept 668,536 programmes in 202.8 s (≤ 4 min) inside its 88 MB quota;
      - the 50/50 duty cycle (`LOW_TIER_DUTY`: the ingest and guide services, `engine-loader.ts`, `refresh-scheduler.ts`, `main.tsx:755`, the hello screen's DataPanel): without it the Samsung ingested 200k items in 69.7 s (≤ 90 s), with keys during the refresh at median 62 ms, slowest 129 ms (≤ 200 ms). The duty cycle would about double the ingest, to ~140 s: a fail;
      - posters (`POSTER_TIERS`, `apps/tv/src/movies/posters.ts:32`, home and movies): no Samsung number; Omar's checks by eye on 2026-11-26 found nothing;
      - motion (`[data-tier='low']`, `packages/ui/src/styles/tokens.css:88`, set by `main.tsx:103`): no number;
      - telemetry and diagnostics (`app_start.tier`, `probes.lowTier`; `packages/protocol/src/telemetry.ts:30`): records only;
      - the lab (the battery's 4 s TS first-frame limit on low, `battery.ts:407`; S6's `lowTier`): the lab only.
    - **The memory signal:** S0 recorded `navigator.deviceMemory` = **1** on the Samsung (sessions `wpev`, `cvj5`, `scyp`) and 2 on the LG. A "1 GB is low" rule would put the very TV that passed in `full` into `low`, so there is no memory signal.
    - **A gap found:** Tizen's user agent has no `Chrome/` token (the TV's: `… (KHTML, like Gecko) 69.0.3497.106/5.5 TV Safari/537.36`). So a Tizen newer than `TIZEN_RELEASES` (10.0, the 2026 sets) reads no year and no engine, and `deviceTier` answers `low`. With both platforms at 2020 and up, an unknown set is newer than the tables: `full`.
    - **The decision for ADR-015:** the tier stays (the type, the limits, `?tier=low`, the telemetry field) as the seam step 41 may use; `low` now means a set below the minimum (a developer install, the harness's Chromium 53/56 until 61b); year and engine unknown → `full`.
    - **Lines naming Samsung 2018 that change here:**
      - `platforms/tizen/config.xml` and `checkConfigXml`, which `release:check` runs;
      - `docs/store/samsung-submission.md:3`;
      - `docs/store/beta.md` 12, 17, 26, 107 (en), 130 (ar) and 186;
      - `docs/testing-without-tvs.md` (a note at the top: the 2018 set and the RTL route are no longer needed);
      - results.md's devices table and "Still to run";
      - PLAN.md 22, 157 and 340;
      - architecture.md 72, 1150, 2800, 2804, 2823, 2709, 606 and 610;
      - `docs/runbooks/tv-setup.md:14`;
      - the comments in `packages/core/src/device.ts` and `posters.ts`.
      - The listings name no year.
    - **Left for step 61:** the build's Chromium 53 target, the harness's 53 and 56, CLAUDE.md, old-engines.md, and the gates' and engines' comments. Progress rows, the archive and the "a 2018 TV is slower" estimates in code comments stay as history.
  - **Done when:** standard done; ADR-015 is listed in docs/adr/README.md; step 16 is ticked.
- [x] 61. **Retarget the TV build to Chromium 68.** Omar's decision 6. 3–4 legs. **Done in legs 174–176** (61a–61d; PRs #206–#209).
  - **Refine first against:**
    - `tools/build/src/bundle.ts` (Babel `preset-env {chrome: 53}`, core-js `usage`) and `tools/build/package.json`;
    - `tools/build/src/syntax-gate.ts`, `css-gate.ts` and `budgets.ts`;
    - ADR-003, and ADR-012's "Later cleanup";
    - CLAUDE.md's "Chromium 53 cheat sheet" and its commands table;
    - `tools/engines` (`src/engines.ts`, `verify-engines.ts`) and `docs/runbooks/old-engines.md`;
    - `.github/workflows/ci.yml` (the `engines` job) and `test/ci-changes.test.ts`;
    - HANDOVER's main-safe list;
    - memory iptv-tv-bundle-polyfills.
  - [x] 61a. **The build.** **Done in leg 174** (PR #206 as `ed36567`, CI 9/9): `TV_TARGETS` chrome 68, the syntax gate ES2019, the CSS gate Chromium 68's, the worker realms and build fixtures at 68, CI's `engines` matrix `chrome68` only. main.js Tizen 496.6 → 470.6 KB (−26.0, so **61d is due**), every worker −33 to −41 KB; the table is in architecture.md §4 item 8.
    - Babel and core-js target Chromium 68.
    - The syntax gate moves to ES2018. Chromium 68 has all of ES2018. `Array.prototype.flat` arrives only in 69, so ES2019 library methods stay polyfilled or avoided.
    - The CSS gate allows grid, and still refuses flex `gap` (Chromium 84) and logical properties (Chromium 87).
    - Make a size table, before and after, for main.js, settings.js and every worker on both platforms.
    - **Done when:** standard done; the table is in the progress row and in architecture.md.
    - **Refined in leg 174 (before building; Babel's `@babel/compat-data` 7.29.7, `core-js-compat` 3.51.0, `caniuse-lite` 1.0.30001820, all read from node_modules):**
      - **Babel stops transforming** (13 plugins): async functions (Chromium 55), object rest/spread (60), the regex `s` flag (62), async generators (63), named groups and `\p{}` (64), optional catch binding and JSON strings (66). It still transforms `?.` and `??` (80/91), class fields (74), numeric separators (75), `export * as` (72), logical assignment (85), private methods (84), static blocks (94).
      - **core-js drops 39 polyfills** (292 → 253 by target, before `UNUSED_POLYFILLS` and usage): `es.promise` and `promise.finally`, `es.regexp.constructor`/`exec`/`dot-all`, `es.string.replace`/`split`/`trim*`/`pad-*`, `es.array.iterator`, the typed-array constructors, `es.object.entries`/`values`/`get-own-property-descriptors`, `web.url`/`url-search-params`, `web.dom-collections.*`. Still injected by usage: `flat`/`flatMap` (69), `globalThis` and `queueMicrotask` (71), `Object.fromEntries`/`matchAll` (73), `allSettled` (76), `es.array.sort` (stable sort, 70), `es.json.stringify` (well-formed, 72).
      - **The syntax gate goes to ES2019, not ES2018** (decided). Chromium 68 runs every ES2019 syntax addition, and there are only two: optional catch binding and JSON strings, both Chromium 66. The code already writes `catch {` (e.g. `packages/platform-tizen/src/index.ts`), which an ES2018 gate refuses; forcing two Babel transforms back in for syntax the engine runs would only cost bytes. ES2020 stays refused (`?.`/`??`: Babel transforms them; a BigInt literal, Chromium 67, is refused too: nothing writes one). The gate's tests seed `?.` as the first refused syntax; the build test's "syntax Babel can't transpile" seed moves from a regex lookbehind (Chromium 62, now allowed) to the regex `d` flag (ES2022, Chromium 90, no Babel transform).
      - **The CSS gate at 68** (caniuse at 68): now allowed: grid (57), `display: flow-root` (58), `position: sticky` (56), `:focus-within` (60), `::placeholder` (57), `:any-link` (65), `#rgba` hex (62), space-separated colours (65), unprefixed `user-select` (54) and `clip-path` (55). Still refused: flex `gap` (84), logical properties (89 in caniuse) and `inset` (87), `display: contents` (only partial at 68), `mask`/`appearance`/`box-decoration-break` without `-webkit-` (120/83/130), `env()` and `conic-gradient()` (69), `clamp()`/`min()`/`max()` (79), `backdrop-filter` (76), `aspect-ratio` (88) and everything newer.
      - **Tests that change with the target:** the bundled-worker realms (`test/realm-support.ts`'s list becomes what Chromium 68 lacks: `fromEntries`, `flat`, `matchAll`, `allSettled`, `queueMicrotask`, `globalThis`… but not `Object.entries`, `padStart`, `trimStart`, `Promise.prototype.finally` or `BigInt`, which 68 has), and `tools/build`'s fixtures (`modern.ts`, `collections.ts`, the split fixture: their polyfill checks use an API 68 lacks).
      - **CI:** a 68-targeted build fails on Chromium 53 and 56 by design (native async functions, object spread). So this PR also sets the `engines` job's matrix to `chrome68` (with `test/ci-changes.test.ts` if it pins it): the first piece of 61b, which drops the 53/56 snapshots, their seeds and the runbook's lines.
  - [x] 61b. **The harness and CI.** **Done in leg 175** (PR #207 as `ca46296`, CI 9/9): the harness runs Chromium 68 alone (the `chrome53`/`chrome56` pins and the ES2018 seed gone; a test pins that every seeded variant fails on an engine the harness runs); the Docker image unchanged (comments only, the apt layer cached); old-engines.md and the present-tense "53/56/68" lines say 68. The CI `engines` job: 9m19s before (PR #206) and 9m20s after (PR #207), the same single engine since 61a.
    - The engines harness runs Chromium 68 only: drop the 53 and 56 snapshots and their seeds.
    - Update the CI `engines` job, `test/ci-changes.test.ts` and the runbook.
    - **Done when:** standard done; `verify:engines --self-test` is green on 68; the CI job's minutes, before and after, are in the row.
    - **Refined in leg 175 (before building):**
      - **What goes:** the `chrome53` and `chrome56` pins in `tools/engines/src/engines.ts` (positions 403380 and 433042, their SHA-256 and sizes). The harness downloads only the engines it runs, into `.cache/engines/chrome-linux-<position>.zip`, so nothing else names them; the local zips stay as a gitignored cache. `--engine chrome53` now fails as an unknown id, and `pnpm verify:engines` with no `--engine` runs 68 alone.
      - **No engine-specific branch in the walks:** every `major` the harness reads is the user-agent check (`expected Chrome 68`), `mustPass` and the lab's `NATIVE_SINCE`. What names 53 or 56 in the walks is comments: findings with their dates (kept as history) and present-tense lines such as "runs on Chromium 53/56/68" (rewritten). Kept on purpose: typing by `char` key events (`Input.insertText` is missing on 53, and the walks work the same on 68) and the `Console.messageAdded` error channel (53's only one; on 68 it costs nothing and still catches an error the Runtime domain misses).
      - **The image does not change.** Debian 9 runs Chromium 68 as it is (every engines run since step 2b), and CI builds the image from scratch on each run anyway. Taking GTK 2 and GConf (only 53/56 needed them) off the apt line would mean an hour-long local rebuild from archive.debian.org for no gain in what the harness tests (memory iptv-engines-docker-image). Only the comments in the Dockerfile and `run-chrome.sh` change: Docker's layer cache keys on instructions, not comments, so a local rebuild reuses the apt layer. The engine stays headed under Xvfb: 68's headless mode is the old headless shell, not the browser the TVs run, and the walks, the 1920x1080 kiosk screen and the screenshots are built on the headed one.
      - **Seeds:** the ES2018 seed (`seed-es2018-object-spread`, minChrome 60) is dropped: with 68 alone it passes on every engine, and the shipped build itself now runs native object spread and async functions (Babel stops transforming them at 68), so it proves nothing a real run doesn't. The ES2020 seed (optional chaining, past the ES2019 gate) stays as the syntax seed. A new test pins that every seed and every seeded variant fails on at least one engine the harness runs, so a seed can't quietly turn into a run that must pass. `no-polyfills` stays (68 fails it: `queueMicrotask is not defined`); its description names 68's gaps. 45 runs on 68 become 41 (13 must pass, 28 seeded failures).
      - **The `low` tier:** no harness engine runs it now (68 reads `full`). A `?tier=low` harness run isn't worth adding: only the browser adapter reads `?tier=low` (a TV build would need a debug override in the store adapters), the tier's paths are the same bundle as `full`'s, and e2e already runs the low tier (the guide, live and movies throttled specs and the hello screen). ADR-015 keeps the tier as a seam with no supported TV in it.
      - **Docs and CI:** old-engines.md (the intro, commands, the engine table, the image and headed lines, the self-test table and its counts; first-run notes stay as history); tv-build.md 11 and 75; the present-tense "53/56/68" lines in config.md, lab.md, results.md's harness row, tv-setup.md, and the comments of playwright.config.ts, two e2e specs, `test/tv-data-engine.test.ts` and four packages' check files; ci.yml's `engines` comments (the one-engine matrix stays, so the check keeps its name and the cache key its file hash). `test/ci-changes.test.ts` pins no matrix: unchanged. CLAUDE.md's `--engine chrome53` example and ADR-003 are 61c's.
  - [x] 61c. **The rules.** **Done in leg 175** (PR #208 as `568f544`; docs only, CI's `changes` green and the rest path-skipped): CLAUDE.md's Chromium 68 cheat sheet from probes on the 68 snapshot and a bundle probe; ADR-003 amended, ADR-012's cleanup done; the main-safe list shortened in HANDOVER; the memories naming 53 updated.
    - Amend ADR-003 (or write ADR-019), and mark ADR-012's "Later cleanup" done.
    - Rewrite CLAUDE.md's cheat sheet for Chromium 68. Keep an "avoid" item only after a probe on the 68 snapshot shows it missing or polyfilled.
    - Shorten HANDOVER's main-safe list to match.
    - Update the memories that name Chromium 53.
    - **Done when:** standard done; every line removed from the cheat sheet has its probe result in the row.
    - **Refined in leg 175 (before editing; probes in `artifacts/probe61c/`, gitignored):**
      - **Two probes.** (1) The runtime: `probe61c.html` (ES5) on the harness's Chromium 68 snapshot, in its container, as `verify:engines` starts it (`run.ts`, after leg 119's `probe33c-run.ts`): each cheat-sheet item, the "available" list, and what the main-safe list hinges on. (2) The bundle: each construct alone in an entry through `bundleIife` (Babel at `TV_TARGETS`, core-js usage, terser), against a plain baseline and against a Preact baseline (main.js's own core-js already: `es.array.push`, `reduce`, `sort`, `es.regexp.flags`, `es.symbol.dispose`, `web.queue-microtask`; settings.js `es.array.at`, `es.string.at-alternative`).
      - **Runtime results on 68:** `AbortController` a function, and an aborted `fetch` rejects `AbortError`; `Object.values`/`entries`, `padStart`/`padEnd`, `Promise.prototype.finally` native; `Intl.PluralRules('ar')` gives 0 zero, 1 one, 2 two, 3 few, 11 many, 100 other; `ResizeObserver` present and fires; CSS Grid lays out (second cell at x=50), `position: sticky` computes; `URL`/`URLSearchParams`, `BigInt`, `requestIdleCallback`, `TextEncoder` present; ES2018/2019 syntax runs (async functions and generators, object spread, the `s` flag, named groups, lookbehind, `\p{}`, optional catch binding); `?.` is a SyntaxError. Still missing: `Object.fromEntries`, `flat`/`flatMap`, `globalThis`, `queueMicrotask`, `structuredClone`, `Blob.text()`/`arrayBuffer()`, `DecompressionStream`, async iteration of a `ReadableStream` (`Symbol.asyncIterator` exists, the stream lacks it), `at`, `replaceAll`, `matchAll`, `allSettled`, `Object.hasOwn`, `loading="lazy"`, module workers (the constructor throws on `type: 'module'`); flex `gap` (CSS.supports says true, the layout ignores it: x=10), `margin-inline-start` (computes 0; `-webkit-margin-start` is supported), `inset` (computes 0); sort is unstable (V8 6.8) and `JSON.stringify` of a lone surrogate is raw.
      - **Bundle results at chrome 68** (bytes over the baseline; core-js pulled): free now: `trim` +5, `.split(` +9, regex `.test` +9, `new RegExp` +14, `for…of` +28, array spread +4, destructuring +36, object spread +6, fragments +156 (Preact's own `Fragment`), `finally` +14, `Object.values`/`entries` +13/+14, `padStart` +30, async/await +12, `Array.from` +10, `includes` +29, `Map`/`Set` +57, `replace` +16, `startsWith` +31. Still a polyfill: `.sort(` (`es.array.sort`, but already in main.js through Preact: +21 B there), `JSON.stringify` (+4,877 B over Preact), a `Uint8Array` value (`es.typed-array.set`/`sort`, +5,228), `Object.fromEntries` (+2,328), `flat` (+3,248), `globalThis` (+144), `queueMicrotask` (+3,971, already in main.js).
      - **What changes:**
        - **CLAUDE.md** (decision 6): the cheat sheet becomes Chromium 68's, from these results only: removed from "missing": `AbortController`, `Object.values`/`entries`, `padStart`/`padEnd`, `finally`, `Intl.PluralRules`, `ResizeObserver`, CSS Grid and `position: sticky`; added: `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (polyfills), `inset`, the stable sort and well-formed `JSON.stringify`, and the flex-`gap` trap. The commands table's `build:tv` (chrome 68, the ES2019 gate) and `verify:engines` lines (Chromium 68, no `--engine chrome53`, about 105 MB), and the "Done" line's ES2016 gate.
        - **ADR-003** is amended (no new ADR: the decision is the same IIFE build with gates, at a new target): the target, the gates, the harness, and the `eslint-plugin-compat` line, which never shipped (no such plugin in the repo). Its README row and ADR-012's "Later cleanup" (done by step 61, at 68 rather than 56). architecture.md §4's "Linting" line says the same.
        - **HANDOVER's main-safe list** (this leg's handover): avoid in main.js and settings.js only what still costs: `JSON.stringify`, a `Uint8Array` value, `fromEntries`, `flat`/`flatMap`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`. The rest goes.
        - **Memories naming Chromium 53:** iptv-tv-bundle-polyfills, iptv-text-fit-check, iptv-old-engine-walk, iptv-old-engine-screen, iptv-css-pipeline-gotchas, iptv-bidi-old-engines, iptv-chromium53-messageport-transfer, and their MEMORY.md lines: the commands say `--engine chrome68`; findings about 53 are marked as history.
      - **Not tested by code:** a docs-only step (CLAUDE.md, ADRs, architecture.md, memories). The gates are the probes above.
  - [x] 61d. **Only if 61a freed less than 30 KB of main.js.** **Done in leg 176** (PR #209 as `bd462c4`, CI 8/8 + media path-skipped): the Arabic catalog is `ar.js`, loaded before the first Arabic screen paints; main.js Tizen 470.6 → 420.8 KB (79.2 KB free), webOS 456.9 → 407.0; ar.js 50.9 KB. `APP_LAZY` takes several files (62a's build part). The pairing screen stays in main.js (10.7 KB minified: the next lever).
    - Catalogs other than English load on demand. ADR-011's "with two languages, loading on demand isn't worth it" no longer holds.
    - The pairing screen moves to a lazy file.
    - **Done when:** standard done; main.js has at least 30 KB free on Tizen.
    - **Refined in leg 176 (before building; measured on leg 175's 68 build, `dist/tv/tizen/main.js` 470.6 KB own code):**
      - **What each move frees.** The Arabic catalog is **50.8 KB** of main.js (52,056 bytes: the `AR` object as terser writes it, UTF-8, `ascii_only` off); English is 34.9 KB. The pairing screen (`apps/tv/src/pairing/`, all four modules) is **10.7 KB** minified (esbuild at chrome68 with everything outside the folder external): its 34.9 KB of source is mostly comments. Moving it would also cost main a façade (~1 KB: `open`/`check`/`dispose` that load the file first) and a second loading screen on two navigators (onboarding's has none today; the live one's is wired to settings.js alone, `LiveApp.tsx:150`), for ~9.5 KB net.
      - **Decided: Arabic moves, the pairing screen stays** (for now). `ar.js` alone takes main.js to about 420 KB, 80 KB free, 2.7 times the done line. The pairing screen is the next lever when main.js comes within 30 KB of its budget again; the numbers above are its case. Omar can ask for it at any time: a leg does it as its own step.
      - **`ar.js` holds `AR` only: one file per language.** Step 84a's fr and es become `fr.js` and `es.js` the same way, so a viewer loads only their language. English stays in main.js: it is the source, the fallback and the first start's. en-XA is made from English at runtime: nothing to load.
      - **The runtime** (`apps/tv/src/i18n/index.ts`): `loadLanguage(language)` loads a language's file once (a second call while it loads waits for the same one) and answers the language that will show: the one asked, or `en` when the file failed or took longer than `LOAD_LIMIT_MS` (15 s, the lazy files' limit). `appI18n(locale)` stays synchronous and **never paints a language whose catalog isn't in:** it gives English in the same region instead (`ar-SA` → `en-SA`, left to right), so no screen can show Arabic layout with English words. A failed file is asked again next time (the AMD loader drops a failed tag). packages/ui's `Catalogs.ar` becomes optional, its keys falling back to English, as a safety net.
      - **Where the language is first known, and what shows meanwhile.** Every root that sets `<html lang dir>` waits for its catalog before it paints in that language, behind the spinner it already shows:
        - the live screen (`LiveApp`): the profile's language, else the TV's; on Settings › Language's switch the old language stays painted until the file is in (a few tens of ms from the TV's storage), then everything switches at once;
        - onboarding (`OnboardingApp`): always `ar` too, because its first screen shows both languages' "Choose your language" (a language whose catalog failed is left off that screen);
        - the backup look-up and "Welcome back" (`BackupStartApp`): always `ar` too, because "Welcome back" is in the restored language, known only after the restore, and is never drawn in the TV's language first (step 32d1);
        - the gate (`GateApp`): the TV's language (the page's `lang` is set only from a loaded catalog);
        - the developer galleries: the component gallery loads both (its language button switches in place: the old-engine walk's `SWITCH_KEYS`), the guide gallery the TV's language.
        - The main.tsx readers of `<html lang>` (the own keyboard's labels, the pairing file's name) only ever see a loaded language.
        - **A failed load** shows the app in English in the TV's region; no "Try again" screen: at the start there is no screen under it, and English is a working app. The next start asks for the file again.
      - **Several lazy files** (62a's build part, done here): `APP_LAZY` lists each file with the folders only it may hold (`settings.js`: `apps/tv/src/settings/` and the legal text; `ar.js`: `apps/tv/src/i18n/ar.ts`). `lazyProblems` compares the files as a set (Rollup's chunk order isn't ours) and names a module of a file's folders found in main.js or in another lazy file. `checkChunks` and the AMD loader already take several files (each needs only main.js; the loader is keyed by id): a build test with two lazy files loading at once proves it.
      - **Unit tests keep a synchronous Arabic catalog:** 37 test files call `appI18n('ar-…')`. A vitest setup file registers `AR` before each test file (`apps/tv/src/i18n/loaded.ts` holds the registry, with no imports but the catalogs, so the setup costs every test file almost nothing); the on-demand logic is tested through `createLanguages` with fake files and timers.
      - **Tests the move touches:** `catalogs.test.ts`; the e2e in Arabic (Vite serves `import()` natively); `e2e/tv-bundle.spec.ts` (the store build from `file://`: Settings › Language loads `ar.js` by a script tag, once); the old-engine gallery switch and the harness's walks (the test copy is split too); the packages (the `.ipk` and `.wgt` package the folder: `ar.js` is listed like settings.js).
- [x] 62. **Shared pieces for the new features.** 2 legs. **Done in legs 177–178** (62a PR #210 as `210c43d`, 62b PR #211 as `d3ec6f0`).
  - **Refine first against:**
    - `apps/tv/src/gate/gate-state.ts` and `main.tsx:980-982` (the gate's own root);
    - `apps/tv/src/player/watch-guard.ts` (the card zone);
    - `apps/tv/src/live/live-state.ts:1096` (the minute tick);
    - `apps/tv/src/data/workers.ts`;
    - `tools/build/src/lazy-files.ts` and `bundle.ts`'s `checkChunks`;
    - ADR-014.
  - [x] 62a. **The alert host, and several lazy files.** **Done in leg 177** (PR #210 as `210c43d`, CI 8/8 + media path-skipped): `apps/tv/src/alerts/` (the host, its root, its CSS) on its own root before the gate's; the queue by priority, the keys, the gate first, the screen reader's live region, en and ar; `__LABLO_TEST__.alert()`; mutation 39/39.
    - The alert host is a card over any screen and over the player, on its own root. It has a queue with priorities, answers OK and BACK, is spoken by the screen reader, and works in en and ar.
    - `APP_LAZY` takes more than one file; each still imports only main.js. A test lazy file proves it. **Done in step 61d** (leg 176): `APP_LAZY` lists settings.js and ar.js, each with the modules only it may hold; `bundle.test.ts` loads two lazy files at once. 62a keeps the alert host.
    - **Done when:** standard done; e2e shows an alert over live, the guide and the player.
    - **Refined in leg 177 (before building):**
      - **Who will use it:** 68b's reminders (one minute before: Watch / Dismiss, only while Lablo is open) and 69e's prayer alerts (Notice / Pause / Mute, for a length: playback resumes or unmutes after it, or on OK). 72's lock is a card in the screens, not an alert. The host itself pauses and mutes nothing: a feature acts on the answer.
      - **The root:** its own (`apps/tv/src/alerts/`: `alert-host.ts`, `AlertApp.tsx`, `alerts.css`), mounted by `startWith` just before the gate's root, so the gate's stays last. The host is made at the module's top in main.tsx like the gate, so a feature can queue an alert at any time; nothing shows before `start()` (called once the root is mounted), so no alert takes the keys before its card can be drawn.
      - **The keys** (as the gate does, `gate-state.ts`): while an alert shows, a capture listener on the window takes every key (`stopImmediatePropagation`), so nothing under it hears one: the live remote wiring, the player, the own keyboard (it listens on the document, after the window). The wheel is swallowed; the Magic Remote's pointer works on the card's buttons. LEFT/RIGHT move between its 1-3 buttons (mirrored in Arabic: the root sets the navigator's direction), OK answers the focused one (the first is focused), **BACK answers the last one** (the way out: Dismiss after Watch; OK when it is alone). Other keys do nothing. Each key the card takes is the viewer's activity (`activity`: the live screen's refresh pause and "Still watching?"'s count in main.tsx). When the first alert shows, the page's DOM focus is released (a native text field's edit ends, the TV's keyboard closes, the text is kept); the own keyboard stays open under the card and has its keys back after it.
      - **The queue:** each alert has an id, a priority (`ALERT_PRIORITY`: `high` 2 for 69e's pause and mute, `normal` 1 for reminders, `low` 0), its text, and an optional `until` (the wall clock). The one shown is the queue's head: the highest priority, then the oldest. A higher one takes the screen at once; the lower one goes back into the queue unanswered and shows again after it. An id queued again replaces the one waiting or shown, in its place. An alert ends once, with its answer (a promise): a button's id, `timeout` (its `until` passed, shown or waiting), `closed` (the feature's `close()`) or `replaced`.
      - **The gate first:** while the gate shows a view (`disable-app`, the update, or a notice), no alert shows: the queue waits with its keys off, and an alert on show goes back into the queue and shows again when the gate closes. So the two capture listeners are never on together.
      - **The screen reader:** the root is an `aria-live="assertive"` `aria-atomic="true"` region always in the page, empty while nothing shows. The card (the `Dialog`: `role="dialog"`, `aria-modal`, `aria-label` its title) goes into it, so the TV reads the title, the message and the buttons once. The evidence: S11 on the 2020 Samsung (RELAY step 43) heard Voice Guide read an `aria-live` announcement (`live-reading`); the focus engine never moves DOM focus, so a focused button alone would not be read. The LG's Audio Guidance is unrun (the app's manifest has no `supportsAudioGuidance` yet: step 86, `[needs TV]`). No `speak()`: Tizen has none, and on webOS it would double what Audio Guidance reads. Text that changes while an alert shows (a countdown) would be read again each time: 69e keeps such a line out of the region.
      - **The look:** the `Dialog` (the scrim over the canvas, the 1,000 px panel centred), title, message and 1-3 buttons in a row, the first primary. `z-index` 25: over the app's dialogs (10), the PIN pad (9), the player and the own keyboard (20). Over the player the stream plays on under the scrim.
      - **en and ar:** an alert's text is a function of the UI's i18n (`text(i18n)`), called at each paint, so a queued alert shows in the language on screen when it shows, never English to an Arabic viewer. The root paints in `<html lang>` (set only from a loaded catalog), else the TV's language once its catalog is in, as the gate's root does: that wait moves into a shared hook (`usePageLanguage`) that both roots use.
      - **The test hook:** `__LABLO_TEST__.alert({ id, priority, title, message, actions, until })`, texts as `{ en, ar }` pairs (as the config's messages are), resolving with the answer. In every build, as the hook is (it holds no data). No feature queues an alert yet, so e2e and Omar's keys use it.
      - **e2e:** `e2e/alerts.spec.ts` in en and ar: over live, the guide and the player (keys taken, LEFT/RIGHT, OK, BACK, the screen under it unchanged after), the queue's order, `until`, the gate's notice first; the text-fit check (`e2e/text-fit.spec.ts`) gets the card over live at both text sizes.
  - [x] 62b. **The `extras` worker.** **Done in leg 178** (PR #211 as `d3ec6f0`, CI 9/9 twice): `packages/data/src/extras.worker.ts` (32.7 KB of 150), `extras-service.ts`, `guide-scan.ts` (`walkGuides`: chunks, the meta checked in each, restarts); the engine's `startExtras` after the first paint, `scanGuides`, busy, a dead worker replaced; `__LABLO_TEST__.scanGuides`; the bench: one full scan of 668,536 programmes, about 1.2 s on the desktop, 2.6 s on CI, budget 30 calibrations; mutation 39/39.
    - A persistent worker with its own 150 KB budget and typed RPC, like the query worker.
    - It reads the guide stores read-only: it takes the current generation from `epg_meta` and reads again after a refresh.
    - It starts after the first paint.
    - Add a bench of one full scan at the scale fixture (668k programmes).
    - **Done when:** standard done; the bench numbers are in the row, from the desktop and with `LABLO_SLOWDOWN`.
    - **Refined in leg 178 (before building):**
      - **Who will use it:** 68c's `scanGuide(terms)` (core) and its cache per text and generation, 68e's "Remind me of all" after each guide refresh, and 69's prayer maths (pure: no store). 62b builds the worker, the walk over the guides and a stand-in scan; 68c replaces the stand-in's matching with core's.
      - **The worker** (`packages/data/src/extras.worker.ts`, export `./extras.worker`): persistent like the query worker; `ExtrasService` (`extras-service.ts`) served over `serveRpc`; the app's side is `createExtrasClient` / `ExtrasClient` in `@lablo/data/client`. The TV build inlines it like the others (`?worker`), so its own 150 KB line appears in `build:tv`'s log with no build change. It opens the database at its first call, not at its start, so an idle extras worker holds no connection.
      - **The walk** (`guide-scan.ts`, `walkGuides`): every guide's current generation from `epg_meta` (active ones, in rank order, as the query worker orders them), read-only, `SCAN_CHUNK` (100) buckets per transaction with `getAllKeys` + `getAll` over the generation's key range from the last key read (Chromium 68 has both; one round trip per chunk instead of one per bucket). **Each chunk's transaction reads the guide's `epg_meta` record first:** a generation that changed (a refresh committed, or the guide was deleted) since the pass began restarts that guide's pass on the new one (at most `MAX_PASSES`, 3), or drops it. A guide's generation is deleted only after its meta has moved on, so a chunk that sees its generation still current reads it whole. A pass gives its result only once it has read its whole generation, so a scan never mixes two generations of a guide. Between chunks, the ingest's `Throttle.checkpoint`: it pauses while the UI is busy (keys) and yields a task every 50 ms, so cancel and busy messages get through.
      - **"Reads again after a refresh":** the query worker hears of a new generation through the engine's `reload` calls (7 call sites: catalog and guide swaps, a guide that only moved, the room event, a source's removal, the guides' drop). The extras worker reads `epg_meta` at the start of each scan instead, and again in every chunk, so no missed or late message (a refresh in a worker that died, a guide dropped by an ingest worker making room) can make it scan a replaced generation. The cost is one `getAll` of a few records per scan.
      - **The stand-in scan** (`scan({ query })`, until 68c): one full pass over every programme title of every guide, each title through core's `normalizeName`, matched by every word of the query (`searchTerms`), counted. It answers counts only: per guide (generation, programmes, matches), the buckets read and the restarts. This is the bench's work and close to 68c's.
      - **Busy:** `setBusy` on the worker; the engine forwards every busy change to a started extras worker, beside the refresh's.
      - **The engine** (`apps/tv/src/data/engine.ts`): an optional `startExtrasWorker`; `startExtras()` starts it once; `scanGuides(request, cancel?)` calls it (starting it if needed). A worker that dies (an out-of-memory on a big scan) is reported (`onWorkerError`, worker `extras`), its calls reject, and the next call starts a fresh one (unlike the query worker, nothing waits on it). `dispose` ends it.
      - **After the first paint:** main.tsx's `startWith`, after `config.start()`, through the same "animation frame, then a task" as the config's first run (`afterPaint`, moved out of `config-schedule.ts` into its own module so both use it). On every start path that paints a screen (live, onboarding, after a restore); not on the developer screens.
      - **Test hook:** `__LABLO_TEST__.scanGuides(query)`: the stand-in's counts (no guide ids), `null` without an engine. In every build, as the hook is.
      - **Tests:** unit (the walk: chunks, order, rank, a swap mid-pass, a deleted guide, `MAX_PASSES`, cancel, busy; the service; the engine's start, forward and restart); the bundled worker in a Chromium 68 realm (`test/extras-worker-bundle.test.ts`, budget); e2e in the dev app (`e2e/extras.spec.ts`: the worker started by itself after the live screen, a scan of the mock's guide equal to the page's own count of the store) and in the store build (`e2e/tv-bundle.spec.ts`: the inlined worker answers).
      - **The bench:** `test/guide-scan-150mb.media.test.ts`, in `pnpm test:media` (the media job runs it: the data layer's paths): the 150 MB fixture read as the EPG worker reads it (every live channel of the 200k playlist wanted, full tier: 668,536 programmes in 34,748 buckets), stored in fake IndexedDB, then one full scan timed in calibrations (step 53's method), median of 9, with `LABLO_SLOWDOWN=3` failing it. Not a `tools/bench` case: that package has no IndexedDB (no DOM lib, no data package) and `pnpm bench` runs in no CI job, while this one runs in the media job.

### Phase 12: small features and the server's production pieces
- [x] 63. **Setup-funnel telemetry (#14).** 2 legs. **Done in leg 179** (63a PR #212 as `ca72cfe`, 63b PR #213 as `aa5dae6`).
  - **Refine first against:**
    - `packages/protocol/src/telemetry.ts` and `telemetry-buckets.ts`;
    - `packages/data/src/telemetry-service.ts`;
    - `apps/tv/src/telemetry/telemetry-state.ts`;
    - `apps/web/src/server/telemetry.ts`;
    - `e2e/telemetry.spec.ts`;
    - `main.tsx:885`.
  - [x] 63a. **The event.** **Done in leg 179** (PR #212 as `ca72cfe`).
    - A `funnel` kind whose `step` is `install`, `first_source`, `first_play` or `return_d7`. Leave room for step 72's `trial_day`, `locked` and `purchased`.
    - Each step is sent once per install.
    - The server keeps it, and the scrubber's tests cover it.
    - **Done when:** standard done.
    - **Refined in leg 179 (before building):**
      - **The event:** `{kind: 'funnel', at, step}`, nothing else. `FUNNEL_STEPS` sits in `telemetry-buckets.ts` (schema-free, so main.js takes no zod); the schema reads `z.enum(FUNNEL_STEPS)`. Step 72 appends its three steps there. A server older than the app drops a step it doesn't know, as it drops any event it can't read.
      - **Who sees what:**
        - main reports what it sees, once a session each (`createFunnel` in `usage-events.ts`);
        - `install` at every start, beside `app_start`, at the first paint;
        - `first_source` at a catalog refresh that resolves with items: onboarding's, Settings' or the phone's add, and a restore's re-read all take this path;
        - `first_play` at a play whose first frame came (`ttffMs` not null). Lablo's test stream stays out, as with `play_result`.
      - **Once per install:** the telemetry worker keeps a record in `kv`, `telemetry.funnel` (each step and its time), written in the same transaction as the queue. A step already in the record is dropped. The record lives and dies with the install ID: the switch off deletes it with the ID, so a later "on" starts a new ID with a new funnel. Rows before and after stay unlinkable, as step 33b1 promised.
      - **The day-7 return:** the worker adds `return_d7` itself, at a send whose clock reads 7 × 24 h or more after the recorded `install`, once. The clock is the TV's. A clock set back delays it; a clock wrong at the first start skews it. Sends happen at each start (`app_start`), after plays, and when the app is hidden, so a return is seen without a timer.
      - **Sampling:** the config's `telemetrySampling.funnel` applies per install, as for every kind. A sampled-out install's record is never written.
      - **A backup restore** keeps `kv` (it clears only the catalogs and guides), so the same TV keeps its funnel. A restore onto a new TV is that TV's own install. **A wiped webOS** loses `kv`: a new ID, a new funnel. **A beta TV that updates to 1.1** reports `install` at its first 1.1 start.
      - **The server:** no migration. `TelemetryEvent.kind` is already a string and `data` JSON, so a funnel row is `kind 'funnel'`, `data {step}`. schema.prisma's comment names the kind (a comment changes no SQL). A send cut off mid-post may repeat a step, so 63b's runbook query counts distinct install IDs. Retention stays 90 days.
      - **The scrubber's cover:** samples `telemetry.funnel`, `telemetry.funnel-step-unknown`, and `telemetry.funnel-fields-dropped` (a URL, host and name beside `step`, stripped). The server's "no address, URL, host or login in any row" test gets a funnel event carrying them.
      - **e2e:**
        - `telemetry.spec.ts`: onboarding's first batch holds `install` and `first_source`; a restart sends neither again; a `telemetry.funnel` record seeded 8 days back gives `return_d7` once; the switch off deletes the record.
        - `player-media.spec.ts` (the media job): a play to its first frame queues `first_play` once.
  - [x] 63b. **Sending from onboarding.** **Done in leg 179** (PR #213 as `aa5dae6`).
    - The telemetry worker starts once onboarding's telemetry note has shown, not at the live screen. So a dropout before the first source becomes visible.
    - Add a runbook query for the funnel (docs/runbooks/web.md).
    - **Done when:** standard done; e2e checks that the posts carry no URL, host or login, and that reports turned off send nothing.
    - **Refined in leg 179 (before building):**
      - **Where the note is:** under the consent screen's buttons (`OnboardingApp.tsx`, `onboarding.telemetryNote`). `createOnboarding` gets a `noted` option, told each time the consent screen is pushed. main's `noted` starts the sends (`telemetry.start()`, which does nothing once started).
      - **A start whose profile holds a consent answer** (`consentOf`) showed the note in an earlier start, so its sends start at once, on onboarding's first screen.
      - **The gate during onboarding:** `gated` is `onboardingSends` (`apps/tv/src/telemetry/onboarding-sends.ts`, unit-tested). `disable-app` stops the sends; its lift starts them again once the note has shown; a note shown under the gate starts nothing. The live screen's own start and `gated` take over after onboarding.
      - **A dropout:** from the note on, the hidden app's send carries what the start recorded (`app_start`, `capability`, `install`).
      - **Reports off** (a profile with `telemetry: false` and no source, e.g. a restore that brought "off"): `load(false)` records nothing; a send answers `off` and posts nothing.
      - **The query:** `apps/web/sql/funnel.sql`. Its cohort is the installs whose `install` was received in the last 30 days (the server's clock): how many reached each step, counted as distinct install IDs (a repeated step counts once), in the funnel's order (an unnamed step last). `apps/web/test/funnel.web.test.ts` runs it against Postgres and checks that web.md quotes it word for word.
      - **No new screen or text:** the text-fit check doesn't change. The e2e runs in en and ar.
- [x] 64. **Connection speed test (#11).** 2 legs. **Done in leg 180** (64a PR #214 as `bec6534`, 64b PR #215 as `e793b0b`).
  - **Refine first against:**
    - `packages/protocol/src/config.ts:59-66` (`testStream`);
    - `packages/data/src/config-policy.ts`;
    - `apps/tv/src/settings/connection-check.ts`;
    - the mock provider's static files.
  - [x] 64a. **The measurement.** **Done in leg 180** (PR #214 as `bec6534`).
    - A signed-config field `speedTest {url, bytes}`: https, on our own storage only.
    - An XHR download timed for at most 8 s with progress, then `abort()`.
    - The result in Mbit/s, with a verdict against HD and 4K bitrates.
    - The mock serves a test file for dev and e2e.
    - **Done when:** standard done.
    - **Refined in leg 180 (before building):**
      - **The config field** `speedTest {url, bytes}`, beside `testStream`:
        - optional, so an old app drops it;
        - `url` is a `link`, and `pnpm sign-config sign` takes only https, as for `testStream`;
        - `bytes` is a whole number from 1,000,000 to 50,000,000 (`SPEED_TEST_MIN_BYTES`, `SPEED_TEST_MAX_BYTES`): the file's size, and the most a TV downloads;
        - the policy gives `speedTest: {url, bytes} | null`.
      - **The measurement** (`apps/tv/src/settings/speed-test.ts`, in settings.js; main.js is unchanged until 64b passes the policy's file to the page):
        - one XHR GET with `responseType 'blob'` (the bytes stay out of the page's heap; the code reads only `loaded`), the XHR path the subtitle loader already runs on the TVs;
        - the link gets `t=<Date.now()>` added, so the TV's own HTTP cache never answers (the CDN's cache key ignores the query: the runbook);
        - it ends at the load event, at `bytes` received, at 8 s (`SPEED_LIMIT_MS`, a timer, then `abort()`), or at `cancel()` (the page closing);
        - a status outside 2xx at the headers is `failed` `status`; `onerror` (offline, DNS, CORS) is `failed` `network`; no byte by the end is `failed` `no-data`;
        - **the speed** runs from the first progress sample to the last, so the connection's set-up and the server's first answer stay out; a window under 500 ms (a fast link finishing the file at once) takes the bytes over the whole time from the send;
        - no progress callback: 64b's row animates its bar over the 8 s in CSS, so nothing repaints during the download;
        - nothing is sent (no telemetry).
      - **The verdict** (`speedVerdict`): 4K from 25 Mbit/s, HD (1080p) from 10, SD from 3, below that too slow.
        - **Sources** (read 2026-11-29): Netflix help, node 306: 720p "3 Mbps or higher", 1080p "5 Mbps or higher", 4K "15 Mbps or higher". YouTube help, answer 78358: "HD 720p | 2.5 Mbps", "HD 1080p | 5 Mbps", "4K UHD | 20 Mbps".
        - **Lablo asks more for HD and 4K:** a provider's channel is one fixed bitrate (no ladder to step down to), it is live (a few seconds of buffer), and the test measures one connection to Lablo's storage, not to the provider's server. SD's 3 is Netflix's 720p figure.
      - **The mock's test file:** `GET /speedtest/:bytes` (1 to 50,000,000 bytes): incompressible bytes, a `content-length`, `cache-control: no-store`, and CORS as on every mock route. `?kbps=N` paces it at N kbit/s. Faults apply as on any provider path.
      - **How e2e times it (64b), with no ms budgets:** an unpaced file on 127.0.0.1 reads 4K on any PC; a file paced at 1,000 kbit/s reads too slow (the pacing caps it); the middle verdicts are unit tests on a fake clock.
      - **64a has no screen:** e2e and the text-fit check come with 64b's row.
  - [x] 64b. **The row.** **Done in leg 180** (PR #215 as `e793b0b`). "Connection speed" on Check the connection, shown when the config names a file, in en and ar.
    - **Done when:** standard done.
    - **Refined in leg 180 (before building):**
      - **Main** gives `speed: { file: () => config.policy.value.speedTest }`, read at each check. It is not tied to playback: `disable-playback` keeps the line, unlike the test stream's button.
      - **The page's state** (`connection-check.ts`, its own signal `speed`, so `ConnectionState` is unchanged): `null` without a file; `waiting` until the servers' answers are in, so the download doesn't slow their answers; then `measuring`, then the result. Offline it is `none` and nothing is measured. The line takes a source's place: five sources, or four with the test stream's line too.
      - **Stops:** "Check again", the page closing (a watch on the navigator while it measures: Close or Back takes the page off the stack), the test stream starting (the line says "Not measured"; a finished result stays), and dispose. The measurement is not in `pending`.
      - **The line** goes after the internet's: "Measuring…" with a 4 px bar that fills over the 8 s (a CSS `scaleX` animation, no layout), then "42 Mbit/s" (whole from 10, a tenth below) and what it is enough for. 4K and HD read `ok`, SD and too slow `warn`. When it couldn't measure, it says "Couldn't measure it" with the status, "Couldn't reach the server", or "No answer within 8 seconds".
      - **The Arabic words** avoid Latin letters (the catalog rule): الدقة الفائقة for 4K, الدقة العالية for HD, الدقة العادية for SD.
      - **The page's verdict is unchanged:** the line explains a slow link itself.
      - **e2e** (`connection-check.spec.ts`, against the mock's file through the config stand-in):
        - in en, ar and en-XA: the line after the internet's, 4K on 127.0.0.1, inside the safe area, with `misfits` empty;
        - in en and ar: the file paced at 1,000 kbit/s gives "Measuring…" with its bar, then too slow;
        - in en: a refused link (400), and a config without the file.
      - **The text-fit walk** opens "Check the connection" with a config naming both files, so both extra lines are checked at both text sizes.
- [x] 65. **The server's production adapters.** Code only; the accounts are step 34's. 2 legs. **Done in legs 181–182** (PR #216 as `75ab8b6`, PR #217 as `702c924`).
  - **Refine first against:**
    - `apps/web/src/server/blob-store.ts`, `rate-limit.ts` and `services.ts`;
    - `eslint.config.js` (the outbound-network rule);
    - `docs/runbooks/web.md`.
  - [x] 65a. **R2 and Upstash.** **Done in leg 181** (PR #216 as `75ab8b6`).
    - An R2 blob store (S3 presigning, a fixed host from env) and an Upstash rate limiter (REST, a fixed host), behind the existing interfaces.
    - `createServices` works on Vercel.
    - The lint allows exactly these hosts, in their two files only.
    - **Done when:** standard done; contract tests run the same suite against the fakes, and against the real services when the env is set.
    - **Refined in leg 181 (before building):**
      - **No SDK.** `apps/web` has no S3 or Redis client, and both vendors' clients make requests of their own that the lint can't see. Signing is AWS SigV4 by hand on `node:crypto`, in `apps/web/src/server/sigv4.ts` (pure: no network). Its tests use vectors made by botocore 1.43.85 (`apps/web/test/sigv4-vectors.py` regenerates them), with made-up credentials that look like no real key.
      - **The R2 store** (`r2-blob-store.ts`):
        - path-style requests to one origin, `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<R2_BUCKET>/<key>`, region `auto`, service `s3`;
        - `put`, `get` and `delete` are header-signed with the body's SHA-256. `get` turns a 404 into null; `delete` of nothing is fine;
        - `presignPut(key, size, ttl)` is query-signed with `content-length` among the signed headers, so another length is refused (403 at R2; the fake answers 400). `presignGet` signs the host only. `X-Amz-Expires` is the ttl in whole seconds; `expiresAt` is the signing second plus that;
        - every request has `redirect: 'error'`, `cache: 'no-store'` and a 10 s timeout, and its URL is checked to be on the store's origin before `fetch`;
        - a failure throws a `ServiceError` whose `code` (`R2_HTTP_503`…) is all the route's log shows (`errorKind`). Never a URL: a presigned one carries a signature, and the host names the account.
      - **The Upstash limiter** (`upstash-rate-limiter.ts`):
        - one REST call per request: `POST <UPSTASH_REDIS_REST_URL>` with `["EVAL", script, "1", key, now, windowMs, limit, member]` and `Authorization: Bearer <token>`;
        - the script keeps the memory limiter's sliding-window log in a sorted set: trim to the window, count, refuse without counting, else add and `PEXPIRE` the window. So the decisions match exactly. `now` is the caller's clock, injectable as for the fake;
        - a 2 s timeout. A failure throws a `ServiceError`, so the route answers 503, as for any service failure today. That fails closed: a pairing code's guesses stay limited while Upstash is down;
        - one difference from the fake: a key used with two rules keeps only the current rule's window (the fake keeps the longest). Every scope has one rule, so no route sees it.
      - **`createServices`:**
        - `r2ConfigFrom(env)` reads `R2_ACCOUNT_ID` (32 hex), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`;
        - `upstashConfigFrom(env)` reads `UPSTASH_REDIS_REST_URL` (https on `*.upstash.io`, no path) and `UPSTASH_REDIS_REST_TOKEN`;
        - none of a service's names set gives null; some set gives an error naming the missing ones (names only, never a value);
        - the real adapter when its env is set, the fake otherwise;
        - on Vercel, both services and `LABLO_RATE_SECRET` must be set, else it refuses as now (the routes answer 503). A per-process secret would give each instance its own keys in a shared limiter.
      - **The lint:** `fetch` is allowed in exactly the two adapter files, with the phone page's rule set (renamed `FETCH_ALLOWED_RULES`); the rest of the block still holds there. A lint can't read a host built from env, so the hosts are pinned where they're built: the env parsers take only those two host shapes, over https, and each adapter checks every request's origin. `test/lint-web-outbound.test.ts` proves `fetch` passes in the two files and fails beside them.
      - **Contract tests** (`apps/web/test/contract/`): one suite per interface, run
        - against the fakes, always (`contract.test.ts`, in `pnpm test`);
        - against R2 and Upstash when their env is set (`contract.test.ts`). Otherwise they skip, and the suite's name says why: CI has no such env;
        - against stand-ins (`contract.web.test.ts`, in `pnpm test:web`, when `LABLO_STAND_INS=1`): an S3 server that checks SigV4 (versitygw; MinIO's images left Docker Hub in 2025) and Redis behind an Upstash-style REST API (serverless-redis-http), from `pnpm web:stand-ins` (apps/web/docker-compose.yml's `stand-ins` profile). **Built in, not planned:** CI's web job starts them too, so the signer and the Lua script are checked against real servers on every web change, not only at step 34.
        - Each run uses its own key prefix. A changed, expired or other-method URL gets 403; another length gets 400 or 403.
      - **Left for 65b:** the phone page's `connect-src` gets the R2 origin; the bucket's CORS (PUT from the page, GET from any) and lifecycle rule; `/v1/health`; the env table and the deploy checklist.
  - [x] 65b. **The production shape.** **Done in leg 182** (PR #217 as `702c924`).
    - `next build` with the production env names.
    - `/v1/health` checks both services.
    - The env table and a deploy checklist go in the runbook.
    - The R2 lifecycle rule (24 h for pairing files) is written as config.
    - **Done when:** standard done; step 34's list says exactly what Omar creates.
    - **Notes from leg 181 (for the refinement, not decisions):**
      - **The phone page's `connect-src`** needs R2's origin in production. `next.config.ts`'s `headers()` runs at build time, so `R2_ACCOUNT_ID` must be set in Vercel's build env too, and `PHONE_CSP` becomes a function of it (`'self'` alone without it). `apps/web/test/phone-catalog.test.ts:159` pins today's policy.
      - **`/v1/health` over both services** needs a cheap call on each interface, e.g. a `ping()`: R2 a signed GET of a key that is never there (a 404 means reachable and authorised; 403 a bad key), Upstash `["PING"]`. The fakes answer at once. Keep the body's rule: up or down, never why.
      - **The bucket's config as files:** the lifecycle rule (`pair/` after 1 day) and CORS (a `PUT` from the phone page's origin with `content-length`, a `GET` from any origin: the TV is file:// or the app's own). Cloudflare's `wrangler r2 bucket lifecycle` and `wrangler r2 bucket cors` take them; check their file formats on Cloudflare's docs.
      - **The speed test file** (64a) and the test stream go on Lablo's storage with CORS `*`, no browser cache, and a CDN cache key that ignores the query (runbook config.md, `speedTest`): `test/speed-25mb.bin`, 25,000,000 random bytes.
      - The stand-ins can't stand in for the env parsers (they pin R2's and Upstash's hosts): a check of the built app against them needs a test-only seam, or none.
    - **Refined in leg 182 (before building):**
      - **The phone page's policy at build time** (`next.config.ts`):
        - `phoneCsp(r2Origin)` replaces the `PHONE_CSP` constant; `pageHeaders(production, env)` reads `R2_ACCOUNT_ID` with services.ts's own check (shared from `src/server/r2-origin.ts`);
        - with it, `connect-src 'self' https://<id>.r2.cloudflarestorage.com`: the presigned PUT's origin (path-style, so one origin per account); without it, `'self'` alone, as now;
        - a malformed one fails the build, naming the variable. On Vercel (`VERCEL` is set at build too) a missing one fails the build: the runtime there refuses without R2 anyway, and a page without R2's origin would block every file upload;
        - headers are fixed at build, so a changed account needs a new deploy (as any Vercel env change does).
      - **CI builds with the production names** (made-up values, in the build step only: the runtime refuses a partial R2 set): the `R2_*` and `UPSTASH_*` names and `LABLO_RATE_SECRET`. The phone and legal e2e then check that the served policy carries R2's origin (`LABLO_E2E_R2_ACCOUNT_ID`, the same made-up ID; unset locally, so `'self'`).
      - **A `ping()` on both interfaces:**
        - the fakes resolve;
        - R2: a signed GET of `health/ping` (never written). A 200, or a 404 that isn't `NoSuchBucket`, is up; `NoSuchBucket` throws `R2_NO_BUCKET`; 403 and the rest throw `R2_HTTP_<status>`;
        - `get` and `delete` read `NoSuchBucket` as a failure too (65a gave null and "fine"): a misnamed bucket looked like "no backup";
        - Upstash: `["PING"]`, which answers `{"result":"PONG"}`.
        - Cloudflare's error codes (quoted in the runbook): `NoSuchKey` 404 "The specified object key does not exist.", `NoSuchBucket` 404 "The specified bucket does not exist."
      - **`/v1/health`:**
        - the body is `{"ok", "db", "blobs", "limiter"}`, each `up` or `down`; 200 only when all three are up;
        - each check has 2 s, and they run in parallel. The log names which one is down and the error's kind, nothing more;
        - **the services' answer is reused for 10 s per instance** (`SERVICES_CHECK_REUSE_MS`; concurrent calls share one check). The route is public, and each check is a paid R2 read and an Upstash command. The database's check stays per request, as before.
      - **The bucket's config as code** (`apps/web/deploy/r2-bucket.ts`, pure; `pnpm web:r2-config --origin <the page's origin> --out <dir>` writes wrangler's files). Formats from Cloudflare's docs, quoted in the runbook:
        - **lifecycle** (`rules[]` of `{id, enabled, conditions: {prefix}, deleteObjectsTransition: {condition: {type: "Age", maxAge}}}`, "the format of the request body of the put object lifecycle configuration API"): `pair/` and `contract/` (the real contract run's leftovers) after 86,400 s. Cloudflare removes objects "typically … within 24 hours of the `x-amz-expiration` value", so a file can outlive its day by up to a day; the routes delete files on use anyway;
        - **CORS** (`rules[]` of `{id, allowed: {origins, methods, headers}, exposeHeaders, maxAgeSeconds}`, the CORS API's PUT body; the wrangler page doesn't name its format, so step 34 checks with `wrangler r2 bucket cors list`): a PUT from the page's origin only (the phone PUTs a typeless Blob, so no header needs allowing), a GET from `*` (the TV is file:// or its own app origin);
        - **the public bucket** (the speed file and the test stream): GET and HEAD from `*`.
      - **Two buckets:** the pairing bucket stays private: presigned URLs only, which "cannot be used with custom domains". The speed file and the test stream go on a second, public bucket behind a custom domain: Cloudflare's cache needs one, and a Cache Rule makes the cache key ignore the query string.
      - **The env table and the deploy checklist** go in web.md: Vercel's env for every environment, then the order (accounts, keys, env, bucket config, first migration, first deploy, health, the policy checked with curl, a phone upload, the contract against the real services).
      - **No test-only seam for the stand-ins:** the parsers keep pinning R2's and Upstash's hosts. The adapters meet the stand-ins in the contract suite, and the routes' wiring is tested with the fakes. One more env switch in production code isn't worth it.
      - **Step 34's list** is rewritten to say exactly what Omar creates.

### Phase 13: player features
- [ ] 66. **Start over, and pause and rewind on live (#2).** 7 legs. docs/PLAN-2.md §6.5.
  - **Refine first against:**
    - `apps/tv/src/player/catchup.ts` (`inArchive` at :80-82, `archiveDays`);
    - `player-state.ts` (seeking at :1005-1079, keys at :1353-1361);
    - `packages/core/src/catchup.ts`;
    - `packages/player/src/controller.ts` (pause at :531-546, `KEEPS_SCREENSAVER_AWAY` at :191);
    - `apps/tv/src/guide/guide-state.ts:534-550`;
    - ADR-010;
    - `apps/mock-provider/src/streams.ts:115-130`;
    - architecture.md's "Built in step 25d".
  - **Refined in leg 183 (before building):**
    - **The lines still point right,** with two drifts: player-state's seeking is now `seekBy`/`applySeek` at :1019-1079, and the mock's archive is `sendArchive` at `streams.ts:102-131`. The guide's OK is `onSelect` at `guide-state.ts:529-553`: a cell on air plays live at once (`options.play`), and only a programme gone by opens the details.
    - **What the mock does today:**
      - any start before now is served (so a programme on air already plays from its start);
      - TS gets the whole asked window, into the future too (`FileMedia.archiveTs` loops segments up to start + duration);
      - an HLS archive lists every segment to start + duration, and the segment route refuses those still in the future. A start ≥ now answers 404.
    - **66a's shape:**
      - **The lag is a fault type, `catchup-lag`,** with `lag_s` (positional, so `?mock_fault=catchup-lag:120`), not a new key at the scenario's root. It is read the way `timezone` is: by the handler, per request. So a scenario rule can give it to one channel, user or path, and the per-test `parseScenario` and mid-test `app.mockState.scenario` patterns work as they are. The step's `catchup_lag_s` is that fault's `lag_s`.
      - **An archive never serves past now − lag** (lag 0 without the fault). TS gets the window up to there; an HLS archive lists the segments up to there and keeps `#EXT-X-ENDLIST`. It is a snapshot of what is recorded, so a played-out archive ends, and 66b decides between playing on and going live.
      - A start at or after now − lag but before now answers **404 "Not in the archive yet"**. A start at or after now keeps "Outside the archive window".
      - `X-Mock-Archive-Duration` stays the asked length (what the URL resolved to, as tests check today). A new **`X-Mock-Archive-End`** (epoch s, exposed to CORS) says where the served part ends.
      - The live HLS segment route doesn't read the lag: live shares it.
      - **Scenario `catchup-lag`:** every archive 120 s behind (a rule with no `match`). A start 0–120 s back is refused, so "now minus one 60 s step" (minute-cut: 60–119 s back) always is. 66f's one minute further back (120–179 s) plays, except exactly on the 120 s boundary. 66f's e2e picks its own `lag_s` where it needs a sure answer, and a bigger one for the second refusal (then live with a message).
      - **Tests:**
        - `faults.test.ts`: the fault's case, parsing (positional; a missing or negative value refused), the shipped list (`catchup-lag` sorts second) and `available` 11 → 12;
        - `streams.test.ts`: the clip at now, without the fault, for every archive form;
        - `test/core-mock.test.ts`, the oracle for 66b: core's URLs for a programme on air, in every M3U mode and Xtream's, against a mock 10 minutes into the slot. They are served to now, or to now − 120 with the fault, and the newest minute is refused under the lag.
    - **What 66b–66f need, found now:**
      - **66b:** `inArchive` accepts a programme with `start < now` on a channel with catch-up (the end may be ahead). `windowOf`'s end stays the programme's end, and the mock clips it. On the archive's end (`ended`), when its served end is within 2 minutes of now, go live (`go(index)`). Otherwise play on from where it stopped (a new URL). `canWatchFromStart` and the guide's `archive: true` details follow `inArchive`, so the details' "From the start" appears for the programme on air too: decide whether that is wanted or whether the guide's own menu (66c) is the one place.
      - **66c, e2e and text-fit:**
        - a new `e2e/live-start-over.spec.ts` in en and ar: "Start over" in the live info bar asks the mock for the programme's start (`X-Mock-Archive-Start`) with the mock at `now: () => Date.now()`, the archive held in the page (memory iptv-mock-provider-gotchas, leg 63) so the player stays "Connecting…";
        - the guide's current cell: OK opens Watch live / Start over on a channel with catch-up (101), and plays at once on one without (104);
        - text-fit: `look('player')` already shows the live info bar on 101, so the new button is in it. The guide's new menu gets its own `look('guide-now-menu')` in the walk's guide step.
      - **66d/66e, e2e and text-fit:**
        - pause and resume need a picture, so the full flow goes in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1`, CI's media job), as 25a's catch-up pause does;
        - the non-media e2e checks the requests: resume after N minutes asks the archive for the pause minute, RW asks now minus a step, FF past now goes live;
        - "N min behind live" and "Go live" are new info-bar text: a `look('player-behind')` after a pause in the walk's player step, in both sizes;
        - the hint when resuming without catch-up gets an e2e line on 104 (no archive).
      - **66f:** the retry ladder is a refused newest minute, then one minute back, then live with a message. Where the lag found per source lives is 66f's refinement: the data layer's per-source facts, beside `panelZone`, are the first candidate. Its e2e runs over scenario `catchup-lag` and a bigger `lag_s`.
  - [x] 66a. **The mock's archive of a programme in progress.** **Done in leg 183** (PR #218 as `729848c`).
    - The mock serves catch-up of a programme on air up to now minus a lag (`catchup_lag_s`, in a scenario), and answers 404 for minutes past that.
    - Add the scenario to `faults.test.ts` and the runbook.
    - **Done when:** standard done.
  - [x] 66b. **Start over in the data and the player.** **Done in leg 183** (PR #219 as `79ec15a`).
    - `inArchive` accepts the programme on air, on a channel with catch-up.
    - The request ends at the programme's end.
    - Reaching the live edge goes live, through the existing play-on and go-live paths.
    - **Done when:** standard done.
    - **Refined in leg 183 (before building):**
      - **`inArchive`:** a programme that has started (`start` before now), gone by or on air, from the archive's first minute. A programme to come, or one starting this very minute, is not in it. `canWatchFromStart` follows. Changing it is safe:
        - the guide's catch-up marks are `GuideGrid`'s own check (`ends <= now`, `packages/ui/src/components/GuideGrid.tsx:104`), so the cell on air gets no mark;
        - the guide's OK plays the cell on air live before it asks `inArchive` (66c changes that).
      - **The request** already runs from the programme's start to its end, ahead of now (25d's `windowOf`). A test pins it for Xtream and an M3U `default` source.
      - **The archive's end:** 66a's mock ends an archive of a programme on air where it was cut (a snapshot). The player tells a start over by `askedOnAir`: the programme was on air when this play was asked for, set per play. On `ended` more than a minute short of the programme's end, no end card shows; a timer (dropped with a waiting seek) runs `onward`:
        - **live** (`go`: the last channel, as any live play) when it stopped within `LIVE_EDGE_MS` = 2 minutes of now, or when this play gave under a minute. The archive then has nothing newer, as with a provider whose lag exceeds the edge;
        - otherwise **on from the minute it stopped**, as a seek by URL. A viewer stays as far behind as when they started over, so each play gives about that much.
      - **Unchanged:**
        - the end card ("Watch live", "Back to the guide") at the programme's last minute;
        - the end card for an archive asked for after its programme ended (a provider's short archive);
        - 25d's FF past now going live, and its play-on for streams that run past the end.
      - **No UI yet:** nothing starts over until 66c's button and menu, so 66b has no e2e or text-fit. 66c's e2e covers the path. The main.js change goes in the row's sizes.
  - [x] 66c. **Start over in the UI.** **Done in leg 184** (PR #220 as `672c9aa`).
    - A "Start over" button in the live info bar.
    - On the guide's current cell, OK opens Watch live / Start over.
    - **Done when:** standard done.
    - **Refined in leg 184 (before building):**
      - **The bar has no room for a seventh labelled button** (measured in the app, leg 184: the six buttons leave 80 px in English, 70 px with Larger text; "Start over" needs 234 and 225). "Picture: Stretch" already takes 65 and 81 more, so in English with Larger text and Stretch the row runs about 11 px into the bar's end padding today (text-fit only walks "Fit"). Icon-only buttons don't fit there either. So:
        - **"Start over" sits at the end of the programme's line** (the "now" line, the programme it acts on), not in the row of channel tools. The row keeps its six buttons and width.
        - In the focus it is the **seventh action, last** (`START_OVER_ACTION` = 6, `PlayerAction` `'startOver'`), as 35c and 36c added theirs: the other buttons keep their places, so no index and no e2e path moves. RIGHT past the pencil reaches it (LEFT in Arabic): one line up, at the end side.
        - **It shows only while it can be used:** live (no catch-up playing, no movie) on a channel whose programme on air can start over. The actions zone then counts 7, else 6 (`top.update(actionsZone(n))`); the focus on it falls back to the pencil when it goes.
        - **The programme on air** comes from a new option, `startOver(row)`: main.tsx reads the live list's now/next (`live.guide(key).now`) and gives the programme when `canWatchFromStart(row, now, Date.now())` holds, else `null`. The player keeps the slot in step with an `effect` over the bar's row, live or catch-up, and a new `listed` signal (the live list's `version` and minute `clock`: a now/next that arrives late, or a programme that ends).
        - **OK on it** plays the programme on air from the archive on the bar's channel (`go(target, programme)`), so 66b's `askedOnAir` and `onward` take over at the archive's end.
        - **Not fixed here:** the row running into the padding with "Picture: Stretch" and Larger text in English is older than 66c and untouched by it. 66e ("Go live", "behind live") must find its room too, so it is 66e's to fix, with a text-fit look on Stretch.
      - **The guide's cell on air:** OK on a channel with catch-up, when the programme on air is in its archive (`inArchive`) and the guide has `catchup`, opens a small menu (`guide/now-menu.ts`, screen `guide-now`, zone `actions`): the programme's title, its channel and times, then **"Watch live"** (first, focused) and **"Start over"**, in a row. Back closes it on the same cell. A channel without catch-up (110 in e2e), a cell with no programme, or a guide without `catchup` plays at once, as today. "Watch live" checks the guide's focus is still on that channel, as the details' "Watch the channel" does.
      - **Strings:** `player.startOver` (en "Start over", ar "ابدأ من البداية", distinct from the details' "من البداية"); the menu's "Watch live" reuses `player.watchLive`.
      - **e2e** `e2e/live-start-over.spec.ts`, en and ar, the mock at `now: () => Date.now()` with its archive answers recorded by an `onResponse` hook (25a's pattern; the desktop never plays the placeholder streams, so no `ended` comes): the bar's slot on 101 at the now line's end, RIGHT to `player/actions/6`, OK plays the archive (`data-archive` = the programme's start, the mock's `X-Mock-Archive-Start` = its start), the slot gone in the catch-up; none on 110; the guide's menu on 101 (both buttons, Back, Start over) and none on 110.
      - **Text-fit:** the walk's player step expects the slot before `look('player')`; the guide step adds `look('guide-now-menu')` (OK on the cell on air of 101).
  - [x] 66d. **Pause on live.** **Done in leg 185** (PR #221 as `a5d2478`). PLAY_PAUSE works on live.
    - **With catch-up:** pause holds the picture and keeps the screensaver away. Resume opens catch-up from the pause minute and shows "behind live".
    - **Without catch-up:** a plain pause. Resume reopens live, with a hint.
    - **Done when:** standard done.
    - **Refined in leg 185 (before building):**
      - **The screensaver comes while paused, as today** (this overrides PLAN-2 §6.5's "The screensaver stays away while paused" and the line above). Samsung's guide (developer.samsung.com, "Setting Screensaver", read 2026-11-29): "To be published on Samsung Apps TV, your application must enable and disable the screensaver appropriately", with "enable the screensaver when media playback is paused or stopped"; its video checklist's VI-GP-08: "Pause video playback and wait until the screensaver switches on. Clicking play resumes playback." The controller's `KEEPS_SCREENSAVER_AWAY` already has no `'paused'`, so nothing changes there; a controller test pins it for a live pause. Nothing is lost while it shows: the hold below keeps the pause minute, and resume opens the archive from it. webOS has no API (LG's own rules apply). Reversible: one line, if Omar wants it the PLAN's way.
      - **PLAY_PAUSE on live "holds" the channel:** while a channel plays live (no catch-up, no movie, no card, no zap waiting) with a picture (`playing` or `buffering`), PLAY_PAUSE pauses the engine (the picture holds) and remembers the pause time. OK keeps its meaning on live (the bar's buttons); only PLAY_PAUSE pauses. With no picture it does nothing, as today.
        - **With catch-up:** the app's new option `heldProgramme(row, at)` gives the programme the channel airs at the pause time (the list's now/next, now or next, the one whose span holds it) when the channel's URL can carry catch-up (`archiveDays` not null). The player then shows it as a paused catch-up at that time, with no new stream yet: `archive` is the programme, the seek bar shows (focused) with "Paused" and the timeline at the pause time, and 66c's "Start over" slot goes, as in any catch-up. The live stream's media time isn't the archive's, so the position stays at the pause time.
        - **Resume** (PLAY_PAUSE, or OK on the seek bar): the programme from the archive from the pause minute (cut to the minute: `catchupRequest`'s `fromMs`) to its end, on the same channel. 66b's `askedOnAir` and `onward` then take over at the archive's end (live within `LIVE_EDGE_MS`, else on from where it stopped); its last minute shows 25d's end card, as a start over's does. A resume that runs on into the next programme is left to 66e/66f (open in the handover).
        - **The seek keys while held** are the catch-up's (LEFT/RIGHT/FF/RW from the pause time; FF past now goes live): their target plays by URL, since the held stream is live. This is 66e's rewind from a pause, for free; 66e adds RW/LEFT from a channel playing live.
        - **Without catch-up** (no programme: no catch-up, or no now/next holding the time): a plain pause. The bar stays up with a "Paused" badge in its head (after the name). Resume (PLAY_PAUSE) reopens the channel live and shows a hint above the bar for `INFO_MS`: `player.liveAgain` (en "This channel has no catch-up: back to live"). Any other play or a close takes the hint away.
        - **The hold ends** with any play (a zap, a number, the previous channel, start over, resume), a close, and when the controller leaves `paused` by itself (the app hidden then shown reopens the stream live; a failure of the held connection gives the error card). The player is then plainly live: no archive, no seek bar. Keeping the hold through a dropped connection is 66f's ("A pause longer than the provider holds the connection").
      - **"Behind live":** a new `behind` signal, whole minutes (at least 1) between the position (a waiting seek's target included) and now, while a catch-up is a hold or was asked for while its programme was on air (`askedOnAir`: a start over, a resume, their play-ons); else `null`. The seek bar's end shows `player.behind` ("12 min behind live", Arabic plurals) in place of "Aired at 21:12" then; "Live" still shows for a waiting seek past now. So 66c's start over shows it too. "Go live" stays 66e's (the bar's row has no room: leg 184's numbers).
      - **Strings:** `player.behind` (en `{n, plural, one {# min behind live} other {# min behind live}}`, ar "متأخر عن البث المباشر" with the six forms) and `player.liveAgain` (ar "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر").
      - **Tests:** `catchup.test.ts` (`heldProgramme`: now, next, neither, no catch-up, a span's edges); `player-state.test.ts` (the hold with and without catch-up, resume from the pause minute after N minutes, `behind` in a hold, a resume and a start over and not in a programme gone by, the seek keys while held, the hold ending on a zap, a close, the app's return and a failure, PLAY_PAUSE with no picture or a zap waiting, the hint's time and its end on a play); `controller.test.ts` (a live pause lets the screensaver come).
      - **e2e:** the desktop never plays the mock's placeholder streams, so a pause needs a picture: `player-media.spec.ts` (`LABLO_E2E_MEDIA=1`, CI's media job), en and ar: on 101, PLAY_PAUSE holds (`data-state` paused, the `<video>` paused with its picture, the seek bar with "Paused" and "1 min behind live"), resume asks the mock's archive for the pause minute (`X-Mock-Archive-Start`) and plays it; on 110 (no catch-up, as 66c's e2e) the head's badge, then resume plays live with the hint. (Built: the e2e first also waited for live at the archive's end; the desktop's native HLS stalled at one archive's end without `ended` in one of two runs, the controller reopened the grown archive and played on, so that wait was dropped: see the leg's row.) `misfits()` over the paused bar and the hint at both text sizes there (the walk can't pause).
      - **Text-fit walk:** after `look('player')`, "Start over" (RIGHT ×6 or LEFT in Arabic, OK) and `look('player-behind')`: the catch-up's seek bar with "N min behind live", both sizes.
  - [x] 66e. **Rewind on live, and Go live.** **Done in leg 186** (PR #222 as `dd2ff39`).
    - RW and LEFT on live open catch-up at now minus one step.
    - FF past now, and "Go live", return to live.
    - The time behind live is shown.
    - **Done when:** standard done.
    - **Refined in leg 186 (before building):**
      - **Which keys:** on a channel playing live (no catch-up, no movie, no card, no hold, no zap waiting), **RW** rewinds `JUMP_STEP_MS` (5 minutes), and **LEFT rewinds `SEEK_STEP_MS` (a minute) only while the bar is hidden**, as a catch-up's LEFT seeks only on the seek bar or with the bar hidden (25d). With the bar up, LEFT moves the focus as before. RIGHT and FF on live are unchanged (nothing ahead: RIGHT shows the bar, FF does nothing). The timeline runs left to right in every language, so LEFT is back in Arabic too.
      - **The programme:** the one on air now, from the app's `heldProgramme(row, now)` (66d's option: the list's now/next, when the channel's URL can carry catch-up). No programme: the keys do what they did (RW nothing, LEFT shows the bar). **The target stops at the programme's start**, as every catch-up's seek does (25d): the seek bar shows one programme, the previous programme is the guide's (its cell gone by, "From the start"), and a rewind into it would end on 25d's end card after a few minutes. So a RW in a programme's first 5 minutes plays it from its start.
      - **The shape (66d's):** the bar shows the programme as a catch-up at once, over the live stream, which plays on under it: the seek bar focused, the waiting target, "N min behind live". A held run of RW or LEFT moves the target further, as 25d's `seekBy` does, and **one URL play** follows `SEEK_DELAY_MS` after the keys rest. A seek by URL from a stream that is still live (66d's hold or this wait) is cut **down** to its minute, not to the nearest: never later than the target, so "now minus a 60 s step" asks 60–119 s back (66a's scenario was written for that); the newest minutes are the ones a provider may not have yet (66f).
        - **FF or RIGHT back to now before the keys rest:** the bar is live again, with no new play (the live stream never stopped).
        - **Anything else that drops a waiting seek** (a zap, a digit, Back, "Still watching?", a card when the live stream fails) drops the preview with it: the bar is live again, and the card's "Try again" plays live.
      - **"Go live"** is the seventh action, last (`GO_LIVE_ACTION` = 6, `PlayerAction` `'goLive'`), as 66c's "Start over" is: the other six keep their places and indices. The two never show together ("Start over" is live-only, "Go live" catch-up-only). The row of six has no room (leg 184's numbers), so it is drawn **at the end of the seek bar's row**, after "N min behind live": the seek bar gives up width (the row is 1664 px; the timeline takes 1127–1359 px today, measured in the app). RIGHT past the pencil reaches it, one line up (LEFT in Arabic).
        - **It shows while the catch-up came from live:** a hold, a rewind (its wait too), or a play asked for while its programme was on air (`askedOnAir`: a start over, a resume, their play-ons, a catch-up of the programme on air from the guide). Not for a programme gone by: its end card has "Watch live". The player keeps it in step through a private `fromLive` signal, set where `behind` is.
        - **OK on it** plays the bar's channel live (`go(target)`); during a rewind's wait it only drops the preview, as FF back to now does.
        - **Strings:** `player.goLive` (en "Go live", ar "انتقل إلى البث المباشر").
      - **"Picture: Stretch"** (left to 66e by leg 184), measured again in the app: in English with Larger text the six buttons need 1604 px plus five 12 px gaps, exactly the bar's 1664 px content width; flex then shrank the pencil from 72 to 68 px (leg 184's "about 11 px" counted the last button's margin). **Fix:** the row's buttons never shrink (`flex: none`), and Larger text's gaps go from 12 to 8 px (20 px spare). The walk gets a look on Stretch and a check that no button in the bar reaches into its padding (`misfits` measures a box's border, not its padding, so it never saw this).
      - **"The time behind live is shown":** 66d's `behind` covers it, with the rewind's wait counted as a hold is. Every rewind lands in the programme on air, so its plays are `askedOnAir`: no change of rule.
      - **Found while building (the e2e):** the keys take time, so RW then FF landed a few milliseconds short of now and played the archive's newest minute; the unit test's clock hadn't moved between the keys. **The live edge for seeks:** in a catch-up that came from live (a hold, a rewind, a play asked for on air), a forward seek to within `LIVE_EDGE_MS` (66b's 2 minutes) of now goes live, as 66b's archive end does: the archive has nothing newer there. Backward seeks never go live (LEFT still rewinds), and a programme gone by keeps 25d's rule (forward stops at its last minute). So one FF after a 5-minute rewind goes live. The unit test now moves the clock between the keys.
      - **Moved to 66f** (found in leg 185, not 66e's list): a catch-up that came from live and reaches its programme's end shows 25d's end card instead of running on into the next programme, and a seek after its programme has gone off air loses "behind live" (`askedOnAir` is per play).
      - **Tests:** `player-state.test.ts`: RW on live (the preview, one play after the keys rest, cut down to the minute; a held run; the programme's start), LEFT with the bar hidden and up, RIGHT and FF on live, back to now before the keys rest, the preview dropped by a zap and by a failure (Try again plays live), nothing without catch-up, without the option, while a zap waits, under a card, in a plain hold; "Go live" in a rewind, a hold, a start over and not in a programme gone by, live or a movie, its OK; 66c's "the catch-up's bar: the six buttons" now has "Go live". **e2e** `live-rewind.spec.ts` (en, ar; the mock's archive answers by an `onResponse` hook, as live-start-over): RW on 101 asks for now minus 5 minutes cut to the minute (or the programme's start), "Go live" at the seek row's end plays live, INFO then LEFT asks for a minute back, RW then FF asks nothing, 110 does nothing. `player-media.spec.ts` (en, ar): RW plays the archive with its picture moving, "Go live" plays live, `expectFits` on the bar with "Go live". **Text-fit walk:** "Go live" before `look('player-behind')`, a `look('player-stretch')`, and the padding check at every player look.
  - [ ] 66f. **Edge cases.**
    - When the newest minutes are refused, go one minute back, then to live with a message. Keep the lag found per source.
    - A pause longer than the provider holds the connection.
    - A channel whose catch-up days are unknown.
    - A catch-up that came from live (a start over, a resume, a rewind) reaching its programme's end: run on into the next programme (`programmeAt`) rather than 25d's end card, keeping "behind live" (added in leg 186).
    - **Done when:** standard done; e2e over 66a's scenario in en and ar.
    - **Refined in leg 187 (before building):**
      - **A refused archive rarely says 404.** Only Tizen's redirect probe turns an HTTP status into `PRV-HTTP-404` (`redirect-probe.ts`), and it skips every play once a source is remembered as `none`. The `<video>` (webOS, the desktop) reports a 404 as `MEDIA_ERR_SRC_NOT_SUPPORTED`, which `mediaError` makes `network` (`PRV-UNREACHABLE` after the ladder), or `unsupported` where the container can't play (the desktop's `.ts`); AVPlay says "connection failed". So "only `PRV-HTTP-404`" would never fire on the LG. **What counts as a refusal:** a catch-up that came from live (below) **fails before its first frame** (no `playing` in that play) with a `provider` failure that isn't an account problem (`PRV-AUTH`, `PRV-EXPIRED`, `PRV-BLOCKED`, `PRV-MAX-CONNECTIONS`). The offline TV (`internet`), `device`, `app` and the blocklist keep their cards. The controller's ladder still runs first (every URL, then backoff, 4 attempts in 60 s), so the step back follows its give-up.
      - **"Came from live" is now a chain** (`liveChain`), not one play: a catch-up asked while its programme was on air (66b's `askedOnAir`: a start over, a resume, a rewind, a catch-up of the programme on air from the guide), and every play that carries it on (a seek by URL, 66b's play-on, the run-on below, the step back). Any other play ends it (live, a zap, a programme gone by from the guide). "Behind live", "Go live" and the seeks' live edge read it, so a seek after the programme went off air keeps them. `askedOnAir` stays per play: it still tells an archive cut at the ask (66b's play-on) from a whole one.
      - **The ladder for a refusal:** the play's start was `d` behind now when it was asked (`askedAt − streamFrom`).
        - `d` within `NEWEST_MS` (10 minutes: the newest minutes), the play no step back already, and a minute earlier still inside the programme: **one minute further back**, once per ask (a step back's own refusal never steps again).
        - Otherwise, or when the step back is refused too: **the channel live, with a hint** above the bar for `INFO_MS`: `player.notYet` (en "This part isn't in the channel's archive yet: back to live", ar "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر"), as 66d's `liveAgain`, which any play or a close takes away. So a start over refused at its programme's start goes live with the hint at once.
      - **The lag found per source:** each refusal with `d` within `NEWEST_MS` teaches the source (`row.item.src`) that its archive runs at least `d` + one minute behind (the most found so far is kept). It lives **in the player, for the app's run** (a map keyed by source): a provider's lag is its recorder's state today, a learned value kept in kv would outlive a fix, and the data worker's `SourceFacts` would need a message for it (leg 183's first candidate, not taken; reversible). **Later plays use it:** a catch-up play from live whose start is nearer now than the lag starts at now − lag cut down to the minute (never before its programme's start), so a resume after a short pause or a one-minute rewind on that source asks for a minute that is there. The **live edge** of that source becomes the larger of `LIVE_EDGE_MS` and its lag: a forward seek inside it goes live, and 66b's play-on goes live inside it.
      - **A pause longer than the provider holds the connection** (66d's `release` when the controller leaves `paused` by itself):
        - **What the engines do:** the `<video>` pauses with its connection open and stops reading (`Html5Engine.pause`: `video.pause()`), AVPlay pauses its player; the controller's watchdog rests while paused. A provider that drops the idle socket either says nothing until the stream reads again, or the engine sends `error`: the controller's ladder then goes `reconnecting` and reopens the channel **live**. The app's return after a hide goes `reconnecting` too (`show()`), and on webOS and the desktop reopens the URL. Resume never needs the old connection (it plays the archive from the pause minute, a new play), so only these two reports matter. (The TVs' own behaviour on a long pause is 66g's.)
        - **Fix:** a hold **with catch-up** outlives its stream. When the controller leaves `paused` by itself (`reconnecting`, `opening`, `failed`, not the blocklist's refusal), the player stops the stream (`controller.stop()`) and keeps the hold: the bar stays up at the pause time with "Paused" (a new `holding` signal: the seek bar's badge reads it, since the state is `idle`), the time behind live grows, and resume (PLAY_PAUSE, OK on the seek bar) plays the archive from the pause minute. The picture is gone (black): an honest stop. A **plain hold** (no catch-up) still ends as 66d did (the controller's reconnect plays live). The bar no longer hides while held, whatever the state. The config's refusal ends a hold first.
      - **A channel whose catch-up days are unknown** (`archiveDays` `Infinity`): the programme on air is minutes old, so start over, the hold and the rewind work as with known days (`startOverProgramme`, `heldProgramme`: tests pin it). If the provider keeps no archive for that channel after all, every play from live is refused: the ladder above ends live with the hint (a start over at once). A programme gone by from the guide keeps 25a's error card ("Try again"): unchanged.
      - **The run-on:** a catch-up of the chain whose archive ends at its programme's end (`ended` at the last minute or later; a cut archive keeps 66b's play-on) asks `programmeAt(row, end)` for the next programme. Its end within the source's live edge of now: live. Otherwise the next programme from its start, as a play of the chain (behind live, "Go live"). No next programme (no guide there), or no `programmeAt`: 25d's end card, as before. The card for a programme gone by from the guide is unchanged.
      - **Native HLS and `ended`** (leg 185's stall): the controller's watchdog already reconnects a catch-up after 20 s of buffering, which plays on from where it was (the grown archive): the same as 66b's play-on, only later. What it missed is the live edge: **a catch-up of the chain that goes `reconnecting` within the source's live edge of now goes live** (the archive has nothing newer). Further back the controller's reconnect plays on. A position check of our own is not added; whether each TV sends `ended` is 66g's.
      - **Tests:** `player-state.test.ts`: the refusal and the step back (request starts, once per ask), live with the hint after a second refusal, at a programme's start, past `NEWEST_MS`, failures that don't count (offline, unsupported, an account problem, a failure after a frame, a programme gone by from the guide); the lag learned (the next rewind and resume start further back, not before the programme; another source untouched; the larger live edge for FF and the play-on); the hold kept through `reconnecting` and `failed` (one stop, "Paused", the bar up, resume from the pause minute), a plain hold ended as before, the blocklist's refusal not kept; the run-on (the next programme behind live, live inside the edge, the card without a next programme); `reconnecting` near live goes live and further back doesn't; behind live and "Go live" kept by a seek after the programme went off air. `catchup.test.ts`: start over and the hold on a channel with no days. **e2e** `live-lag.spec.ts` (en, ar) over scenario `catchup-lag`: LEFT with the bar hidden on 101 asks a minute back (404), then a minute further (200); with a 240 s lag both are refused and the bar is live with the hint (`misfits` on it at both sizes). `player-media.spec.ts`: the step back plays with its picture moving.
  - [ ] 66g. **[needs TV]** Start over, pause and rewind on the LG and the Samsung, together with step 41's catch-up list: position from 0, RIGHT in an HLS archive, the PLAY and PAUSE keys.
    - **Done when:** results.md has the rows; any fault becomes a step.
- [ ] 67. **Live preview while browsing (#7).** 5 legs. PLAN-2 §6.6.
  - **Refine first against:**
    - `packages/player/src/engine.ts:202` (`setRect`), `controller.ts:658-662` (`setPicture`), `html5-engine.ts:265-278`;
    - `packages/platform-tizen/src/avplay-engine.ts:552-556`;
    - `apps/tv/src/player/stage.ts` and `player.css:9-34`;
    - the Lab's box (`apps/tv/src/lab/lab.css:324-341`, `avplay-player.ts:273`);
    - `live-state.ts`;
    - ADR-004.
  - [ ] 67a. **The controller.** A preview rect, separate from the picture mode (the 4:3 box sits inside the preview), changed without reopening the stream.
    - **Done when:** standard done, with the fake engine.
  - [ ] 67b. **The live screen.**
    - A box beside the list with a transparent hole; the rest of the screen stays opaque (`html[data-preview]`).
    - A channel plays once the focus rests on it (debounced). Leaving the list stops it.
    - Physical CSS only.
    - **Done when:** standard done, with text-fit for the narrower list.
  - [ ] 67c. **To full screen and back.**
    - OK goes full screen without a restart.
    - BACK from the player returns to the list, and the preview goes on.
    - Locked, adult and radio channels never preview.
    - A setting "Preview while browsing", on by default.
    - **Done when:** standard done.
  - [ ] 67d. **Tests at scale.**
    - e2e in en and ar.
    - Rapid moves through the list open no stream for each channel passed.
    - The provider's single connection is respected (close before open).
    - **Done when:** standard done.
  - [ ] 67e. **[needs TV]** The box's place and size, black flashes, the 4:3 mode, and moving fast, on both TVs.
    - **Done when:** results.md has the rows and screenshots.

### Phase 14: the guide's features and the prayer pack
- [ ] 68. **Reminders and Follow my team (#4).** 7 legs. PLAN-2 §6.7.
  - **Refine first against:**
    - 62a's alert host and 62b's extras worker;
    - `packages/core/src/epg-guide.ts` (the bucket columns);
    - `packages/core/src/search.ts` (`normalizeName`, AND words);
    - `packages/data/src/profile.ts` (optional fields);
    - `apps/tv/src/guide/` (programme details) and `apps/tv/src/search/`.
  - [ ] 68a. **Reminders in the data.**
    - An optional profile field `reminders`: channel key, start, title; at most 100; past ones dropped.
    - Its edit operations, and kept in the backup.
    - **Done when:** standard done, with the profile's version pins.
  - [ ] 68b. **Remind me.**
    - "Remind me" on a future programme's details.
    - An alert one minute before (Watch / Dismiss), while Lablo is open.
    - A Reminders page to remove them, in a lazy file.
    - **Done when:** standard done; e2e with the clock pinned.
  - [ ] 68c. **The guide scan.**
    - `scanGuide(terms)` in core, run by the extras worker in chunks, over every guide's current generation.
    - Cached per text and generation.
    - **Done when:** standard done; the bench at scale is in the row.
  - [ ] 68d. **The My teams page.**
    - Add up to 10 texts with the app's keyboard.
    - Matches are grouped by day. OK opens the programme's details: Watch live / Start over / Remind me.
    - In a lazy file.
    - **Done when:** standard done.
  - [ ] 68e. **Remind me of all.**
    - A switch for each followed text that adds reminders for new matches after each guide refresh.
    - A Home shelf, "Coming up for you".
    - **Done when:** standard done.
  - [ ] 68f. **Wording and limits.**
    - No team, league or broadcaster names in the app, the tests or the store copy. A test scans the catalogs for them.
    - Low-memory TVs scan fewer days.
    - **Done when:** standard done; mutation covers the scan and the reminder clock.
  - [ ] 68g. **[needs TV]** The scan's time at scale on the Samsung, and an alert over AVPlay and over the LG's `<video>`.
    - **Done when:** results.md has the rows.
- [ ] 69. **Ramadan and prayer pack (#3).** 7 legs. PLAN-2 §6.8.
  - **Refine first against:**
    - 62a;
    - `packages/ui/src/i18n/format.ts` (times, Arabic digits) and ADR-011;
    - `apps/tv/src/player/player-memory.ts` (`player.options`);
    - `packages/player/src/engine.ts` (no mute yet);
    - `platforms/tizen/config.xml`'s privileges;
    - `tools/build/src/acg.ts`.
  - [ ] 69a. **Prayer times in core.**
    - Sun position.
    - Methods: Umm al-Qura, MWL, ISNA, Egypt, Karachi, Gulf, Dubai.
    - Asr: Shafi'i or Hanafi. A high-latitude rule.
    - Computed in UTC from the coordinates, shown in the TV's zone.
    - Published test vectors for several cities and dates.
    - **Done when:** standard done.
  - [ ] 69b. **The Hijri date.**
    - A compact Umm al-Qura month table, with conversion both ways and a ±1 day adjust.
    - Test vectors from the official calendar.
    - **Done when:** standard done.
  - [ ] 69c. **The cities.**
    - GeoNames cities (CC BY 4.0, credited in About) for the GCC, Egypt, the Levant, the Maghreb, North America and Europe's large cities.
    - Names in en and ar, coordinates, and the country's default method.
    - In a lazy file, with a size line.
    - A search picker with the app's keyboard.
    - **Done when:** standard done; the file's size is in the row.
  - [ ] 69d. **Mute.**
    - `mute()` and `unmute()` on the engines: `<video>.muted`, and on Tizen the route found in refine (`tizen.tvaudiocontrol` and its privilege, or the AVPlay route).
    - Any new privilege goes into config.xml.
    - **Done when:** standard done.
  - [ ] 69e. **Prayer settings and alerts.**
    - A "Prayer times" page: city, method, Asr, minutes per prayer, and an alert per prayer (Off / Notice / Pause / Mute) with its length.
    - The alert goes through 62a. Playback resumes or unmutes after that time, or on OK.
    - **Done when:** standard done; e2e with the clock pinned.
  - [ ] 69f. **Ramadan.**
    - In the Hijri month of Ramadan, Iftar and Suhoor countdowns in the live header and the info bar.
    - An option to show the Hijri date beside the clock.
    - **Done when:** standard done; e2e with the clock pinned in Ramadan 1448 (2027-02).
  - [ ] 69g. **[needs TV]** Pause and mute by alert on both TVs. A native reader checks the Arabic wording (Omar's list).
    - **Done when:** results.md has the rows.

### Phase 15: the licence, the trial, the lock and purchase
- [ ] 70. **The licence's design.** 3 legs. PLAN-2 §6.1, §4 and §9.
  - **Refine first against:**
    - ADR-005, ADR-006 and ADR-013;
    - `packages/crypto/src/backup.ts`, `backup-code.ts` and `sign.ts`;
    - `packages/protocol/src/config.ts`, `pairing.ts` and `wire.ts`;
    - `tools/sign-config`;
    - `packages/data/src/backup-service.ts:619-635`.
  - [ ] 70a. **ADR-016 and the schemas.**
    - ADR-016 covers the trial, the token, the household, and the store hosts the server may call. It amends ADR-005's list of what the backend handles.
    - `packages/protocol/src/licence.ts`: check, redeem, household, seat, purchase, token.
    - The config's `licence` policy: `rules[]` per platform, country and version; `trialDays`; `graceDays`; `tokenKeys`. sign-config supports it.
    - `docs/store/payments-questions.md`: the two tickets for Omar (PLAN-2 §9).
    - **Done when:** standard done.
  - [ ] 70b. **The TV's licence keys.**
    - `licenceKey = HMAC(master, "licence")`, the `tvId`, the secret that proves possession, and the check of the token's signature.
    - Test vectors shared by the TV and the server, checked on Chromium 68.
    - **Done when:** standard done.
  - [ ] 70c. **The Lablo code's keys.**
    - The household key from a random code (the backup code's format, scrypt), `householdId`, the seat token and the sealed `link` envelope.
    - Test vectors.
    - **Done when:** standard done.
- [ ] 71. **The licence server.** 4 legs.
  - **Refine first against:**
    - `apps/web/prisma/schema.prisma`;
    - `apps/web/src/server/{http,pair,backup,rate-limit}.ts`;
    - `apps/web/test/web-db.ts:59-87` and `database.web.test.ts:67`;
    - `e2e/no-plaintext.ts`;
    - `eslint.config.js:108-143`.
  - [ ] 71a. **Tables, with a dev migration.**
    - Trial: the tvId hash, the secret's hash, platform, first seen, the lock-on date.
    - Household.
    - Licence: kind, until, store, receipt hash, refunded.
    - Seat, with a sealed label.
    - Voucher: code hash, kind, uses.
    - The guard tests change on purpose: the table count. There is still no raw device ID and no email.
    - The production migration is step 34's, with Omar's OK.
    - **Done when:** standard done.
  - [ ] 71b. **Endpoints.**
    - check: registers or reads, and answers a signed token with `serverNow`;
    - redeem, household create, seat add and remove (at most 5);
    - rate limits;
    - the signing key comes from env (`LABLO_LICENCE_KEY`) and rotates through the config's `tokenKeys`.
    - **Done when:** standard done; the no-plaintext search covers the new tables.
  - [ ] 71c. **Store verification.**
    - Samsung's `/invoice/verify` and `/invoice/apply`; the DPI key stays on the server.
    - The Paymentwall pingback, with its signature checked.
    - Both sit behind fakes in tests. The outbound lint allows exactly those hosts, in `apps/web/src/server/stores/`.
    - **Done when:** standard done.
  - [ ] 71d. **The admin CLI and runbook.**
    - `pnpm licence`: vouchers (beta lifetime, reviewer), refund (the licence ends at the next check), seat reset, lookup by voucher or receipt.
    - `docs/runbooks/licence.md`.
    - **Done when:** standard done.
- [ ] 72. **The licence on the TV: countdown and lock.** 4 legs.
  - **Refine first against:**
    - `packages/data/src/config-schedule.ts` and `config-check.ts`;
    - `apps/tv/src/gate/`;
    - `apps/tv/src/settings/settings-items.ts`;
    - `main.tsx` (the start order);
    - ADR-014.
  - [ ] 72a. **The licence worker.**
    - It checks after the first paint and every 12 h, then verifies and caches the token.
    - It keeps the largest `serverNow` it has seen, so a clock set back never extends a trial.
    - It works out the state, with `graceDays` offline.
    - main.js gets only a small state signal.
    - **Done when:** standard done.
  - [ ] 72b. **The countdown.**
    - A chip on the live header ("12 days left", with plurals in en and ar), from day 1, while the lock is on for this store.
    - A Settings row "Licence" that opens `licence.js` (lazy).
    - **Done when:** standard done.
  - [ ] 72c. **The lock.**
    - When locked, live, the guide, movies, series, search and the player show the lock card: Buy / I already have a licence.
    - Settings, Check the connection, Send a report, Help, Backup, About and Licence stay open.
    - The config's rule applies per store and country. A late switch-on gives 6 weeks from that day.
    - Add step 63's funnel steps.
    - **Done when:** standard done.
  - [ ] 72d. **Tests over time.** e2e with the clock pinned on days 1, 41, 42 and 43; offline grace; the clock set back; unlock by voucher; the lock off by config; in en and ar.
    - **Done when:** standard done.
- [ ] 73. **The Lablo code, linking and seats.** 3 legs. PLAN-2 §6.2.
  - [ ] 73a. **Create.**
    - At the first purchase (or from Licence › Your TVs) the TV makes the household.
    - It shows the Lablo code once; after that, in Settings behind the PIN.
    - The key is kept in `kv` and sealed in the backup.
    - **Done when:** standard done.
  - [ ] 73b. **Add and remove TVs.**
    - On a new TV, "I already have a licence" shows a QR and a short code.
    - A TV already in scans or types it (pairing purpose `link`) and sends the household key sealed. Or the user types the Lablo code.
    - At most 5 seats. Any TV can remove a TV.
    - **Done when:** standard done.
  - [ ] 73c. **Two TVs in e2e.**
    - Two browser contexts link.
    - A sixth seat is refused.
    - A removed TV locks at its next check.
    - No plaintext crosses the server.
    - **Done when:** standard done.
- [ ] 74. **Purchase, the fake store and vouchers.** 2 legs.
  - [ ] 74a. **The flow.**
    - A `Store` interface in platform-api: products with the store's own price text, buy, restore.
    - A fake store in platform-browser.
    - The Buy screen: 1-year pass, lifetime, "Refund within 14 days", 5 TVs.
    - A purchase creates or joins the household.
    - The voucher entry.
    - **Done when:** standard done.
  - [ ] 74b. **Tests.** e2e of a purchase, a restore after reinstall, a refund that locks at the next check, and a reviewer voucher; in en and ar.
    - **Done when:** standard done.
- [ ] 75. **LG: Paymentwall.** 2 legs.
  - [ ] 75a. **The adapter.**
    - Paymentwall's hosted form, or a QR to pay on the phone, in platform-webos.
    - The server's pingback.
    - The `webos` lock rule in the config.
    - No luna call, so the ACG check stays empty.
    - **Done when:** standard done.
  - [ ] 75b. **[needs Omar: the Paymentwall account] [needs TV]**
    - A sandbox purchase on the LG, and a restore after reinstall.
    - The submission form's paid-content fields, filled in `docs/store/lg-submission.md`.
    - **Done when:** results.md has the rows.
- [ ] 76. **Samsung: Checkout.** 2 legs.
  - [ ] 76a. **The adapter.**
    - `webapis.billing` in platform-tizen: the country check, the product list, `buyItem`, the purchase list.
    - The server applies and verifies the purchase.
    - `sso.partner`, `productinfo` and `billing` appear only in a Partner build (a build flag and a second config.xml), so the Public Seller build never declares them.
    - **Done when:** standard done.
  - [ ] 76b. **[needs Omar: Partner status and DPI] [needs TV]**
    - A sandbox purchase with a test buyer on the Samsung, and a restore after reinstall.
    - The price screenshot and the tester notes.
    - **Done when:** results.md has the rows.

### Phase 16: the real-time relay, the phone companion and the family helper
- [ ] 77. **The relay (ADR-017).** 5 legs. PLAN-2 §6.3.
  - **Refine first against:**
    - ADR-005 and ADR-006;
    - `packages/crypto/src/pairing.ts` and `packages/protocol/src/pairing.ts`;
    - `apps/web/next.config.ts` (CSP);
    - `eslint.config.js:88,108-138`;
    - `apps/web/src/phone/`;
    - `test/ci-changes.test.ts` (a new app must be listed).
  - [ ] 77a. **ADR-017 and `apps/relay`.**
    - A Cloudflare Worker with a Durable Object per room, using WebSocket.
    - Frames are ciphertext only. Room ids are random, with a time-to-live and rate limits.
    - Local runs use Wrangler's dev server. Add the CI job.
    - It imports only protocol and crypto.
    - **Done when:** standard done.
  - [ ] 77b. **The frames.**
    - hello, key, text, search, results, lineup, edit, ack, bye.
    - Each frame is sealed under the session key, with counters and a replay guard.
    - Test vectors.
    - **Done when:** standard done.
  - [ ] 77c. **The TV's client.** A companion worker (WebSocket, reconnect, the room's life) with its own budget.
    - **Done when:** standard done.
  - [ ] 77d. **The phone's client.**
    - The `/r` page's shell in `apps/web`, in en and ar.
    - CSP `connect-src` allows the relay host on that route only, and the lint exception covers its file only.
    - **Done when:** standard done.
  - [ ] 77e. **Abuse and load.** Many rooms, the limits, a room nobody joins, and a runbook. Cloudflare's account is step 34's.
    - **Done when:** standard done.
- [ ] 78. **Phone companion (#1).** 10 legs.
  - **Refine first against:**
    - 77;
    - `packages/platform-api/src/index.ts:60-87` (`Intent`);
    - `packages/ui/src/focus/navigator.ts` and `remote.ts:42`;
    - the text editor and keyboard (`packages/ui/src/focus/keyboard-layouts.ts`);
    - `packages/data/src/query-service.ts` (search);
    - `favourite-edits.ts` and `channel-changes.ts`;
    - `apps/tv/src/settings/groups-state.ts` and `channel-edit.ts`.
  - [ ] 78a. **Joining.**
    - "Phone remote" on the TV, from Settings and from a colour key.
    - A QR with the TV's key and the room.
    - The typed code, with a number to compare on both screens.
    - **Done when:** standard done.
  - [ ] 78b. **The remote pad.**
    - Arrows, OK, Back, Home, channel up and down, numbers, colour keys, play and pause, sent as Intents.
    - A latency harness on the desktop.
    - **Done when:** standard done.
  - [ ] 78c. **The keyboard.** Text from the phone goes into the TV's focused field; the TV's own keyboard closes while the phone types.
    - **Done when:** standard done.
  - [ ] 78d. **Search on the phone.** The query runs on the TV; the results are paged to the phone, sealed; OK plays on the TV.
    - **Done when:** standard done.
  - [ ] 78e. **The lineup, read.** The TV pages its groups, lists and channels to the phone.
    - **Done when:** standard done.
  - [ ] 78f. **The lineup, edited,** through `ProfileEdit`:
    - favourites and lists: add, remove, move, new, rename, delete;
    - groups: hide, show, order;
    - channels: hide, rename, number. Lock needs the PIN on the TV.
    - **Done when:** standard done.
  - [ ] 78g. **Reordering channels inside a group.** A new data operation, built only if refine shows it fits the 2,000-edit cap and the query worker. Otherwise record that it wasn't done, and why.
    - **Done when:** standard done, or the decision is in the row.
  - [ ] 78h. **The phone page's finish.**
    - RTL, focus and touch sizes, the screen reader, en and ar.
    - e2e with the phone and the TV (the two projects in the web Playwright config).
    - **Done when:** standard done.
  - [ ] 78i. **No plaintext.** The relay's logs and frames hold no channel name, URL or login.
    - **Done when:** standard done, with mutation of the sealing.
  - [ ] 78j. **[needs TV]** Key to focus move in under 300 ms on both TVs, and typing into a TV field.
    - **Done when:** results.md has the rows.
- [ ] 79. **Family helper (#5).** 6 legs. PLAN-2 §6.4.
  - [ ] 79a. **Enrolment.**
    - An approval on the TV, with the number compared on both screens.
    - A long-term phone key kept on the TV and in the backup.
    - Settings › Trusted phones, with remove.
    - **Done when:** standard done.
  - [ ] 79b. **The TV listens.** While Lablo is open, the TV joins its helpers' room, and "Helper connected" shows on the TV.
    - **Done when:** standard done.
  - [ ] 79c. **The helper's page.** The TVs this phone helps (keys in the phone's IndexedDB), with connect from anywhere.
    - **Done when:** standard done.
  - [ ] 79d. **What a helper can do.**
    - Step 78's lineup edits.
    - A set of settings: language, Larger text, captions.
    - Adding a source through the sealed pairing payload.
    - Parental changes still need the PIN on the TV.
    - **Done when:** standard done.
  - [ ] 79e. **Tests.** e2e over two contexts, no plaintext, and mutation of the approval.
    - **Done when:** standard done.
  - [ ] 79f. **[needs TV]** A helper on mobile data editing the LG.
    - **Done when:** results.md has the rows.

### Phase 17: sync and viewer profiles
- [ ] 80. **Sync across TVs (#6).** 9 legs. PLAN-2 §6.2.
  - **Refine first against:**
    - 73;
    - `packages/data/src/profile.ts` (version 9, migrations at :368-389);
    - `backup-service.ts` and `logins.ts:123-140`;
    - `packages/protocol/src/backup-limits.ts`;
    - `apps/web/src/server/backup.ts`.
  - [ ] 80a. **ADR-018.**
    - Sections: favourites and lists, channel edits, groups, progress and shows, recents, settings. Sources go only with "Include logins and links" on.
    - Sealed under keys from the household key, with revisions and merge rules per section.
    - **Done when:** standard done.
  - [ ] 80b. **The server.**
    - Sync documents per household and section: ciphertext in the blob store, with revision, size and date.
    - Get and put with a revision check.
    - A no-plaintext test.
    - **Done when:** standard done.
  - [ ] 80c. **Merge in core.** A per-section merge with item times and tombstones, with fast-check property tests.
    - **Done when:** standard done.
  - [ ] 80d. **Profile v10.** Item times and tombstones, the migration, and the version pins.
    - **Done when:** standard done.
  - [ ] 80e. **The sync worker.** It pulls at start and every few minutes, and pushes changed sections after edits (debounced).
    - **Done when:** standard done.
  - [ ] 80f. **Apply.** Merged sections go into the profile and the query worker. Licence › Your TVs shows "Synced just now".
    - **Done when:** standard done.
  - [ ] 80g. **With the backup.** A wiped TV restores from its backup, then pulls. Test that order.
    - **Done when:** standard done.
  - [ ] 80h. **Two TVs in e2e.**
    - An edit on one shows on the other.
    - Offline edits on both merge.
    - Removals stay removed.
    - No plaintext crosses the server.
    - **Done when:** standard done.
  - [ ] 80i. **[needs TV]** The LG and the Samsung linked, with an edit on each.
    - **Done when:** results.md has the rows.
- [ ] 81. **Viewer profiles and a kids profile (#8).** 8 legs. PLAN-2 §6.9.
  - **Refine first against:**
    - 80d;
    - `packages/data/src/parental.ts`;
    - `query-service.ts` (`LockView`);
    - `packages/core/src/adult.ts`;
    - `player-memory.ts`;
    - `profile.test.ts`.
  - [ ] 81a. **Profile v11.**
    - Up to 5 viewers, each with a name, colour and kind, and their own favourites, lists, recents, progress and player preferences.
    - Everything that exists today goes to viewer 1.
    - A large fixture stays under the backup's cap.
    - **Done when:** standard done.
  - [ ] 81b. **The query worker per viewer,** and the kids allow-list in `LockView`.
    - **Done when:** standard done.
  - [ ] 81c. **Who's watching?**
    - Asked at start, and off when there is one viewer.
    - Switching from Settings and from the live header.
    - **Done when:** standard done.
  - [ ] 81d. **Manage viewers.** Add, rename, colour, remove, and the kids switch with its lists and groups.
    - **Done when:** standard done.
  - [ ] 81e. **Kids.**
    - Only the allowed lists and groups.
    - No Settings; search covers the allowed content only.
    - Leaving needs the PIN.
    - Adult content is always locked.
    - **Done when:** standard done.
  - [ ] 81f. **Preferences, per viewer or per TV.**
    - Per viewer: subtitle size, audio and subtitle languages, captions.
    - Per TV: buffer, clock, prayer.
    - **Done when:** standard done.
  - [ ] 81g. **Sync and backup of viewers,** with e2e in en and ar.
    - **Done when:** standard done.
  - [ ] 81h. **[needs TV]** The picker and switching on both TVs.
    - **Done when:** results.md has the rows.

### Phase 18: appearance, growth and languages
- [ ] 82. **Themes and layouts (#10).** 6 legs. PLAN-2 §6.10.
  - **Refine first against:**
    - `packages/ui/src/styles/tokens.css:10-36`;
    - `packages/ui/src/design/tokens.ts:38-63`;
    - `test/ui-tokens.test.ts:56-103`;
    - `apps/tv/src/player/appearance.ts`;
    - `Tile.css:52` and `player.css`;
    - `apps/tv/src/live/`;
    - `packages/ui`'s `VirtualGrid`.
  - [ ] 82a. **Themes.**
    - `html[data-theme]`, with a light theme and two more.
    - A contrast test per theme.
    - The hard-coded colours move to tokens.
    - The player's overlays stay dark in every theme.
    - **Done when:** standard done; screenshots of each theme are checked by eye.
  - [ ] 82b. **The Appearance page.** Theme, list density, logo size, guide density and channel view, kept in `player.options`.
    - **Done when:** standard done.
  - [ ] 82c. **Density and logo size** through the row scale, with the text-fit matrix (density × Larger text × en and ar).
    - **Done when:** standard done.
  - [ ] 82d. **A channel grid view** on the live screen (VirtualGrid, RTL).
    - **Done when:** standard done.
  - [ ] 82e. **Guide density.** Rows per screen and the timeline's width.
    - **Done when:** standard done.
  - [ ] 82f. **The engines run** on Chromium 68 for every theme and density.
    - **Done when:** standard done.
- [ ] 83. **Growth links (#13, web).** 3 legs. PLAN-2 §6.13.
  - **Refine first against:**
    - `apps/web/src/app/`;
    - `apps/web/src/phone/` (the success screen, the catalog);
    - `next.config.ts` (CSP);
    - `apps/web/test/web-db.ts` and `database.web.test.ts`;
    - `packages/protocol/src/legal.ts`.
  - [ ] 83a. **A landing page** `/`, in en and ar: what Lablo is, the stores' links (from a config list), and the privacy note.
    - **Done when:** standard done.
  - [ ] 83b. **Share and rate,** on the phone page's success screen.
    - "Share with family": Web Share, or copy a link.
    - "Rate Lablo": the store page of the TV's platform, which the TV's status word names.
    - **Done when:** standard done.
  - [ ] 83c. **The email opt-in.**
    - A `Subscriber` table, apart from every TV and household row.
    - Double opt-in and unsubscribe.
    - The provider sits behind an interface with a fake; Omar's account comes at step 34.
    - The guard tests allow `email` in that table only, and `legal.ts` says it.
    - **Done when:** standard done.
- [ ] 84. **French (Canada) and Spanish (US) (#9).** 8 legs. PLAN-2 §6.11.
  - **Refine first against:**
    - `packages/ui/src/i18n/runtime.ts:14-20` and `format.ts`;
    - `packages/core/src/plural.ts`;
    - `apps/tv/src/i18n/index.ts`;
    - `apps/tv/src/onboarding/onboarding-state.ts:47`;
    - `apps/tv/src/settings/language-choice.ts`;
    - `main.tsx:696`;
    - `player-memory.ts:89`;
    - `keyboard-layouts.ts:19`;
    - `help-text.ts` and `legal.ts`;
    - `packages/protocol/src/diag.ts:57`;
    - `apps/web/src/phone/catalog.ts`;
    - `e2e/text-fit.spec.ts:45-48` and `test/i18n-cldr.test.ts`.
  - [ ] 84a. **The runtime for any number of languages.**
    - `Language`, `resolveLocale`, plural rules for fr and es, and `format.ts`'s names, hour cycles and date orders.
    - Catalogs beyond English load on demand. **Done for Arabic in step 61d** (`ar.js`, `createLanguages` in `apps/tv/src/i18n/index.ts`): fr and es add a line each to its `files` and to `APP_LAZY`, and onboarding's "Choose your language" screen and the backup look-up then load every language.
    - **Done when:** standard done.
  - [ ] 84b. **Language lists, keyboard and tracks.**
    - The five hard-coded lists are generalised, and Settings › Language becomes a list.
    - Accented keys for French and Spanish.
    - Audio and subtitle languages fr and es.
    - **Done when:** standard done.
  - [ ] 84c. **The fr-CA catalog,** drafted and marked for native review.
    - **Done when:** standard done; every key is present.
  - [ ] 84d. **The es-US catalog,** the same way.
    - **Done when:** standard done; every key is present.
  - [ ] 84e. **Help, legal, the phone page and the web pages,** in both languages. Legal waits for counsel.
    - **Done when:** standard done.
  - [ ] 84f. **Text fit in four languages,** at both text sizes. Add a CI shard if the e2e job's time needs it.
    - **Done when:** standard done.
  - [ ] 84g. **Listings and locale lists.**
    - Store copy in fr-CA and es-US, and the Canada listing.
    - The report's and telemetry's locale lists.
    - **Done when:** standard done.
  - [ ] 84h. **[needs Omar: native reviewers]** Their fixes.
    - **Done when:** the catalogs' review marks are gone.

### Phase 19: release
- [ ] 85. **Texts for a paid app.** 3 legs.
  - [ ] 85a. **Legal.**
    - `legal.ts` terms: the licence, the trial, the 14-day refund, 5 TVs, transfers.
    - `legal.ts` privacy: the licence record, the household, sync, the relay, the email opt-in, funnel telemetry.
    - `legal.test.ts`, and the consent wording on the TV and the phone.
    - It stays `LEGAL_DRAFT` until counsel's text.
    - **Done when:** standard done.
  - [ ] 85b. **The store pack.**
    - Listings in en and ar without "free": a paid app, the trial, 5 TVs.
    - The Samsung submission's purchase slide, test card and vouchers, and the tester notes.
    - The LG form's paid-content fields.
    - The beta kit's licence voucher.
    - The screenshot plan for the new features.
    - **Done when:** standard done; `release:check` knows the new placeholders.
  - [ ] 85c. **The plans.** PLAN.md's "free" lines are marked as replaced by PLAN-2, and architecture.md gets "Built in" notes for phase 2.
    - **Done when:** the docs are merged.
- [ ] 86. **Regression and the release build.** 3 legs.
  - [ ] 86a. **Everything.**
    - `pnpm verify`, every e2e spec, and the engines on Chromium 68.
    - Text fit in four languages.
    - A mutation sample over phase 2's logic.
    - The budget table.
    - **Done when:** all green; the table is in the row.
  - [ ] 86b. **Start-up with everything in.** Cold start to the last channel on the desktop (throttled), against step 41's numbers. Nothing new runs on the start path before the first frame.
    - **Done when:** standard done.
  - [ ] 86c. **The release build.**
    - Version 1.1.0 (Omar's decision 9: v1 is the tag; this build is Lablo 1.1) and both packages.
    - `release:check` fails only on counsel's text, the domain and the test server.
    - **Done when:** the packages are built and listed in the row.
- **Then, in order:**
  1. The TV checks: step 21's Samsung half, the LG's 2 h soak after 59, 41, 42, and each feature's `[needs TV]` sub-step not yet run.
  2. Step 34.
  3. Step 46.
  4. Step 47.

## Omar's parallel track (not relay steps; see PLAN.md section 7)
- **Week 0–1:**
  - Decide the publishing company.
  - Test devices: you have one LG TV. Note its model and year for step 16. The Samsung route (used TV / remote lab / beta testers) is decided at step 16, using step 15's comparison.
  - Open Samsung Seller Office and submit the Partner application (Samsung Gulf). Open LG Seller Lounge.
  - "Lablo" trademark clearance in the US, CA, AE and SA. Domains.
- **Week 2–4:** counsel for ToS, privacy (PDPL, PIPEDA, Quebec Law 25) and DMCA policy; register the DMCA agent.
- **Before step 16:** install Tizen Studio and create the Samsung certificate (runbook from step 15).

**Phase 2 checklist** (2026-11-28; docs/PLAN-2.md §8 and §9; each handover repeats the open items):
| By | Item |
|---|---|
| now | Rotate the lionz provider password. Back up the Samsung `author.p12` in two places. |
| 1 Dec | Submit the Samsung Partner application (Samsung Gulf). Purchase on Samsung depends on it. |
| 3 Dec | Send the two store tickets (PLAN-2 §9): the trial-then-lock rule, the payment route, and licences bought elsewhere. Step 70a drafts them. |
| 5 Dec | Set up the publishing company. Brief counsel: ToS and privacy for a paid app, the 14-day refund policy, the DMCA agent. |
| 10 Dec | Step 34: the domain, Vercel, Neon, R2, Upstash, Cloudflare Workers and an email provider. The config key ceremony and the licence-signing key, each backed up in two places. |
| 12 Dec | Samsung DPI: the bank account and registration number. A Paymentwall merchant account. Trademark clearance (US, CA, AE, SA). |
| 20 Dec | The public test server. The beta route per store and 10–30 testers. Native reviewers for Arabic, French (Canada) and Spanish (US). |
| 5 Jan | Counsel's text. Prices per country in both stores. Test buyers and a test card for the reviewers. |

## Progress log
| Session | Date | Step | Result | Commit |
|---|---|---|---|---|
| 145 | 2026-11-24 | 39's shape and split; 39a built and merged; Q1-Q3 asked | 39's shape written against the code first (facts: the clock already on every browsing screen; the Guide key mapped but unused; the colour keys and PRE-CH per platform; the buffer tunables unread; the query worker's 1.3 KB), split into 39a-39d, three questions for Omar (the colour keys, the sleep timer with "Still watching?", "Fast start / Stable"). 39a built: the profile's `player.options` (one generic edit), Settings › "Player"'s "Clock while watching" (the corner clock with the bar hidden), the Guide key on the live screen, the guide and the player (`guideFromPlayer`). Unit 8,662; e2e 3 new + 25 + 10; mutation 50/50 (one survivor closed); `build:tv` +1.4 / +0.3 KB, query worker 149.0/150, no module change; engines 68 13/13. PR #170 green at the first run, merged as `4ac5201`. Next: Omar's answers to Q1-Q3, then 39b-39d. | `1eaaa03`, `c911e41`, `a1f152b`, `b521bbf`, `4ac5201` (PR #170) |
| 145 (cont.) | 2026-11-24 | Omar answered "1 1 1"; 39b built and merged; Samsung fixes as 39s1-39s6; 19b ticked | Omar's answers recorded (Q1-Q3 option 1). Main brought in PR #171 (the Samsung session's results). 39b refined (3 points) and built: the colour keys as shortcuts (red favourites: the star in the player, a second favourites panel over the live list; green the Guide key; yellow PRE-CH in the player; blue search on the live screen), dots via Button's `colourKey`, four key tokens. Unit 8,660; e2e 3 new + 32 + 10; mutation 30/30 + 1 equivalent (dead `stop` removed); `build:tv` +0.9 KB, no module change; engines 68 13/13. PR #172 merged as `ddaa00b` (media: one cap, one `epg-declared-300mb` flake, then green). On Omar's "1a" (his Samsung session): the TV findings became steps 39s1-39s6; 19b ticked on his word. 39c read ahead (5 points). Next: 39c. | `656e371`, `19bbabb`, `2c4fdd9`, `249970e`, `061dd04`, `ddaa00b` (PR #172) |
| 146 | 2026-11-24 | 39c built and merged | 39c refined against the code first (8 points: the guard as its own module, every key on any screen as activity, a pause not stopping the count, the sleep timer for the run only, the prompt's keys, a card winning over the prompt, the lifecycle, the rows and the words), then built: `player/watch-guard.ts` (the no-key count, the sleep timer, the 60-second prompt), the prompt on the player's card zone, Settings › "Player"'s rows six and seven, `stillWatching` in `player.options`. Gates as on the 39c line; mutation 153 of 153. PR #173 merged on green CI at the first run. | `b443e38`, `d2b6d8b`, merge `8880cf5` |
| 147 | 2026-11-24 | 39d built and merged | 39d refined against the code and Samsung's AVPlay reference first (7 points: setBufferingParam's facts, the numbers for Fast start and Stable, remote config's tunables as Fast start's, the tuning read at each play, the option in `player.options`, the row's words, the page's window); built: "Buffering", Settings › "Player"'s eighth row (`player/play-tuning.ts`, the controller's `tuning`, `LoadOptions.buffer`, AVPlay's `setBufferingParam` in IDLE, the page scrolling, `settings-window.ts`); refined while building: the give-up window grows with the open timeout (a 20 s timeout never gave up). Gates: unit 8,820, e2e `buffering.spec.ts` 3 of 3 + 25 related + `tv-bundle` 10, lint, typecheck, `build:tv` main.js 467.7 KB Tizen (+2.7), module diff (2 modules, core-js 173 / 2), engines 68 13 of 13, mutation 81 of 81; PR #174 green at the first run, merged | 254af1e, 9ef6a5d, 2868c35 |
| 148 | 2026-11-24 | 39s1 refined; Q1-Q2 asked; Omar's "1 1"; 39s1 built and merged | 39s1 refined against the code (6 points: every write path keeps its old data when the store is full but nobody is told; a profile upgrade under a full store started onboarding; a refresh needs twice its data's space; `unlimitedstorage` planned but never requested). Omar answered "1 1" (the guides go first; a line on the live screen and the reason in Settings). Built: `storage-room.ts` (the room from the guides, a guide's own room), abandon and prune split (deletes first), `loadProfile` from memory, the engine's retried profile save and `storage-state.ts`, the live line, the sources' rows, the words, the Tizen privilege. Refined while building (7 points). Gates as on the 39s1 line: unit 8,886, e2e 3 + 32 + 10, mutation 85/86 (8 survivors closed, 1 equivalent), `build:tv` +2.9 KB (query worker 149.3/150), engines 68 13/13. PR #175 green at the first run, merged as `ac2781e`. Next: 39s2. | `1c368e2`, `9748ac9`, `5e8f3d0`, `e3fe25f`, `ac2781e` (PR #175) |
| 149 | 2026-11-24 | 39s2 refined, built and merged | 39s2 refined against the code (5 points: any frame moved the source, so an outage's switch rung kept `.m3u8` for good; the rule; the 15 s unexplained by the build's timeouts; the cap; what stays). No question for Omar (one conventional rule; the cap's numbers are leg 149's choices). Built: `movesMemory` (the request's first container, or one after a definitive failure), `fallbackMs` (Fast start 6 s, Stable 12 s) through `armOpenTimer` with the ladder's `untriedLeft` and `otherFailedForGood`. Gates: unit 8,902, mutation 22/22, `build:tv` +0.4 KB, module diff unchanged (core-js 173/2), e2e 14, engines 68 13/13. PR #176 green after one media flake rerun, merged as `694a298`. Next: 39s3. | `ff2f4ae`, `c7740eb`, `694a298` (PR #176) |
| 150 | 2026-11-24 | 39s3 refined, built and merged | 39s3 refined against the code and the generated media (6 points: channel 104 runs 118 KB/s and live TS bursts one 6 s segment, so 600 KB never let AVPlay start; `stall`'s new `outage_ms`; `live-outages` for step 21's soak; the 6.9 s stall was AVPlay's buffering, which the controller waits 12 s on by design ("Connecting…" on the TV is `buffering`'s overlay); step 21's 10 s rule counts from the outage's end; what stays). No question for Omar. Built: `Outages` and `outageKey` (account and stream id; held requests closed at the outage's end; a scenario switch ends them; log lines), `MediaSource.liveBytesPerSecond`, the lab's `stall-ts` at 18 s of media (2,125,152 bytes for 104), `stalling-streams` by time (12 s), `live-outages` (60 s, then down 25 s), a controller test of the 6.9 s case, architecture.md §2 "Built in step 39s3", the mock runbook. Gates: unit 8,911 (9 load timeouts passed alone), mutation 36/36, `lab:media` 2/2, the real mock checked by curl; no TV source changed (`build:tv` and engines on CI). PR #177 green after one engines flake rerun (Chromium 53 DevTools start-up), merged as `7e947fe`. Next: 39s5 (39s4 needs the TV). | `c7b81f6`, `b46a06b`, `7e947fe` (PR #177) |
| 151 | 2026-11-24 | 39s5 refined, built and merged | 39s5 refined against the code and the Samsung lab's records (4 points: the lab found by a listing only because a space sorts before `.`, `/lab/i` matching `Lablo.wgt` too; the app had no 4K year gate, and AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` for a 4K file reads as `network`; AVPlay listed the MP4's `mov_text` tracks and sent no cue; S8's prebuffer 1 of 2). No question for Omar (two gaps recorded as later fixes). Built: `tizenPackageFile` (tools/build: the `.wgt` named after `<name>` without spaces, an older build's removed), `tizenPackageName` and `tizenManifest` (tools/device: the exact file from each manifest), a root test holding the two rules together, the lab's `hevc-4k` words, architecture.md §2 "Step 39s5" with §5's S4 row and §7's v1.2 row, the runbooks, results.md. Gates: unit 939 in the touched areas (the full suite in CI), mutation 16/16, `build:tv --target lab`, `pnpm device` asking for both exact names. PR #178 green after one media flake rerun, merged as `b0a3033`. Next: 39s6 (39s4 needs the TV). | `8781d2f`, `b0a3033` (PR #178) |
| 152 | 2026-11-24/25 | 39s6 refined, built and merged (open for the TV run) | 39s6 refined against the six reference scripts (8 points: `tools/tv` with a thin entry; `.tv.local.json` gitignored for the address and token; the raw TLS WebSocket; Samsung's remote messages and script; the inspector, with `screen` and `marks` instead of screenshots and `--port` for webOS; `was_execute` and the REST state; the soak's small sampler with a pure `StallDetector`; the gates). No question for Omar. Built: `ws.ts`, `remote.ts`, `cdp.ts`, `commands.ts`, `config.ts`, `args.ts`, `probes.ts`, `soak.ts`, `format.ts`, `main.ts`, the root test `tv-app-ids`, tv-setup.md §3.7. Refined while building (6 points, among them handlers passed at open and Node 22's error-from-`close()` recursion, found by CI). Gates: unit 92 in tools/tv (107 with tools/device and the root tests), lint, typecheck, mutation 78/78 (one first-run survivor closed); run locally against headless Chromium's DevTools and a fake TV over TLS. PR #179: the first run failed `verify` (the Node 22 bug) and hit `engines`' cap; green at the second run, merged as `9e775a0`. Next: step 40 (39s4 and 39s6's TV run need the TV). | `5aa0f83`, `e760188`, `9e775a0` (PR #179) |
| 153 | 2026-11-25 | 40 refined and split (40a–40d); Omar's answers; 40ci added; 40a built and merged | Step 40 refined against PLAN §4 and §7 and the code, split into 40a (the diagnostics page), 40b (test stream), 40c (help), 40d (legal pages). The leg stopped once without a handover after the refinement's commit; Omar's "retry" resumed it, and he answered the three questions in the tab: a factual legal draft marked "Draft for counsel" with a release check; the test stream's link from the remote config; support at `lablo.iptv@gmail.com`. His session `iptv-df` sent his decision for a CI speed-up step: added as 40ci, after 40a and before 40b, its facts checked against `ci.yml` and `engines.ts`. 40a built: `source-probe.ts` (a panel's `player_api.php` with the account, a playlist's first kilobyte, 10 s each, no URL), the ingest worker's `probe`, `DataEngine.checkSources` (the blocklist first), `last-play.ts` and main's `watchedPlayer`, `connection-check.ts` (the state and the verdict), `ConnectionPage.tsx`, 33 catalog keys in en and ar. Gates: unit 18 + 21 + 2 + 1 new, the settings' pins updated, the full run green once the load timeouts ran alone; lint, typecheck; `build:tv` (main.js 477.2 KB Tizen, settings.js 106.6, ingest 139.9, query 149.3); e2e 3 of 3 plus the media check and 21 settings specs; mutation 80 of 80. PR #180 merged on green CI at the first run. Next: 40ci. | `ddaacf7` |
| 154 | 2026-11-25 | 40ci CI speed-up built and merged | Measured first: PR runs took 27–29 min, set by engines (Chromium 53, 56 and 68 one after another, 25 min) and verify (`pnpm verify` as one chain, 17–22). `ci.yml`: engines is a matrix of one job per engine (`--self-test --engine <id>`, a cache key per engine, `old-engines-report-<id>`); verify is a matrix of five parts (lint and typecheck; unit; e2e `--project=chromium --shard=1/2` and `2/2`, each with `build:tv`; the throttled project alone with `--no-deps`). Found on the way: Playwright never shards a project another depends on, so a plain `--shard` ran all of chromium in each shard. PR #181's first run failed on a race in `tools/tv/src/cdp.test.ts` (fake sockets' timers started before the client's fetch; fixed, two mutants caught) and the `epg-declared-300mb` flake. PR #181's second run green in 12 m 46 s (was 27–29); the `workflow_dispatch` run 14 m 00 s, green after one rerun of the `auto-next` ar-SA flake. Memory notes updated (gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap). Merged on green CI. Next: 40b. | `018b4fc` |
| 155 | 2026-11-25 | 40b "Test stream" built and merged | Refined first (8 points in RELAY). The signed config's optional `testStream: { url }` (old apps strip it; `sign-config` takes only https) reaches `ConfigPolicy.testStream`. Settings › "Check the connection" gets a "Test stream" button and line when the config names a link and playback isn't off (five sources then); the test screen plays the link on the app's one player under a bar, Close/Back/STOP stop it; main's `testing` keeps its plays out of "Last stream" and telemetry. Verdict: failed test → `test`; played test + last stream failed by the provider or the internet → `streams`; played test + no server answered → `provider`. Unit +10 (31), e2e 6/6 plain (a 404 link: `PRV-UNREACHABLE`) and the media played path; `build:tv` main.js 478.7/500, settings.js 110.0/150, config worker 139.3/150; mutation 64/64 (3 main.tsx survivors closed by re-reading "Last stream" in the e2e). PR #182 green at the first run. Found: this PC's `.cache/media` predates the rename (burned-in "Zoma Test 1 SMPTE") | 8f67a10 |
| 156 | 2026-11-25 | 40c Help built and merged | Refined first (6 points in RELAY). Settings › "Help", the last row: seven topics, each a page with "Close"; their words in `help-text.ts` (settings.js only; main.js +0.3 KB), the screen's own names quoted from the catalogs; every code `classifyFailure` can give is explained (a unit test pins it); the support page shows the address and the report row's code. Gates: unit 9248, typecheck, lint, `build:tv` (main 479.0, settings 121.5), e2e 3/3 + the report test, mutation 31/31. PR #183 green at the first run. | `3f57785` |
| 157 | 2026-11-25 | 40d legal pages built and merged | Refined first (7 points in RELAY). `packages/protocol/src/legal.ts` (one source, en and ar, a draft for counsel); Settings › "About Lablo" (last row: info page, terms, privacy, one section to a page); onboarding's consent points at it; `/terms` and `/privacy` in apps/web; `build:tv --release` refuses the draft (legal-gate.ts; the lazy rule keeps the text out of main.js). main.js 479.6 / 500, settings.js 139.1 / 150. Unit 9287+, e2e about 3/3, web e2e legal 9/9, mutation 66/66. | PR #184 `4c1d7d2` |
| 158 | 2026-11-25 | 40e the app's own keyboard built and merged | PR #185 as `5777bde`, CI green at the 2nd push (the first run: tv-bundle's walk typed through DOM focus; the 2nd: the password step raced the OK click window). Refined first (7 points in RELAY). `Platform.ownKeyboard` (Tizen, webOS; desktop `?keyboard=own`; `?keyboard=native` for walks and the lab), `screen-keyboard.ts` plain DOM on the body, layouts QWERTY and Arabic, hand-over key to the TV's keyboard. Unit 9363, e2e `keyboard.spec.ts` 3/3, mutation 67/67; main.js 487.0/500 KB Tizen. Omar's advance answers, the Samsung results, 39s7 and 40h recorded. | 5777bde |
| 159 | 2026-11-25 | RELAY slimmed (Omar's speed-up) | RELAY.md 1.09 MB to 68 KB: each finished step is one line with its PRs, commits and a pointer; the detail and legs 0-143 of the log moved verbatim to docs/relay-archive.md (1.05 MB, `## Step <id>` headings). Checked by script: every original line is in one of the two files, and the open steps are byte-identical and in order. Docs only. | e9da642 (PR #190 as 08b3a4d) |
| 159 (cont.) | 2026-11-25 | 40g `pnpm tv` fixes (a-d) built and merged | PR #187 as `b27e3ba`, CI green at the first push. `inspectApp` (kill, debug, drop stale forwards, forward), `pnpm tv uninstall [--lab]`, the one-client hint; fake-sdb tests, 8 of 8 hand mutants killed; tv-setup.md 3.7. (e) parked on 39s7. 40f not started (the data layer has no remove-source edit yet: only the store's `deleteSource`). | b27e3ba |
| 160 | 2026-11-25 | 40f built and merged | PR #188 as `50fd1a0`. `removeSourceFromProfile` (ingest worker, with `deleteSource`; the query worker was 149.3 of 150 KB), `DataEngine.removeSource`, the row's menu, the confirm naming the favourites, "Add a source" on the TV (`source-add.ts`, `SourceDialogs.tsx`). Unit +101, `e2e/sources-manage.spec.ts` 6, 45/45 affected e2e, mutation 65/65 (4 test gaps closed). Budgets: main 489.6/500, settings.js 149.4/150, query worker 149.3/150, ingest worker 142.4/150. 40h looked at: `keepFilm()` already runs at `hidden` (player-state.ts:1466); its unit test is still to check. | 50fd1a0 |
| 161 | 2026-11-25 | 40h hidden app saves positions | `keepFilm()` already ran at `hidden` (player-state.ts); a movie's save was pinned, an episode's (with the show's key) was not: test added. Mutation (drop `keepFilm()` at `hidden`) killed by 2 tests. Unit 175/175 in the file; no code change. | bdc7794 (PR #189) |
| 162 | 2026-11-25 | 44 store documents | Docs only, `docs/store/*`: listings en/ar (name "Lablo IPTV Player"), screenshots.md, lg-submission.md, samsung-submission.md, samsung-tester-notes.md, test-server.md [needs Omar]. Accessibility paragraph in the listings is true only once step 43 ships. | e9da642 (PR #190 as 08b3a4d) |
| 162 (cont.) | 2026-11-25 | 43 accessibility | Budget lazy 200 KB (settings.js 150.6, main.js tizen 492.5/500). Three Player rows, overlay classes, tokens override; unit 9516 green, lint/typecheck green, build:tv green, new e2e/accessibility.spec.ts (en, ar) + buffering/clock/about e2e green; screenshots of live, Settings and Player with large text checked by eye: fits, no spill. Mutation not run. | f3c628d (PR #191 as 5efce39) |
| 163 | 2026-11-25 | 45 release engineering | `pnpm release:check` built (8 unit tests; tools/build 174 green, lint, typecheck). Test-TV hotspot address redacted from HANDOVER.md. Mutation not run. | `0aec6b0`, `8c7cd95` (PR #192) |
| 163 (cont.) | 2026-11-25 | 48 leftovers of 43/45 | Omar: "Proceed to what doesn't need the tv now": steps 48-52 added (no-TV work). 48: mutation 11/11 killed after a new e2e step (player shows the caption box and colour; it would have let main's caption wiring drop unseen) and a test for all four store placeholders; playerHint en/ar. Unit (player, i18n, settings, tools/build) green, e2e accessibility + player-settings green, typecheck, lint, build:tv (main.js 492.6/500). | `a496018`, `0146079` (PR #193) |
| 164 | 2026-11-25/26 | 49 held-socket probe; 50 small fixes | 49: S4's `held-socket` row on the mock's new `outage-ts` (30 s, then 30 s down), sampling AVPlay's candidate signals once a second; unit, an e2e in the Tizen lab bundle with a scripted `webapis.avplay`, mutation 33/33, lab rows 56 px. 50: (a) the auto-next race reproduced and fixed in the test helper; (b) nested refresh holds (`refresh-hold.ts`); (c) the test stream stops when playback is turned off; mutation 12/12. Media job: the lab-media pin of "10 media items" (fixed), `epg-declared-300mb` flaked twice (reruns). Session `iptv-b6` (Omar's tab) took the TV steps and relayed "Tick 39s6": ticked, attributed. | `269a0c5`, `b39a163`, `6f27abf`, `dd19cba` (PR #194) |
| 165 | 2026-11-26 | 51 keyboard polish | The field above the panel (lift of the page's root), a caret drawn in the field while our keyboard types, a long text's end in sight in the field and on the panel's line. Unit 5383, e2e keyboard en/ar/en-XA + 32 field specs, mutation 38/38, main.js 493.9/500. CI: `epg-declared-300mb` flaked once (61.7 s of 60), rerun green. | `31519e1`, `5c10f35` (PR #195) |
| 165 (cont.) | 2026-11-26 | 52 the beta kit | `docs/store/beta.md` (routes per store from LG's and Samsung's own pages, quotes checked by curl, links checked; the invitation en/ar; the feedback questions; what the beta collects with read-only SQL; Omar's checklist with step 34 first), linked from the store README. Docs only: `changes` green. Everything left is Omar's or `iptv-b6`'s (its PR #196 is open, not recorded until it says so). | `d28ee96`, `5dc344a` (PR #197) |
| 166 | 2026-11-26 | `iptv-b6`'s Samsung results recorded | Session `iptv-b6` (Omar's tab; the TV is back with Omar) sent its results, checked against main: 39s7's code and 40g(e) in PR #196 (`91ce58f`), 39s4 in PR #198 (`e48dfee`, the 4 s gap accepted by Omar); 39s7 and 39s4 ticked with the source beside them; step 21's soak cut at 2 min (still to do); step 42's update in place passed on the Samsung; S10 by hand done (no Stop/Audio keys on that remote); Omar's "3a" look checks fine on the Samsung, no "Zoma" seen. Its notes: D:/tmp/lablo-samsung/artifacts/tv-session-1126-notes.md. | docs only |
| 166 (cont.) | 2026-11-26 | 53 and 54 built and merged | 53: 90 CI media logs read first (the store 9.6–89 ms for one cold run against 60; the test runs beside 8 other media files on 4 vCPUs). Three scratch-branch CI probes (3 runners each) chose the method: a calibration on the same channels in the test's own code, paired with each run, medians of 9, a collection before each; synthetic strings drifted 2× between Node 22/Linux and Node 24/Windows. Budgets store 2.5, first 0.9, search 0.33 calibrations; 10 local runs in a row under 14 busy cores passed; the 3× seed fails all three locally and on CI. 54: the filter as a tested script, media narrowed, nightly media on main. CI 11/11 at the first run (media included, no rerun). Local fixtures regenerated (they still said "zoma"). | `42a6b02`, `b08a638`, `93b6786` (PR #199) |
| 167 | 2026-11-26 | 55 and 56 built; CI blocked | 55: Settings › "Player" ends in one "Accessibility" row (9 rows; a link row, no value, the arrows move nothing) that opens `player-access` with step 43's three rows; Back returns to the row; one state for both pages (`rowAt` by screen and index); `SETTINGS_SCREENS` gains it. Unit `apps/tv` 5086, e2e accessibility en/ar with screenshots checked by eye (`access-row-*`, `access-page-*`, `large-text-access-*`), the other Player e2e specs, hand mutants 19/19 (`artifacts/mutate55.py`); main.js 495.5/500 (+0.2), settings.js 152.3/200. 56: `pnpm tv inspect --webos <ares device> [--lab] [--port N]` (ares-inspect, `--host-port 9998`, no `--open`; waits for its line, checks the app's page, holds the tunnel); `eval`/`screen`/`marks`/`soak --webos` evaluate only in `/applications/<id>/`'s page; Samsung-only commands refuse `--webos`; `evaluateOnPort` takes options; `@webos-tools/cli` in tools/tv. Tests with a stand-in ares-inspect (child processes) and a local inspector, a root id test, mutants 19/19 (`artifacts/mutate56.py`); smoke on headless Chromium (two pages) and ares-inspect with an unknown device; tv-setup.md 3.7 item 6. PR #200 holds both. **CI:** `verify (e2e throttled)` fails (guide/movies timings, `search-throttled`'s worker out of memory at the 2 GB heap) on main's own commit too (`93b6786`, 2 runs on a scratch branch, deleted). Cause: the repo became **private** at 10:04 UTC (`gh repo view`), so CI runs on 2 vCPU / 8 GB runners (probe: `nproc` 2, 7.9 GB, Node heap 2096 MB; with a 4 GB heap the search spec only misses its 300 ms estimate by 11 ms); #199 was green at 09:21 on the public repo's runners. PR #200's run with both steps: 10/11 green (lint, unit, e2e 1/2 and 2/2, the three engines, web, media 17 min on the small runner: step 53's calibrations held), only the throttled job red (search out of memory). Merge waits for Omar (needs-you). The first nightly media run (2026-11-27 01:17 UTC) not yet due; the first UI-only PR showed media `skipping` as step 54 meant. | `7d24ffa`, `56e6da5` |
| 167 (cont.) | 2026-11-26 | 55 and 56 merged | Omar made the repo public again ("i changed it to public, get everything done"); `gh repo view` said PUBLIC. The failed throttled job reran on a public runner (westus3) and passed: PR #200 11/11, merged as `eb47dde` (merge commit, branch kept); origin/main merged into the branch. 55 and 56 ticked. The three scratch workflows (calib53, throttled control, throttled probe: no files on any branch) disabled in Actions. Local `.cache/media` regenerated (`pnpm mock:media --force`; the old files still said "Zoma"). Everything left needs Omar or a TV (needs-you list in this leg's reply). | `eb47dde` |
| 167 (cont. 2) | 2026-11-26 | Omar's "2": private repo, nightly off, step 57 | Omar asked whether the repo must stay public; the answer: no CI is pending, but private means billed minutes (the nightly media run about 17 min a night) and a throttled job that fails on 2-vCPU runners. He chose 2: private, the nightly run off, the throttled fix before the next merge. Done while the repo was still public (free CI): CI's `changes` job runs on a schedule only while the repository variable `NIGHTLY_MEDIA` is `on` (unset: off; every job skips), mock-provider.md updated, step 57 added. Omar flips the visibility. PR #201 merged as `768897f` (CI 11/11 after one rerun of a `telemetry.spec.ts` 30 s timeout). | `768897f` |
| 168 | 2026-11-27 | 57 built; CI blocked by billing | Causes found. (1) **Search's out-of-memory:** the spec's mock built its own guide for 27,000 channels: 3,387,000 programmes, about 923M characters as one string (probe on a tenth, scaled: heap peak about 1.76 GB), past V8's longest string (536,870,888), so it never reached the app even on the large runners. The spec now serves `writeBigGuide`'s file as the live run does (search reads no programmes). (2) **The poster rule:** the app arms the rest when it handles a key (`movies-state.ts:377`); the spec stamped keys with `event.timeStamp` (input arrival), so on a busy runner a queued key let the previous key's rest timer fire first. Keys are now stamped by `performance.now()` in a capturing window listener (before the app's bubble listener, `remote.ts:58`). (3) **What competed:** the trace (`retain-on-failure` = snapshots + screencast) takes a DOM snapshot around every `evaluate`, and a timed press is evaluate, key, evaluate: inside the timing on the throttled main thread. The throttled project's trace keeps actions, console and network only. Public vs private logs: everything about 2× slower on 2 vCPU (search drawn max 50 vs 100 ms, worker 30 vs 65). Local: the four throttled specs 9/9 with a 2 GB heap cap (1.3 min), tsc and eslint, key-stamp mutants 2/2 (`artifacts/mutate57.py`). The scheduled run of 2026-11-27 09:40 UTC skipped every job (NIGHTLY_MEDIA off, as meant). **Scratch round** (`scratch/throttled168`, run 46018034482: 3 fixed runs, one with the full trace, one at 8x that must fail): GitHub refused every job, "recent account payments have failed or your spending limit needs to be increased" (0 minutes used). Needs Omar: billing. | `ed8eab9` |
| 168 (cont.) | 2026-11-27 | 57 merged; repo public | Omar chose 2: the repo public again. Checked first: every string in the commits since it went private that could matter (the LG's LAN address, the certificate path, the provider's name) was already public before; then `gh repo edit --visibility public`. `NIGHTLY_MEDIA` left unset (the auto-mode classifier refused turning the nightly run on unasked: Omar's call). Scratch probe rerun on the public runners (run 46018034482, 4 vCPU): fixed 3/3 green (search estimate max 118-128 ms against 300, grid max 33-45 against 150, posters 153 ms after a key); the full-trace contrast green too but the movies full-tier median 20 ms against 12-13 (the trace's cost); at 8x everything still passed (grid max 87, search estimate max 243: the budgets keep about 2x headroom by design), so the can-fail tests are the slowed proof (green in every run; no budget value or budget code changed). Scratch branch deleted, workflow disabled. PR #202 CI green (throttled 2m05s, media 13m26s; engines and web skipped by path), merged as `2cb74f2` (merge commit, branch kept). 57 ticked. | `2cb74f2` |
| 168 (cont. 2) | 2026-11-27 | Omar's repo rule; the first LG session | Omar: the repo stays private and Claude makes it public only while its CI runs (done: private again after #202). At the LG (Omar handed it over): the old lab `com.zoma.iptv.lab` removed (his word), the store build installed (`pnpm build:tv --platform webos --target app`, `pnpm device install webos tv`), step 56's first real run: `pnpm tv inspect --webos tv` on port 9998, `screen`, `eval` and a 1-minute `soak watch` all worked, but none exits (58d). Omar asked Claude to drive: CDP keys and screenshots work on webOS 6 (`artifacts/lg-drive.ts`). Passed: onboarding typed with remote keys on the app's keyboard (English, the 123 layer, the Arabic layout; the form lifts above the keyboard), the source added with the Arabic name تجربة (mock at 192.168.1.x:8080), the live screen, Settings, the Sources row menu, Check the connection, Help, About (draft mark), Player › Accessibility and Back to its row, Larger text, the Arabic interface right to left, Arabic search. Bugs for step 58: rows overflow (Player at the normal size; Settings and search with Larger text), the backspace glyph, the Guide chip's dot, the webOS commands' exit. Audio Guidance: not offered on this TV. The TV left on in Lablo, English, Larger text off; the mock and the tunnel stopped. | - |
| 169 | 2026-11-27 | 58 code done (a-d); not ticked | **(a)** `e2e/text-fit.ts`: an in-page check for a text line (or a `.z-button`) outside its box, the app's own words cut short (provider text, `translate="no"`, may be cut), and a colour key's dot over its button's words; `text-fit.spec.ts` walks every screen (onboarding, live, header, guide, movies + details, series + show, home, search + own keyboard, every Settings page, Player + Accessibility, Sources' menu and add form, Back, the player) in en/ar at both text sizes; `text-fit-detector.spec.ts` pins the check. Fix: with Larger text a vertical list shows a quarter fewer, taller rows in the same box (`shownRows`/`shownRowSize`/`setRowScale` in packages/ui tokens, read by zones.ts and VirtualList; settings pages via `settingsWindow`, `--settings-row`); hints one line + ellipsis, two with Larger text; shorter en Player hint and Backup intro; groups line, connection lines, Home shelf titles, guide details, player buttons fit. **(b)** Shift, Delete, TV keyboard keys are SVG icons (`KEY_ICONS` in keyboard-layouts.ts); `test/keyboard-glyphs.test.ts` checks every key's characters against the fonts' cmaps. **(c)** the dot in the corner (top 4, right 6). **(d)** tv.ts ends the process (`endProcess`); `pnpm tv keys --webos` / `shot --webos` (`runOnPort`, one socket per command: two half-closed sockets crashed Node 24 at exit on Windows, 0xC0000409); `cli.test.ts` runs pnpm tv against an inspector that never answers a close. Unit: ui 316+, tv 5089, tools/tv 133; e2e text-fit 4/4, detector 2/2, keyboard 3/3. Mutation 39/40 (survivor equivalent). **Left:** LG check, CI + merge, tick. | `7dafdc0`, `d1a7466`, `a461d02`, `f6b405a`, `015c4fd` |
| 170 | 2026-11-27 | 58 checked on the LG, merged | Local gates: lint, tsc, `pnpm build:tv` (Tizen main.js 496.4/500 KB, settings.js 152.7/200), `pnpm test` 365 files / 9647 tests, 17 e2e specs 58/58 (`--workers=2`). **LG** (PC still 192.168.1.x, firmware 03.60.96): the store build installed in place, `pnpm tv inspect --webos tv` + `pnpm mock`, driven with `pnpm tv keys --webos` / `shot --webos` (every command ended by itself): Settings top and bottom, Player, Accessibility, Live TV, search with results, the keyboard's three icon keys, en and ar at both sizes; all text in its box (with Larger text Settings shows 5 rows, two long hints wrap to a second line inside), Guide dot in the corner (mirrored in Arabic). The language picker is horizontal (RIGHT/LEFT, not DOWN); `أسرع` draws its ع apart because ر never joins (shaping, not a bug); `pnpm tv eval` with quotes or parentheses fails in cmd: use `eval @file.js`. TV left in English, Larger text off; mock and tunnel ended. **PR #203** first run: the three engine jobs failed on one result each, `seed-css-no-list-row` passed (rows now fill their VirtualList slot, so 88 px without ListRow.css). Fix `c1768a1`: the gallery probe also checks each row's number sits beside the rest (ListRow.css's flex line); Chromium 53 locally with `--self-test` 32 seeds caught. Second run 11/11, merged as `832d9c4` (merge commit, branch kept). Repo public only during the two CI runs, private after each. | `c1768a1`, `832d9c4` |
| 170 (cont.) | 2026-11-27 | Omar's "1" | Omar chose step 21's LG half next (the LG stays on in Lablo for about 3 h): step 21L added under 21 (launch to the last channel, 50 zaps, the 2 h soak with stalls, all through `pnpm tv --webos`). The Samsung half and the other gates stay with Omar. | - |
| 171 | 2026-11-27/28 | 21L done (the LG); step 59 added | The LG was in standby at the leg's start (23:18; needs-you), Omar turned it on (his "1", 23:29). Store build of `832d9c4` installed in place, `pnpm tv inspect --webos tv`, the mock. **Launch** 4/4: first frame 2335/1938/2085/2342 ms from navigation start (3.0-4.0 s from the PC's command, the CLI's own ~1.1 s included; the TV's clock 358 ms behind the PC's). **Zaps** 2x50 (keys ~570 ms apart): no error, the channel shown = the one playing, picture back 1.26-3.01 s after the last key; exact heap (`Runtime.getHeapUsage` after GC) 2.08 -> 2.15 MB; `performance.memory` is a coarse 9.54 MB bucket on this Chromium. **Soak:** run 1 (`live-outages` as is) moved to `.m3u8` at the first outage (no stalls after: the known quirk); run 2 (`.m3u8` 404, local scenario) and 3a (account `ts` only, player still holding both URLs: 403) gave up 4.0-4.6 s after the stream came back (the switch to `.m3u8` fails as `network`, the backoff reopens stay on it; the page's media events) -> **step 59**; run 3 (`ts` only after a relaunch) pass for 86 of 120 min (TV standby at 01:34): 60 stalls of 24.2-24.5 s vs 25 s outages, each ended 1.0-1.2 s after the stream came back. `ares-inspect` dropped once on its own (restarted). Raw files in `artifacts/` (gitignored). Docs only: reaches main with the next code PR. | this commit |
| 172 | 2026-11-28 | 59 built and merged | (a) `RetryLadder.recovered(candidate, first)`: past the rungs the backoff reopens the URL that last showed a frame while it hasn't failed definitively (the LG sequence now plays the `.ts` 1 s after the `.m3u8`'s 404). (b) three gaps found by tests written first: the login's refresh ended `unchanged` on another account's same-bytes lists and kept the OLD login's URLs (`force` now); the query worker kept the sources' metas from its last load, so the facts and the schedule's check time stayed old after `unchanged` (`DataEngine.refresh` reloads it); the schedule re-read the facts only after a commit (`onFacts`). Scenario `live-outages-hls-404`. Gates: unit 366 files / 9,654 tests, lint, tsc, `build:tv` (Tizen main.js 496.6/500 KB, query worker 149.3/150), e2e 31 related (`--workers=2`), mutation 7/7 + 6/6. No e2e reaches the ladder's path (no TS in Playwright's Chromium). PR #204 green at the first run (11/11), merged; repo public only during the run. Omar's TV rule (autonomous, muted, no WoL at night; from leg 171's tab) is in the notes above the steps. | `03d0f83`, `398c5ad`, `437590e`, `daa8d58` (PR #204) |
| plan-2 | 2026-11-28 | Phase 2 planned (a planning session, not a leg) | Omar's session after leg 172; his decisions are in "Phase 2: Omar's decisions" above the steps. **Docs:** `docs/PLAN-2.md` (features, store facts read on official pages, order, his checklist, the store questions). **RELAY:** phases 11–19 added (steps 60–86, about 130 legs: 115–145); 39s and 40 ticked; 16, 34, 41, 46 and 47 updated; the Samsung minimum is now 2020. **Recent pace:** 5.6 legs a day over legs 145–172. The relay run is at session 172 of its 200 cap. Docs only; nothing built, deployed or migrated. | this commit |
| 173 | 2026-11-28 | 60 built and merged; 16 closed | **Refined first** (written into step 60): six tier readers (the guide's window, the duty cycle, posters, motion, telemetry, the lab) against the 2020 Samsung's `full`-tier numbers (668,536 programmes in 202.8 s inside 88 MB; 200k items in 69.7 s; keys during a refresh median 62 ms, slowest 129 ms). S0's records (`D:/tmp/lablo-samsung/artifacts/lab-logs`): **`deviceMemory` 1 on the Samsung, 2 on the LG**, so no memory signal. Found: Tizen user agents name no `Chrome/`, so a Tizen newer than `TIZEN_RELEASES` (10.0) read `low`; now an unknown year and engine give `full`. **ADR-015** (`docs/adr/`, README row, ADR-012 amended). **Code:** `deviceTier`; `TIZEN_REQUIRED_VERSION` + `checkConfigXml`; config.xml `required_version="5.5"`; comments in device.ts and posters.ts. **Docs:** samsung-submission, beta.md (en, ar: lines 12, 17, 26, 107, 130, 186), testing-without-tvs (superseded note), PLAN 22/157/340, architecture 72/606/610/1150/2709/2800/2807/2823, tv-setup 14; results.md's "Still to run" closed row by row (run / moved to 21, 41, 42, 86 / not needed) and step 16 ticked; step 41's memory-signal line answered. **Tests first:** 9 failing (device, the Tizen adapter's `info()` on the real 5.5 UA, a 10.0 set and a 2019 set, the manifest pin and refusals, `release:check`), then green. **Mutation by hand:** 6/6 killed (unknown back to `low`, the rule off, the constant at 4.0, the regex, the missing text, config.xml at 4.0).**Gates:** lint, tsc; `pnpm test` 9,660 passed, 5 heavy tests timed out at 30 s under load and passed alone (16/16); `pnpm build:tv` green, sizes unchanged: main.js Tizen 496.6/500, webOS 482.9/500 (+909.6 inlined workers); settings.js 152.7/200; workers ingest 142.4, epg 118.1, telemetry 79.3, backup 136.9, query 149.3, pair 143.2, config 139.3 (/150); app.css 117.8. No screen changed: no e2e. Secrets scan of `daa8d58..HEAD` clean; repo public for CI, PR #205 (with the phase 2 docs commits) green, merged as `b37d1d8`; repo private again. | `b37d1d8` |
| 174 | 2026-11-28 | 61a built and merged | **Refined first** (written into step 61a, from node_modules' `@babel/compat-data` 7.29.7, `core-js-compat` 3.51.0 and `caniuse-lite`): at chrome 68 Babel drops 13 syntax plugins and core-js 39 polyfills (292 → 253 by target); **the gate is ES2019, not ES2018** (68 runs both ES2019 additions, Chromium 66, and the code writes `catch {`); the CSS gate's 68 list. **Code:** `TV_TARGETS` `{ chrome: '68' }`; `GATE_ECMA_VERSION` 2019 (message names Chromium 68); css-gate drops grid, flow-root, sticky, `:focus-within`, `::placeholder`, `:any-link`, `#rgba`, space-separated colours and unprefixed `user-select`/`clip-path` (keeps `gap`, `display: contents`, logical, `inset`, `mask`/`appearance` prefixes, `env()`, `image-set`…); build-tv's log prints the gate's edition; `test/realm-support.ts` `CHROMIUM_68_MISSING(_APIS)` replaces the 53 list (BigInt, `Object.entries`, `padStart`, `trimStart`, `finally` are in 68); 8 worker-bundle tests and `tools/build` fixtures moved to 68 (polyfill checks by `result.modules`' core-js names; the "Babel can't transpile" seed is the regex `d` flag, `match-indices.ts`); CI `engines` matrix `chrome68` only (61b's first piece). **Docs:** architecture.md §4 (items 1-4, 7, the new item 8 with the table, a note on the 53 cheat sheet), tv-build.md's pipeline lines. **Tests first:** 24 gate tests failing, then green. **Mutation by hand:** 14/15 killed; the survivor (fflate's override target hard-coded to 53) is equivalent. **Gates:** lint, tsc; `pnpm test` 9,674 passed + 4 known 30 s timeouts under load (crypto-vectors, pair worker, xtream-xmltv-core) that passed alone, 12/12; `verify:engines --self-test --engine chrome68` all 45 runs as expected, 28 seeds caught. **Sizes (KB own code, before → after):** main.js Tizen 496.6 → 470.6, webOS 482.9 → 456.9 (−26.0; inlined workers 909.6 → 647.9); settings.js 152.7 → 153.4; ingest 142.4 → 101.7, epg 118.1 → 79.7, telemetry 79.3 → 44.3, backup 136.9 → 103.7, query 149.3 → 108.6, pair 143.2 → 106.9, config 139.3 → 102.1; app.css 117.8 unchanged; vectors page main 174.2 → 141.1, its workers 319.3 → 251.9. 26.0 KB freed < 30: **61d is due**. **CI minutes:** engines (chrome68) 9m19s on this run (PR #205's: 53/56/68 9-13 min each). Secrets scan of `b37d1d8..HEAD` clean; repo public for CI, PR #206 green 9/9, merged as `ed36567`; repo private again. | `879dd83`, `ed36567` (PR #206) |
| 175 | 2026-11-28 | 61b built and merged | **Refined first** (written into step 61b): the 53/56 pins are the only engine-specific data (every `major` in the walks is the user-agent check, `mustPass` or the lab's `NATIVE_SINCE`); typing by `char` events and the `Console.messageAdded` channel stay (harmless on 68); **the image stays** (Debian 9 runs 68; an apt-line change is an hour-long rebuild; comments only, and a local `docker build` reused the cached apt layer in about 1 s); the engine stays headed; the ES2018 seed goes (it passes on 68); no `?tier=low` harness run (only the browser adapter reads it; e2e runs the low tier). **Code:** `ENGINES` is `chrome68` alone (`--engine chrome53` is an unknown id; no `--engine` runs 68); `SEEDS` keeps the ES2020 seed (`ecmaVersion: 2020`); `no-polyfills` names 68's gaps; a new test: every seeded variant fails on at least one engine the harness runs; the harness comments, `package.json`, the Dockerfile's and `run-chrome.sh`'s comments. **Docs:** old-engines.md (intro, commands, engine table, image, headed, self-test table and counts), tv-build.md 11 and 75, config.md, lab.md, tv-setup.md, results.md's harness row, the comments of playwright.config.ts, two e2e specs, `test/tv-data-engine.test.ts`, `check-qr.ts`, `check-backup.ts`, crypto's `vectors.test.ts`, `hello-config.ts`; ci.yml's `engines` comments (the one-engine matrix kept). **Gates:** lint, tsc, `pnpm test` 9,678 passed (366 files, no timeouts), `build:tv` (sizes unchanged: Tizen main.js 470.6 KB, webOS 456.9), `verify:engines --self-test` with no `--engine`: all 41 runs as expected on chrome68, 28 seeded failures caught (45 with the ES2018 seed's four before). **Mutation by hand** (list first): 11/11 killed (chrome53 or chrome56 back, the ES2018 seed back, a seed's or no-polyfills' minChrome at or under 68, `mustPass` `>`, no unknown-id check). **CI minutes:** engines (chrome68) 9m19s on PR #206 → 9m20s on PR #207. Secrets scan of `ed36567..HEAD` clean; repo public for CI, PR #207 green 9/9 (media 10m40s, e2e 8-10 min), merged as `ca46296`; repo private again. | `f84b2b7`, `ca46296` (PR #207) |
| 175 (cont.) | 2026-11-28 | 61c done and merged | 61b was small, so this leg went on. **Refined first** (written into step 61c) from two probes in `artifacts/probe61c/`: `probe61c.html` on the Chromium 68 snapshot in the harness's container (`run.ts`), and each construct bundled alone at chrome 68 (`bundle-probe*.ts`, against a plain and a Preact baseline; main.js's own core-js listed by `main-polyfills.ts`). **Removed from the cheat sheet's "missing", with the probe:** `AbortController` (a function; an aborted `fetch` rejects `AbortError`), `Object.values`/`entries` (functions), `padStart`/`padEnd` (functions), `Promise.prototype.finally` (a function), `Intl.PluralRules` (`ar`: 0 zero, 1 one, 2 two, 3 few, 11 many, 100 other), `ResizeObserver` (a function; it fired, 1 entry, width 10), CSS Grid (supports, second cell at x=50), `position: sticky` (supports, computes sticky). **Kept, still missing on 68:** `fromEntries`, `flat`/`flatMap`, `globalThis`, `queueMicrotask`, `structuredClone`, `Blob.text()`/`arrayBuffer()`, `DecompressionStream`, stream async iteration, `loading=lazy`, module workers (throws), flex `gap` (layout x=10; `CSS.supports` says true), `margin-inline-start` (0), `inset` (0), `clamp`/`min`/`max` and `aspect-ratio` (unsupported); `display: contents` computes but the gate keeps refusing it (caniuse partial to 88). **Added:** `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (undefined on 68), the unstable sort and raw `JSON.stringify` (core-js fixes both). **Main-safe list** (bytes over a Preact baseline): free now `trim` +5, `.split(` +9, regex `.test` +9, `new RegExp` +14, `for…of` +28, spreads +4/+6, destructuring +36, fragments +156, `finally` +14, `.sort(` +21; still costs `JSON.stringify` +4,877, `Uint8Array` +5,228, `flat` +3,248, `fromEntries` +2,328. **Docs:** CLAUDE.md (cheat sheet, `build:tv` and `verify:engines` rows, the Done line), ADR-003 (amendment: target, gates, harness; `eslint-plugin-compat` never shipped), its README row, ADR-012's "Later cleanup", architecture.md's Linting line. **Memories:** iptv-tv-bundle-polyfills (leg 175's numbers), iptv-text-fit-check, iptv-old-engine-walk, iptv-old-engine-screen, iptv-chromium53-messageport-transfer, iptv-ci-media-ffmpeg-apt, MEMORY.md. Docs only: no code gate applies. Secrets scan of `ca46296..HEAD` clean; repo public for CI, PR #208 merged as `568f544`; repo private again. | `2d0bd65`, `568f544` (PR #208) |
| 176 | 2026-11-28 | 61d built and merged; step 61 done | **Refined first** (written into step 61d), from leg 175's 68 build: the Arabic catalog is **50.8 KB** of main.js (the `AR` object as terser writes it, UTF-8), English 34.9 KB; the pairing screen is only **10.7 KB** minified (esbuild at chrome68, everything outside `apps/tv/src/pairing/` external: its 34.9 KB of source is mostly comments), and moving it needs a façade in main plus a second loading screen on onboarding's and the live navigators. **Decided:** Arabic moves, the pairing screen stays (the next lever when main.js comes within 30 KB again; Omar can ask for it). One file per language (`ar.js`; step 84's fr/es the same way). **Code:** `apps/tv/src/i18n/index.ts`: `createLanguages`/`loadLanguage` (one load, a second caller waits for it, `en` on a failure or after `LOAD_LIMIT_MS`, a failed file asked again, a late file kept), `appI18n` gives English in the same region when a catalog isn't in (`englishTag`), `hasLanguage`; `loaded.ts` holds the registry (no `@lablo/ui` import: the root tsconfig checks test/ without JSX); packages/ui's `Catalogs.ar` optional with an English fallback per key. LiveApp, OnboardingApp (always `ar`: both titles; a failed language's title left off), BackupStartApp (always `ar`: "Welcome back"), GateApp, GalleryApp (both), GuideGalleryApp wait for their catalog behind their spinner and set `lang`/`dir` from the i18n they got. `APP_LAZY` = settings.js (settings/, legal.ts) + ar.js (i18n/ar.ts); `lazyProblems` compares files as a set and checks every lazy file (a module in main.js or another lazy file); `build-tv.ts`'s lines (and its lazy budget comment, 200 KB). `test/vitest-setup.ts` (setupFiles) registers `AR`: setup files share the test file's module instance. **Tests:** `languages.test.ts` (10), ui runtime +1, lazy-files 7, bundle.test two lazy files loaded at once (`two-files.ts`, `lazy-words.ts`), tv-bundle e2e: an Arabic TV's store build with and without `ar.js` (both platforms) and the Settings switch's `ar.js` tag. **Mutation by hand** (list written first, `mutate61d.py` + `mutate61d-e2e.py`): 22/22 killed (19 unit, 3 e2e: onboarding and live without their wait, the failed title), after two tests added (M4: a file rule matched as a prefix; M13: a late answer past the limit dropping a newer load). **Gates:** lint, typecheck, `pnpm test` 9,692 passed (no timeouts); full e2e 263 passed (11.8 min, en/ar, text-fit); `verify:engines --self-test` all 41 runs as expected on chrome68, 28 seeds caught; the `.ipk` holds ar.js. **Sizes (KB own code):** main.js Tizen 470.6 → 420.8, webOS 456.9 → 407.0; ar.js 50.9 (new, of 200); settings.js 153.4 unchanged; workers unchanged; lab main.js 416.2 / 394.5 (one IIFE, ar inlined). **Docs:** ADR-011 "Catalogs on demand", ADR-014 "Several lazy files", tv-build.md, architecture.md §4 item 9; steps 62a and 84a note what 61d did. Secrets scan of `568f544..HEAD` clean; repo public for CI, PR #209 green (engines 9m14s, e2e 9–10 min), merged as `bd462c4`; repo private again. | `56d26a8`, `bd462c4` (PR #209) |
| 177 | 2026-11-28 | 62a built and merged | **Refined first** (written into step 62a): its users (68b's reminders, 69e's prayer alerts; 72's lock is a card in the screens, not an alert); its own root before the gate's, started once it can draw; every key on a window capture listener as the gate's, BACK = the last button, a key on it = the viewer's activity; the queue (`ALERT_PRIORITY` high 2, normal 1, low 0, then age; a higher one preempts, an id queued again replaces), answers (a button's id, `timeout`, `closed`, `replaced`); the gate first (`blocked`); the screen reader by an always-present `aria-live="assertive"` region the card goes into (S11's `live-reading` on the 2020 Samsung; LG's Audio Guidance unrun, step 86); words asked in the language on screen at each paint; the gate's TV-locale wait shared (`i18n/tv-locale.ts`). **Code:** `apps/tv/src/alerts/` (`alert-host.ts`, `AlertApp.tsx`, `alerts.css`, z-index 25), `main.tsx` (the host, `blocked` by the gate's view, `alertKey` → `live.activity()` and `player.activity()`, the root), `test-hook.ts` (`alert()`, `testAlert`; `env.d.ts` and `e2e/lablo-test.d.ts`), `GateApp.tsx` on the shared hook. **Tests first:** `alert-host.test.ts` 17, `alert-view.test.ts` 4, `test-hook.test.ts` +2 (written before the module existed); e2e `alerts.spec.ts` 5 (over live, the guide and the player in en and ar; the queue and `until`; the gate's notice first; a key on an alert restarts "Still watching?"'s count) and the card in `text-fit.spec.ts` (en/ar, both sizes: three buttons and a two-line message fit). **Mutation by hand** (list written first, `mutate62a.py`): 39/39 killed (34 unit, 5 e2e); one first-run survivor was equivalent (a line swallowing keys the navigator already ignores): the line went. **Gates:** lint, typecheck; `pnpm test` 9,715 passed (369 files, no timeouts); full e2e 259 passed (10.6 min); `build:tv`: main.js Tizen 420.8 → 425.6 KB, webOS 407.0 → 411.9; settings.js 153.4, ar.js 50.9, workers unchanged; app.css 117.8 → 118.1. No row or list CSS changed: no `verify:engines` locally (CI's engines job green, 9m27s). **Press these keys** (`pnpm dev`, live screen, the browser console): `__LABLO_TEST__.alert({id:'a', title:{en:'Starting in 1 minute', ar:'يبدأ بعد دقيقة'}, message:{en:'The news starts soon.', ar:'تبدأ الأخبار قريبًا.'}, actions:[{id:'watch',label:{en:'Watch',ar:'شاهد'}},{id:'dismiss',label:{en:'Dismiss',ar:'تجاهل'}}]}).then(console.log)`: Up/Down do nothing, Right → Dismiss, OK logs `dismiss`; with `?locale=ar-SA` Left moves; over the guide (G) Back logs `dismiss` and the guide stays; over a playing channel CH+ doesn't zap. Secrets scan of `bd462c4..HEAD` clean; repo public for CI, PR #210 green (engines 9m27s, e2e 9–11 min, unit 3m), merged as `210c43d`; repo private again. | `2f8c844`, `210c43d` (PR #210) |
| 178 | 2026-11-28 | 62b built and merged; step 62 done | **Refined first** (written into step 62b): its users (68c's scan and cache, 68e's "Remind me of all", 69's maths); persistent like the query worker, the database opened at its first call; **the walk** (`guide-scan.ts`, `walkGuides`): each guide's current generation from `epg_meta` in rank order, `SCAN_CHUNK` 100 buckets a readonly transaction by `getAllKeys` + `getAll` from the last key, **each chunk's transaction reads the guide's meta first** (a refresh commits before it deletes, so a chunk that still sees its generation is whole; another restarts that guide's pass, at most `MAX_PASSES` 3 then `GuideScanError` `swapped`; a guide gone is dropped; a pass answers only once whole), the ingest's `Throttle` between chunks (busy pause, a task every 50 ms); **no news of refreshes needed** (the query worker's 7 `reload` call sites; the extras worker reads `epg_meta` at each scan and chunk, so no message can be missed); the stand-in `scan({ query })` (every title through `normalizeName`, AND words by `searchTerms`, counts per guide) until 68c; the bench as a calibrated media test, not a `tools/bench` case (no IndexedDB there, and `pnpm bench` runs in no CI job). **Code:** `packages/data/src/extras.worker.ts`, `extras-service.ts`, `guide-scan.ts`; `client.ts` `createExtrasClient`/`ExtrasClient`; `package.json` export `./extras.worker`; index exports; `eslint.config.js` entry point; `apps/tv/src/data/engine.ts` (`startExtrasWorker`, `startExtras`, `scanGuides`, busy forwarded and sent at start, a dead worker reported as `extras`, ended and replaced at the next call, `dispose`), `workers.ts`, `after-paint.ts` (moved out of `config-schedule.ts`, shared), `main.tsx` (`afterPaint(() => dataEngine().startExtras())` after `config.start()`), `test-hook.ts` (`scanGuides(query)`: counts only; `env.d.ts`, `e2e/lablo-test.d.ts`). **Tests first** (10 files failing before the modules existed): `guide-scan.test.ts` 17, `extras-service.test.ts` 9, `test/tv-data-engine-extras.test.ts` 9, `engine-worker-error.test.ts` +1 case, `after-paint.test.ts` 1, `test-hook.test.ts` +2, `test/extras-worker-bundle.test.ts` (the bundled worker in a Chromium 68 realm: budget, scan, Arabic, busy, a refresh between scans); e2e `extras.spec.ts` (started by itself after the first paint: `page.workers()`; a scan of the mock's guide equal to the page's own count of the store; AND words) and `tv-bundle.spec.ts` (the store build's inlined worker answers from `file://`, both platforms). **The bench** (`test/guide-scan-150mb.media.test.ts`): the 150 MB fixture, full tier, every live channel of the 200k playlist: **668,536 programmes in 34,748 buckets** stored in fake IndexedDB (the load 5.1 s); **one full scan, desktop idle: 1,204 ms median (1,119–1,334; about 555,000 programmes/s), 18.2–21.2 calibrations**; 14 of 16 cores busy: 1,738 ms, 16.0 calibrations; **`LABLO_SLOWDOWN=3`: 54.1–57.7 calibrations, over the budget: fails as meant**. **CI's media job:** 12.5 calibrations (9.2–15.8), a scan 2,552 ms (262,000 programmes/s), the load 16.1 s; at 3× that is about 37.5, too near the first budget of 36, so **the budget went to 30** (a second commit; between the desktop at speed, 24 at most, and CI at 3×); the rerun: 8.9 calibrations, a scan 1,609 ms. Locally at 30: 18.1 passes, 3× 54.9 fails. A first calibration (an eighth of the buckets in one transaction, a character loop) swung 19–47; the kept one reads a quarter 100 at a time and folds by NFKD (spread 14–24). **Mutation by hand** (list written first, `mutants.py` in the leg's tmp): 39/39 killed (38 unit, 1 e2e: main.tsx without the start), after two cancel tests were added and a redundant cancel check went. **Gates:** lint, typecheck; `pnpm test` 9,754 passed (374 files, no timeouts); full e2e 269 passed (12.2 min); `build:tv`: **extras.worker 32.7 KB of 150**; main.js Tizen 425.6 → 427.2 KB, webOS 411.9 → 413.5; settings.js 153.4, ar.js 50.9, app.css 118.1, the other workers unchanged. No row or list CSS changed: no `verify:engines` locally (CI's engines job green: 11m21s, then 9m47s). Secrets scan of `210c43d..HEAD` clean; repo public for CI, PR #211 green twice (9/9 each: engines, media 12m15s and 10m56s, e2e shards 8–12 min, throttled, unit, lint, web), merged as `d3ec6f0` (the first merge call got a GitHub 500 and didn't merge; the REST merge did); repo private again. **Press these keys:** none (no screen); in `pnpm dev` after onboarding with a guide, the console: `__LABLO_TEST__.scanGuides('news').then(console.log)` gives the guides, buckets, programmes and matches. | `d3ec6f0` |
| 179 | 2026-11-29 | 63a built and merged | **Refined first** (written into step 63a): `{kind: 'funnel', at, step}`, `FUNNEL_STEPS` schema-free in `telemetry-buckets.ts`; main reports `install` (each start), `first_source` (a catalog refresh with items, a 304's too) and `first_play` (a first frame; the test stream out), once a session each (`createFunnel`, `recordPlayer`); the telemetry worker keeps each step once per install ID in `kv` `telemetry.funnel` (the queue's transaction; deleted with the ID when reports go off) and adds `return_d7` itself at a send 7 days or more after the recorded install (the TV's clock); sampling per install as every kind; a restore keeps `kv`, a wiped webOS starts again, a beta updating to 1.1 reports `install` at its first 1.1 start. **No migration:** a funnel row is `kind 'funnel'`, `data {step}`; `prisma migrate diff` against the dev database is empty (schema.prisma's comment only). **Tests first** (seen failing): `protocol.test.ts` +1 and samples `telemetry.funnel`, `-step-unknown`, `-fields-dropped` (also run by the vectors page and the old engines); `telemetry-service.test.ts` +5; `usage-events.test.ts` +3; `telemetry.web.test.ts` +1 and a funnel event in the no-address test; e2e `telemetry.spec.ts` (onboarding's batch holds `install` and `first_source`; a restart sends neither; a record set 8 days back gives `return_d7` once, 6 days 23 h nothing; off deletes the record; every count +2) and `player-media.spec.ts` (`first_play` once, a zap none, the test stream none). **Mutation by hand** (`artifacts/mutate63a.py`, list written first): 36/36 killed (32 unit, 2 e2e, 2 media; the e2e kills checked against passing controls); two would-be equivalents taken out before the run (a null check `for…in` makes redundant; an install guard, now `now - (install ?? now)`). **Gates:** lint, typecheck; `pnpm test` 9,763 passed (374 files); `test:web` telemetry 11/11; full e2e 260/261 chromium (crypto-vectors on leg 178's `dist`: passed after `build:tv`, with tv-bundle 13/13; the throttled 9 wait on the chromium project: CI ran them); `build:tv`: main.js Tizen 427.2 → 427.5 KB, webOS 413.5 → 413.7; telemetry worker 44.3 → 44.8; pair 107.0, config 102.2 (+0.1, the schema); settings.js 153.4, ar.js 50.9, app.css 118.1 unchanged. Secrets scan of `d3ec6f0..HEAD` clean; repo public for CI, PR #212 green 9/9 (engines 9m23s, media 12m15s, e2e shards 9m28s/8m44s, throttled, unit, lint, web), merged as `ca72cfe`; repo private again (the first fetch after it got a 403 "repository is disabled": transient, the retry 20 s later worked). **Press these keys:** none (no screen); in `pnpm dev` after onboarding: `await __LABLO_TEST__.sendTelemetry()` posts `funnel` `install` and `first_source` once; play a channel to its picture and send again: `first_play` once. | `ca72cfe` (PR #212) |
| 179 | 2026-11-29 | 63b built and merged; step 63 done | Built uncommitted while #212's CI ran, then committed on its merge. **Refined first** (written into step 63b): the note sits under the consent screen's buttons; `createOnboarding`'s `noted` is told at each push of that screen and starts the sends; a start whose profile holds a consent answer (`consentOf`) starts them at once; during onboarding `gated` is `onboardingSends` (`disable-app` stops them, its lift starts them once noted, a note under the gate starts nothing); reports off: nothing recorded, a send answers `off`. **The query:** `apps/web/sql/funnel.sql`, the installs received in the last 30 days (server clock) and how many reached each step (distinct install IDs, the funnel's order, an unnamed step last), quoted word for word in web.md's "The setup funnel's query". **Tests first** (seen failing): `onboarding-state.test.ts` +2, `onboarding-sends.test.ts` 3 (the module came out of main.tsx so the gate's check could be tested), `funnel.web.test.ts` 3 against Postgres, e2e `telemetry.spec.ts` +5 (the dropout on the consent screen, hidden, one post with `app_start`, `capability`, `install`, then the source's `ingest_done` and `first_source`, nothing of the source, en and ar; the relaunch with a consent answer sending from the first screen; the gate's `disable-app` holding them; reports off sending nothing). **Mutation by hand** (`artifacts/mutate63b.py`, list written first): 11/11 killed (7 unit, 4 e2e). **Gates:** lint, typecheck; `pnpm test` 9,768 passed (375 files); full e2e 275 passed (12.3 min, throttled included); `build:tv`: main.js Tizen 427.5 → 427.7 KB, webOS 413.7 → 414.0; workers, settings.js, ar.js, app.css unchanged. Secrets scan of `ca72cfe..HEAD` clean; repo public for CI, PR #213: 8 green, media skipped (no player or data change), the throttled job red once (`search-throttled`: one change's worker part 113 ms against 16-19 ms for the other 39, so the estimate read 460 ms of 300; the test ran 12 s, before any telemetry send could fall; the 63b diff touches neither search nor the query worker), green on `rerun --failed` (max estimate 167 ms); merged as `aa5dae6`; repo private again. **Press these keys** (`pnpm dev`, a fresh profile, the console): on the language screen `await __LABLO_TEST__.sendTelemetry()` answers `null`; on the consent screen it answers a send (`failed` without the dev API running, the events kept), no longer `null`. | `aa5dae6` (PR #213) |
| 180 | 2026-11-29 | 64a built and merged | **Refined first** (written into step 64a): the config field `speedTest {url, bytes}` beside `testStream` (optional; `sign` takes only https; `bytes` 1,000,000 to 50,000,000, the file's size and the most a TV downloads; the policy gives `speedTest: {url, bytes} | null`); the measurement `apps/tv/src/settings/speed-test.ts` (one XHR GET as a blob with `t=` the time; it ends at the load, at `bytes`, at 8 s with `abort()`, or on `cancel()`; the speed from the first progress sample to the last, the whole time from the send under a 500 ms window; failures `status`, `network`, `no-data`; no progress callback; nothing sent); **the verdict** 4K from 25 Mbit/s, HD from 10, SD from 3 (sources read 2026-11-29: Netflix help node 306, 720p "3 Mbps or higher", 1080p "5 Mbps or higher", 4K "15 Mbps or higher"; YouTube help 78358, "HD 1080p | 5 Mbps", "4K UHD | 20 Mbps"; Lablo asks more: one fixed bitrate, live, one connection to Lablo's storage); the mock's `/speedtest/<bytes>[?kbps=N]` (random bytes, paced at N kbit/s at most). **Tests first** (seen failing): `speed-test.test.ts` 15 (a fake XHR firing Chromium's events, abort's too, on a fake clock), protocol samples +7, `config-policy.test.ts` +1, sign-config +1 and its good doc, the config worker's bundle test, the mock's `speed-file.test.ts` 4 and `speed-body.test.ts` 2 (a server's keep-alive timer counted in the first file: the body's tests moved to their own), the endpoint table. **Mutation by hand** (`artifacts/mutate64a.py`, list written first, leg 179's runner): 52/52 killed; the first run's one survivor (the 8 s limit cut to 7 s) passed because the test read the constant: the limits are now pinned as numbers. **Gates:** lint, typecheck; `pnpm test` 9,792 passed (378 files); `build:tv`, then e2e crypto-vectors, tv-bundle, connection-check, config-gate, config-modes 27 passed; config worker 102.2 → 102.3 KB; main.js 427.7 (Tizen) and 414.0 (webOS), settings.js 153.4, ar.js 50.9, app.css 118.1 unchanged. Docs: config runbook (the field; the file's hosting: random bytes, CORS, the CDN's cache key ignoring the query), mock runbook, architecture.md "Built in step 64a". Secrets scan of `aa5dae6..HEAD` clean; repo public for CI, PR #214 green 9/9 on the first run (engines 9m28s, media 12m22s, unit 3m12s, lint, web, e2e shards, throttled), merged as `bec6534`; repo private again. **Press these keys:** none (no screen until 64b). | `bec6534` (PR #214) |
| 180 | 2026-11-29 | 64b built and merged; step 64 done | Built uncommitted while #214's CI ran, then committed after its tick. **Refined first** (written into step 64b): main gives `speed: { file: () => config.policy.value.speedTest }`, read at each check, not tied to playback; the page's own signal `speed` (`ConnectionState` unchanged): `null` without a file, `waiting` until the servers' answers are in, `measuring`, the result, `none` offline; the line takes a source's place (five, or four with the test stream's); stops: "Check again", the page leaving the stack (a navigator watch while it measures), the test stream (`none`; a finished result stays), dispose; not in `pending`; the line after the internet's: "Measuring…" with a 4 px `scaleX` bar over 8 s, then "42 Mbit/s" (whole from 10, a tenth below) and 4K/HD (`ok`) or SD/too slow (`warn`), or why it couldn't be measured; the Arabic words without Latin letters (الدقة الفائقة, العالية, العادية: the catalog rule refused "HD"/"4K"); the page's verdict unchanged. **Tests:** `connection-check.test.ts` +17, written before the code but first run once it existed (that run found two test bugs: an overlap test resolving a check the stale run never made, and a verdict test's fake page without `speed`); e2e `connection-check.spec.ts` +3 (en, ar, en-XA: 4K on 127.0.0.1, safe area, `misfits` empty; en and ar: paced at 1,000 kbit/s, "Measuring…" with its bar, then too slow; en: a 400 and a config without the file; one ordering race in the new test, the line order read before the source's line came, fixed by reading it after the measurement, then twice green under load); `text-fit.spec.ts` opens the page with a config naming both files (both sizes, both languages; the screenshot shows the measured line at Larger text in Arabic). **Mutation by hand** (`artifacts/mutate64b.py`, list written first): 27/27 killed (25 unit, 2 e2e against a passing control); the first run's survivor (the identity check on a result) needed a measurement still answering after its cancel: that test was added. **Gates:** lint, typecheck; `pnpm test` 9,844 passed (378 files); `build:tv`: main.js 427.7 → 428.1 KB (Tizen), 414.0 → 414.4 (webOS), settings.js 153.4 → 156.0, ar.js 50.9 → 51.5, app.css 118.1 → 118.8, workers unchanged; e2e connection-check, text-fit, tv-bundle, crypto-vectors, settings: 25 of 26 passed, the new Arabic speed test failing once under load (the ordering race above), then connection-check and text-fit 13/13 twice. No `verify:engines` locally: the harness doesn't open this page (no row or list height changed). Secrets scan of `bec6534..HEAD` clean; repo public for CI, PR #215 green on the first run (8 checks; media skipped: no player or data change; engines 9m56s, unit 3m11s, lint, web, e2e shards, throttled), merged as `e793b0b`; repo private again. **Press these keys** (`pnpm dev` with `pnpm mock`, and the config stand-in of runbook config.md naming `speedTest: {url: "http://127.0.0.1:<mock port>/speedtest/25000000", bytes: 25000000}`; `?api=<its origin>`): Settings › Check the connection: "Connection speed" under Internet says "Checking…", then "Measuring…" with a bar, then a speed and "Fast enough for 4K"; add `?kbps=1000` to the file's link and press "Check again": about 8 s of bar, then "Too slow for smooth video"; Back during the bar stops the download. | `e793b0b` (PR #215) |
| 181 | 2026-11-29 | 65a built and merged | **Refined first** (written into step 65a): no SDK (both vendors' clients make requests the lint can't see): SigV4 by hand on `node:crypto` (`sigv4.ts`, pure), checked against botocore 1.43.85's vectors (`apps/web/test/sigv4-vectors.py`, made-up credentials); `R2BlobStore` (path-style to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<R2_BUCKET>/<key>`, region `auto`; header-signed put/get/delete over the body's SHA-256; a presigned PUT signs `content-length`, so another size gets 403; `X-Amz-Expires` the ttl's whole seconds, `expiresAt` from the signing second; 10 s); `UpstashRateLimiter` (one `POST <origin>/` `EVAL` per decision; a Lua sliding-window log in a sorted set that decides exactly as the memory limiter; the caller's clock; 2 s; failures give 503, fail closed; a key with two rules keeps only the current window, and every scope has one rule); `service-request.ts` (the origin checked before `fetch`, `redirect: 'error'`, `cache: 'no-store'`, a timeout; `ServiceError` codes only in logs); `createServices` (each real adapter when all its names are set, the fake when none, an error naming the missing ones; on Vercel all of them and `LABLO_RATE_SECRET`, since a per-process secret splits a shared limiter's keys); the lint allows `fetch` in exactly the two adapter files (`FETCH_ALLOWED_RULES`, the old `PHONE_API_RULES`); the env parsers pin the hosts. **Built in, beyond the plan:** stand-ins in apps/web/docker-compose.yml's `stand-ins` profile (`pnpm web:stand-ins`: versitygw, an S3 server that checks SigV4, since MinIO's images left Docker Hub and quay in 2025; Redis behind serverless-redis-http, Upstash's REST API), and CI's web job starts them (`LABLO_STAND_INS=1`), so the signer and the Lua script meet real servers on every web change. **Tests first** (run failing before the code: 7 files, the modules missing, the lint's two allow cases, the old refusal message): `sigv4.test.ts`, `r2-blob-store.test.ts`, `upstash-rate-limiter.test.ts`, `service-request.test.ts`, `services.test.ts` (fake `fetch`); the contract (`apps/web/test/contract/`: 7 blob cases, 5 limiter cases) in `contract.test.ts` (the fakes; R2 and Upstash when their env is set, skipped otherwise with the reason in the name) and `contract.web.test.ts` (the stand-ins, 12/12); `test/lint-web-outbound.test.ts` +22. The stand-in run found two things the fakes couldn't: CreateBucket outside us-east-1 needs a `LocationConstraint` body, and serverless-redis-http wants `content-type: application/json` (the adapter sends it; the readiness ping didn't). **Mutation by hand** (`artifacts/mutate65a.py`, 90 written first; writing them found six test gaps, added before the run): 90/90 killed (81 unit, 9 against the stand-ins, each beside a passing control); the run's one survivor, the origin's login check, needed `https://host@host` (it starts with its own origin): added, killed. **Checks:** lint, typecheck; `pnpm test` 9,922 passed with 1 failure, `test/tv-data-engine-extras.test.ts` "tells a started extras worker of each busy change", which passed 3/3 alone (a load flake, untouched code); `build:web`; `LABLO_STAND_INS=1 pnpm test:web` 112/112. CI on PR #216: 9/9 green after one rerun of `media` (`epg-declared-300mb`'s timing budget, 1.198 of 0.9 calibrations: a known flake); `web` started the stand-ins in about 6 s and ran the contract 12/12. **Not verified:** the adapters inside Next's patched `fetch` on Vercel, and R2's and Upstash's own answers (step 34's first deploy, or a contract run with the real env); whether R2 enforces a signed `content-length` as versitygw does. Sizes: no TV bundle changed. | `3067907`, PR #216 merged as `75ab8b6` |
| 182 | 2026-11-29 | 65b built and merged; step 65 done | **Refined first** (written into step 65b): the phone page's policy at build time (`phoneCsp(r2)`, `buildR2Origin(env)`: the build's `R2_ACCOUNT_ID` puts `https://<id>.r2.cloudflarestorage.com` beside `'self'` in `connect-src`, with services.ts's own check, shared from `src/server/r2-origin.ts`; `'self'` alone without it; a malformed one, or a Vercel build without it, fails the build); CI builds with every production name set to made-up values, and the phone and legal specs expect R2's origin (`LABLO_E2E_R2_ACCOUNT_ID`); `ping()` on `BlobStore` and `RateLimiter` (R2 a signed GET of `health/ping`: 200 or a 404 for the object is up, `NoSuchBucket` is `R2_NO_BUCKET`, 403 a refused key; Upstash `PING` → `PONG`), and `get`/`delete` fail on `NoSuchBucket` too (a misnamed bucket looked like "no backup"); `/v1/health` `{ok, db, blobs, limiter}`, each check 2 s at once, 200 only when all are up, the services' answer reused 10 s per instance (`servicesCheck`: the route is public, each check a paid call); the buckets' settings as code (`apps/web/deploy/r2-bucket.ts`, `pnpm web:r2-config --origin … --out …`): wrangler's lifecycle file (`pair/` and `contract/` after 86,400 s) and CORS files (pairing bucket: PUT from the page's origin, GET from any with `content-length` exposed; public bucket: GET and HEAD from any), formats from Cloudflare's docs (a docs agent, quotes in the runbook: the lifecycle file is the lifecycle API's body, the CORS file the CORS API's `rules`; deletion "typically … within 24 hours"); two buckets (the pairing one private: presigned URLs "cannot be used with custom domains"; the speed file and the test stream on a public one behind a custom domain, for the cache); no test-only seam for the stand-ins. **Docs:** runbook web.md "Deploying" (what Omar makes, Vercel's env table, the order, the checks after deploy, the ffmpeg test-stream recipe checked here), `GET /v1/health` rewritten, architecture.md "Built in step 65b", RELAY step 34's exact list. **Tests first** (run failing before the code: the missing functions and modules): `health.test.ts` rewritten (check, health, servicesCheck: reuse from the answer's time, shared in-flight check), `r2-blob-store.test.ts` +6, `upstash-rate-limiter.test.ts` +3, `phone-catalog.test.ts` (the policy from the env, the Vercel refusal), `r2-bucket.test.ts` (new), `services.test.ts` (`r2Origin`), the contracts +1 each (the ping), `contract.web.test.ts` +3 (versitygw's `NoSuchBucket` for ping/get/delete, 403 for a wrong secret; serverless-redis-http 401 for a wrong token), `database.web.test.ts` (the route's services down when they refuse; a fresh route module through `vi.resetModules`). **Mutation by hand** (`artifacts/mutate65b.py`, list written first; writing it found the route's wiring untested, test added before the run): 73/73 killed (68 unit, 2 route, 3 against the stand-ins); the first run's survivor, `pairCors` called directly with a bad origin, got a test; three bad patterns of mine fixed. **Checks:** lint, typecheck; `pnpm test` 9,982 passed (385 files, none failed); `LABLO_STAND_INS=1 pnpm test:web` 118/118; `VERCEL=1 next build` without the ID fails with the message (the config's import of `r2-origin.ts` compiles); `next build` with all production names passes and `routes-manifest.json` carries R2's origin on `/p`, `/terms`, `/privacy`; `e2e:web --project=phone` 24/24 on that build, and a control run without `LABLO_E2E_R2_ACCOUNT_ID` fails the header check; `next start`: `/v1/health` 200 with all four up, `/p`'s policy names R2's origin. No TV bundle changed. Secrets scan of `75ab8b6..HEAD` clean; repo public for CI, PR #217 green on the first run (9 checks: web 3m12s with the production-named build, media 12m15s, engines 9m29s), merged as `702c924`; repo private again. Nothing deployed, no account, no migration. | `702c924` |
| 183 | 2026-11-29 | 66a built and merged (step 66 refined first) | **Refined first** (written into step 66): the lines still point right (seeking is `seekBy`/`applySeek` at :1019-1079, the mock's archive `sendArchive` at `streams.ts:102-131`, the guide's OK `onSelect` at `guide-state.ts:529-553`); the mock served any start before now and a TS window into the future whole; the lag is a **fault type** (`catchup-lag`, `lag_s`, positional), read by the handler like `timezone`, not a scenario key; an archive never serves past now − lag (TS cut, HLS listed to there and ended: a snapshot); a start in the lag answers 404 `Not in the archive yet`; `X-Mock-Archive-Duration` stays the asked length, the new `X-Mock-Archive-End` (CORS-exposed) where the served part ends; live HLS never lags; scenario `catchup-lag` 120 s (its 404 window covers "now minus a 60 s step"); what 66b–66f need (66c's e2e spec and the guide menu's text-fit look, 66d/66e's pause flow in `player-media.spec.ts` and a `player-behind` look, 66f's lag per source). **66a built:** `faults.ts` (`catchup-lag`), `state.ts` (`requestCatchupLag`), `streams.ts` (`sendArchive`'s clip and refusal), `server.ts` (the exposed header), scenario `catchup-lag.yaml`; runbook mock-provider.md (the archive of a programme on air, the fault's row, the scenario's row); architecture.md "Built in step 66a". **Tests first** (run failing before the code: 6 failures): `faults.test.ts` (the fault's case: TS, HLS with the edge segment kept, the 404s, live untouched; parsing and three refusals; the shipped list; the scenario against the server; `available` 12), `streams.test.ts` (the clip at now in every archive form, and a gone-by programme whole), `test/core-mock.test.ts` (core's URLs for a programme on air in every M3U mode and Xtream's on a Kathmandu panel, against a mock 10 minutes into the slot: to now, to now − 120 with the fault, the newest minute refused). **Mutation by hand** (`artifacts/mutate66a.py`, list written first): 21/21 killed. **Checks:** lint, typecheck; `pnpm test` 9,989 passed (385 files, none failed). No TV bundle changed. Secrets scan of `702c924..HEAD` clean; repo public for CI, PR #218 green on the first run (9 checks: e2e 10m28s and 9m56s, media 11m51s, engines skipped), merged as `729848c`; repo private again. Nothing deployed, no migration. | `729848c` |
| 183 | 2026-11-29 | 66b built and merged | **Refined first** (written into step 66b): `inArchive` holds a programme that has started (gone by or on air), safe because the guide's marks are `GuideGrid`'s own `ends <= now` check and the guide's OK plays the cell on air live first; the request already runs to the programme's end (25d's `windowOf`); the archive's end decided by `askedOnAir` (the programme was on air when the play was asked for) and how short it stopped; no UI entry until 66c, so no e2e or text-fit here. **Built:** `catchup.ts` (`inArchive`: `start * MINUTE_MS < nowMs && start >= from`), `player-state.ts` (`LIVE_EDGE_MS` 120 s; `askedOnAir` per play; on `ended` more than a minute short of the programme's end, no card and a timer runs `onward`: live within the edge or after a play of under a minute, else on from the minute it stopped; the timer dropped in `cancelSeek`); architecture.md "Built in step 66b". **Tests first** (run failing before the code: 5 failures): `catchup.test.ts` (on air in, to come and this very minute out; the request to the programme's end for Xtream and an M3U `default` source), `player-state.test.ts` +5 (live near the edge and exactly on it, a second `ended` going live once; on from the minute further behind, exactly a minute played on again, under a minute live; the end card at the last minute and a second short of it playing on; a gone-by programme cut short keeps the card; a zap or a close drops the waiting step). **Mutation by hand** (`artifacts/mutate66b.py`, list written first): 17/17 killed (first run 16/17: a second `ended` scheduling a second step survived; a double `ended` then close now checks no step is left). **Checks:** lint, typecheck; `pnpm test` 9,995 passed (385 files, none failed); `build:tv`: main.js Tizen 428.5 KB (+0.4), webOS 414.7, settings.js 156.0, ar.js 51.5, workers unchanged. Secrets scan of `729848c..HEAD` clean; repo public for CI, PR #219 green on the first run (9 checks: engines chrome68 10m53s, media 12m11s, e2e 9m9s and 9m33s), merged as `79ec15a`; repo private again. Nothing deployed, no migration. | `79ec15a` |
| 184 | 2026-11-29 | 66c built and merged | **Refined first** (written into step 66c): measured the info bar in the app (a temporary spec, not committed): the six buttons leave 80 px in English and 70 px with Larger text, "Start over" needs 234 and 225, icon-only doesn't fit either, and "Picture: Stretch" already runs about 11 px into the bar's end padding in English with Larger text (older than 66c, left to 66e); so "Start over" is the seventh action, last (`START_OVER_ACTION` 6, the others keep their indices), drawn at the end of the programme's line; it shows while live on a channel whose programme on air can start over, follows the bar's row and the list (`listed`); the guide's cell on air gets a small menu ("Watch live" focused, "Start over"); `player.startOver` en "Start over", ar "ابدأ من البداية". **Built:** `catchup.ts` (`startOverProgramme`: on air at now and `canWatchFromStart`), `player-state.ts` (`START_OVER_ACTION`, `'startOver'`, options `startOver` and `listed`, an `effect` keeping the actions and the zone count in step, OK → `go(target, programme)`), `PlayerScreen.tsx` and `player.css` (the slot on the now line, the line 72 px tall with it), `guide/now-menu.ts` and `NowMenu.tsx` (screen `guide-now`), `guide-state.ts` (the menu on the cell on air when the archive holds it; `rowOf`, `playOn`, `fromArchive` shared with the details), `GuideScreen.tsx`, `LiveApp.tsx` (the guide drawn under the menu), `main.tsx` (`startOver` over `live.list.guide`, `listed` over the list's version and clock), en/ar; architecture.md "Built in step 66c". **Tests first** (run failing before the code: 7 failures and guide-state.test.ts not loading): `catchup.test.ts` +2, `player-state.test.ts` +7 (the seventh button and its zone, RIGHT past the pencil, a zap's row, none without the option, OK from the archive and back live, a waiting zap's channel, late now/next and the fallback to the pencil, never in a movie, closed and disposed; the list let go after dispose), `guide-state.test.ts` +6 (the menu, Watch live, Start over, Back, at once on 2, 9, an archive of 0 days and a guide without catch-up, a catalog swap). **e2e** `live-start-over.spec.ts` en and ar (the slot at the line's end, `player/actions/6`, OK asks the mock for the programme's start, none in the catch-up and on 110; the guide's menu, Back, Start over, Watch live, 110 at once); `guide.spec.ts` and `clock-guide-key.spec.ts` go through the menu on 101 (clock-guide-key now waits for the guide's programmes: before them the cell is a placeholder and plays at once); text-fit: `look('guide-now-menu')` and the slot expected before `look('player')`, 4/4 walks clean. **Mutation by hand** (`artifacts/mutate66c.py`, list written first): 21/21 killed (first run 21/23: the bare-guide test pressed OK before the programmes were read, now fixed; the menu's `catchup` check was redundant with `daysOf` and an `open` guard unreachable: both removed with their mutants; the effect's same-buttons guard dropped as equivalent: an unchanged signal or zone tells no one). **Checks:** lint, typecheck; `pnpm test` 10,014 passed (385 files, none failed); local e2e chromium 270/273, then the 3 clock-guide-key runs passed after the wait fix; `build:tv`: main.js Tizen 430.8 KB (+2.3), webOS 417.0, settings.js 156.0, ar.js 51.5, workers unchanged. Secrets scan of `79ec15a..HEAD` clean; repo public for CI, PR #220 green on the first run (9 checks: engines chrome68 9m22s, media 13m50s, e2e 10m10s and 9m26s), merged as `672c9aa`; repo private again. Nothing deployed, no migration. | `672c9aa` |
| 185 | 2026-11-29 | 66d built and merged | **Refined first** (written into step 66d): **the screensaver comes while paused**, against PLAN-2 §6.5's "stays away while paused": Samsung's "Setting Screensaver" guide says "To be published on Samsung Apps TV, your application must enable and disable the screensaver appropriately" ("enable the screensaver when media playback is paused or stopped"), and its video checklist's VI-GP-08 pauses a video and waits for the screensaver (both read on developer.samsung.com 2026-11-29); the controller's `KEEPS_SCREENSAVER_AWAY` already had no `paused`, so nothing changed there (reversible: one line); PLAY_PAUSE on live **holds** the channel (the engine paused on its picture; OK keeps its meaning on live; no picture or a waiting zap: nothing); with catch-up (`heldProgramme`: the list's now/next on air at the pause, the channel's URL able to carry catch-up) the bar shows that programme as a paused catch-up at the pause time with no new stream, and resume (PLAY_PAUSE, or OK on the seek bar) plays it from the archive from the pause minute (66b's `askedOnAir`/`onward` at the archive's end); the seek keys while held are the catch-up's, by URL (66e's rewind from a pause for free); without catch-up a plain pause ("Paused" in the bar's head) and resume plays live with the hint `player.liveAgain`; any play, or the controller leaving `paused` by itself (the app's return, a failure), ends the hold; `behind` (whole minutes, at least 1) replaces "Aired at" for a hold, a start over and a resume; "Go live" stays 66e's. **Built:** `catchup.ts` (`heldProgramme`), `player-state.ts` (`pauseLive`, `resumeHeld`, `release`, `dropHint`, the `heldProgramme` option, the `behind` and `liveAgain` signals; `streamAt` and `applySeek` skip a held stream), `PlayerScreen.tsx` (the behind text, `data-behind`, the head's "Paused", the hint), `player.css` (`.player__hint`), `main.tsx` (`heldProgramme` over `live.list.guide`), en/ar (`player.behind` with Arabic's six plural forms, `player.liveAgain`); architecture.md "Built in step 66d". **Tests first** (run failing before the code: 9 failures): `catchup.test.ts` +2, `player-state.test.ts` +7 (the hold with catch-up; resume from the pause minute after minutes, by PLAY_PAUSE and by OK, and 66b's play-on after it; the plain pause, the hint's time and its end on a play and a close; behind in a start over and a waiting seek, none past now, in a movie after it, in a programme gone by or live; the seek keys while held by URL, FF past now live; the hold ended by a zap, the controller's reconnect and a failure; nothing with no picture or a waiting zap, buffering counts), `controller.test.ts` +1 (a live pause lets the screensaver come); 25d's "live, the catch-up's keys do nothing" test now presses FF and RW (PLAY_PAUSE holds since 66d). **e2e** `player-media.spec.ts` en and ar (101: the hold, `data-state` paused, the `<video>` paused on its picture, "Paused" and `data-behind` 1, the focus on the seek bar; resume after 12 s asks the mock's archive for the pause minute and its picture moves; 110: "Paused" in the head, resume a new live play with the hint; `misfits()` on both bars and the hint at both text sizes); text-fit walk: "Start over" then `look('player-behind')`, 4/4 clean. **Found:** the desktop's native HLS (Chrome for Testing) stalled at the end of a resumed archive without `ended` in one of two runs (an 11-segment archive), so the controller reconnected, the mock served the grown archive and it played on, never reaching 66b's live edge; the e2e's wait for live at the archive's end was dropped (66b's end stays unit-tested); open for 66f and 66g (does each TV's player send `ended` at an archive's end?). **Mutation by hand** (`artifacts/mutate66d.py`, list written before the code): 32/32 killed on the first run. **Checks:** lint, typecheck; `pnpm test` 10,032 passed (385 files, none failed); local e2e: the two media runs, text-fit 4/4, and live-start-over, guide-catchup-seek, player, movie-details and hello (28/28); `build:tv`: main.js Tizen 432.3 KB (+1.5), webOS 418.5, settings.js 156.0, ar.js 51.9, workers unchanged. Secrets scan of `672c9aa..HEAD` clean; repo public for CI, PR #221 green on the first run (9 checks: engines chrome68 9m16s, media 13m19s, e2e 10m11s and 10m23s), merged as `a5d2478`; repo private again. Nothing deployed, no migration. | `a5d2478` |
| 186 | 2026-11-29 | 66e built and merged | **Refined first** (written into step 66e): on a channel playing live, RW rewinds 5 minutes and LEFT a minute only while the bar is hidden (with it up LEFT moves the focus; RIGHT and FF unchanged; LEFT is back in Arabic too); the programme is the one on air (66d's `heldProgramme` at now), the target stopping at its start as every catch-up's seek does (the previous programme is the guide's, and a rewind into it would end on 25d's card); 66d's shape: the bar shows the catch-up at once over the live stream, one URL play after the keys rest, cut **down** to the target's minute ("a minute back" asks 60–119 s back, as 66a's scenario assumed); anything that drops the waiting seek leaves the bar live with no new play; "Go live" is the seventh action (`GO_LIVE_ACTION` 6, never with "Start over"), drawn at the end of the seek bar's row while a catch-up came from live (a hold, a rewind, a play asked for on air), not for a programme gone by; `player.goLive` (en "Go live", ar "انتقل إلى البث المباشر"); **"Picture: Stretch"** measured again in the app: English with Larger text needs 1604 px plus five 12 px gaps, exactly the bar's 1664, and flex had narrowed the pencil to 68 px (leg 184's "11 px" counted the last margin), so the row's buttons never shrink and Larger text's gaps are 8 px (20 px spare); the run-on into the next programme from a catch-up that came from live moved to 66f. **Found while building (the e2e):** RW then FF landed a few ms short of now and played the archive's newest minute (the unit test's clock hadn't moved between the keys): in a catch-up that came from live, a forward seek inside `LIVE_EDGE_MS` (2 min) of now goes live; backward never; a programme gone by keeps 25d's last minute. **Built:** `player-state.ts` (`rewindLive`, `overLive`, `backToLive` from `cancelSeek`, `fromLive` beside `behind`, `goLive`, the live edge in `seekBy`, `applySeek`'s floor from a live stream, `close` resetting through `showPosition`), `PlayerScreen.tsx` (`.player__seek-row` with the slot), `player.css`, en/ar; architecture.md "Built in step 66e". **Tests first** (run failing before the code: 8 failures): `player-state.test.ts` +7 (RW's preview and one play cut down; a held run and the programme's start; LEFT hidden and up, RIGHT and FF on live, Arabic; back to now with keys that take time, "Go live" in the wait; dropped by a zap, a failure and a digit, a hold kept through a digit; nothing without catch-up, the option, with a zap waiting, under a card, in a plain hold; "Go live" in a rewind, a hold, a zap's wait, after a start over, never in a programme gone by, live, a movie or after a close; a just-ended programme's FF), and 66c's catch-up bar now has "Go live". **e2e** `live-rewind.spec.ts` en and ar (RW asks the mock for five minutes back cut down, or the programme's start; "Go live" at the seek row's end plays live; INFO then LEFT a minute back; FF live; RW then FF asks nothing; 110 nothing), 4/4; `player-media.spec.ts` en and ar (RW plays the archive with its picture moving, "Go live" plays live, `expectFits` on the bar), 4/4 with 66d's; **text-fit walk** a `look('player-stretch')`, "Go live" before `look('player-behind')`, and at every player look no button of the bar in its padding and the pencil square (`misfits` sees a border, not padding), 4/4 clean. **Mutation by hand** (`artifacts/mutate66e.py`, list written before the run; writing it found the hold-through-a-digit gap, test added first): 43/43 killed on the first run (two equivalent resets left out, named in the script). **Checks:** lint, typecheck; `pnpm test` 10,044 passed (385 files, none failed); related e2e 37/37; `build:tv`: main.js Tizen 433.0 KB (+0.7), webOS 419.3, settings.js 156.0, ar.js 51.9, workers unchanged. Secrets scan of `a5d2478..HEAD` clean; repo public for CI, PR #222: 8/9 green and `verify (unit)` red on `tv-data-engine-extras.test.ts` ("reports a dead extras worker…", `setBusy:true` missing: step 62b's real-timer test with a 20 ms idle window; 10/10 locally, nothing of it touched), green on `rerun --failed` (9 checks: engines chrome68 9m9s, media 14m7s, e2e 9m0s and 11m38s); merged as `dd2ff39`; repo private again. Nothing deployed, no migration. | `dd2ff39` |
