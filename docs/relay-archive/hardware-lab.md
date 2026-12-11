# RELAY archive: hardware-lab

Finished steps of this section, moved here unchanged from RELAY.md. Each keeps its one-line entry there.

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
