# Runbook: the open TV checks, in order

Every build step is finished; what is left needs a real TV (RELAY leg 668, 2026-12-16). This page is the order to run them in when Omar says a TV is on, so the first minutes go to the checks and not to reading. How to reach and drive a TV: [tv-setup.md](tv-setup.md) (2.2 for the LG, 3.3 for the Samsung, 3.7 for `pnpm tv`). Results go to [results.md](../spikes/results.md), then the step's box in [RELAY.md](../../RELAY.md).

## Rules for every TV session

- Start only when Omar says a TV is on. Never ask him to press, accept or read something at a TV. A check that needs a person goes to his list.
- **Mute first, after every launch and every reload:** on the LG `pnpm -s tv eval --webos @artifacts/21L-tools/mute.js`; its answer must say "muted".
- The TV may go off at any time: short checks first, one row in results.md after each, soaks last.
- Use the mock's channels, never Omar's real provider for anything long. Leave his sources, profile and last channel as they were.
- The inspector takes one client at a time: one `pnpm tv` command, or one script.

## Before the first check

| | LG (`tv`, webOS 6, Chromium 79) | Samsung 32" (Tizen 5.5, Chromium 69) |
|---|---|---|
| Is it there? | `pnpm --filter @lablo/tools-device exec ares-device --system-info --device tv` (the `ares-*` commands are not on PATH). If not, look for a host with port 9922 open. | The PC must be on the TV's network. Then `http://<tv>:8001/api/v2/` answers, and its `developerIP` is this PC's address. |
| Build (from `main`) | `pnpm build:tv --platform webos` | `TIZEN_SIGNING_PROFILE=lablo-dev pnpm build:tv --platform tizen`, with Tizen Studio's `tools` and `tools/ide/bin` on PATH. **Check the date of `dist/packages/Lablo.wgt`:** without the profile the build leaves the old one there. |
| Install over the old app | `pnpm device install webos tv` | `pnpm device install tizen <serial>` |
| Inspector | `pnpm tv inspect --webos tv`, left running (port 9998) | `pnpm tv setup <tv-ip>`, then `pnpm tv inspect` (prints the port) |

A store build takes its licence from lablo.net. Until the sale opens, the production config has no licence rule: the TV is `exempt`, with no chip and no "Licence" row in Settings.

## The order

**1. 99c, the content policy. Both TVs, before any store package.** A policy that is too tight is a black screen. **The LG passed on 2026-12-16** (leg 670), after one fix: its own files needed `file:` beside `'self'`. The Samsung is open.
1. The app starts, and the list is there.
2. A live channel shows its picture and sound: `pnpm tv eval` the player's state and position twice, 5 s apart. On the Samsung this is AVPlay's `<object>`.
3. The channel logos show (`img.naturalWidth` above 0). They are off by default: Settings › Appearance › Channel logos, and back to what it was.
4. On the Samsung, `webapis.js` loaded: `pnpm tv eval 'typeof webapis.productinfo'` says `object`. (About shows the version and the TV ID, not the model. Don't press "Send a report to support" to see the model: it sends at once.)
5. Open Settings, the guide, and a film; then `node artifacts/668-tools/policy-log.mjs 9998` (on the Samsung: the printed port, then `/`). It prints the page's policy and everything it refused since the start, in the workers too. **Pass: `refused: 0`.**

If something is refused: `tools/build/src/content-policy.ts` gets the missing place, with its reason, its test and a seeded failure.

**2. The Samsung, with the same install** (the LG's halves of these are done):

| Step | What is left there |
|---|---|
| 96g5 | The new setup from an empty profile: language, add a playlist, the moving bar, "Start watching". |
| 66g, 41 (25d) | RIGHT inside an HLS archive on AVPlay, the archive's position from 0, the end card, PLAY and PAUSE. TS passed on the 55" set. |
| 67e | The preview box's place and size, 4:3, and moving fast. No screenshots on Tizen 5.5: read the box's rectangle. |
| 69g | Voice Guide's rule; the order of `recoverTvMute` and a mute right after the start. |
| 78j | The phone remote: a press moves the focus in under 300 ms; typing into a TV field. |
| 81h | The viewer picker, switching, and a viewer's own favourites. |

**3. The licence pages, on either TV, once the sale's rule is in the production config** (`Lablo-docs/omar-checklist.md` §6): the chip, the Buy screen and its QR, a reinstall that keeps the licence. Before that the TV is `exempt` and shows none of them. The LG's other leftovers are done: 69g (leg 219) and the store country (leg 670).

**3b. The LG reads our screens aloud.** The app's manifest asks for Audio Guidance since the legal run's store step (`accessibility.supportsAudioGuidance`). On the LG, turn on Audio Guidance (Settings › Accessibility), open Lablo from a store-style install (not the Lab), and move the focus over the home, a list and Settings: it must read each focused label. If it does, LG's listing may add the Voice Guide words (`docs/store/listing-en.md`, "Samsung's form gets the Voice Guide"); if not, they stay out.

**4. Both TVs on at once: 80i.** Link them with a Lablo code, edit on each, and see the edit on the other. Both reach lablo.net by themselves now, so leg 390's port forwards are not needed. Both TVs need internet, and the PC needs to reach both.

**5. The soaks, last:**
- 21: 2 h with stalls on the Samsung.
- 42: 8 h on each TV. The LG's was lost after an hour to the TV's own standby (leg 441), so it needs an evening when the TV stays awake. `artifacts/434-tools` has the loop that survives a leg's end.

## Not in a session: these wait for a person or an account

- 79f: a real phone on mobile data, and "Allow" with the parental PIN on the TV's own remote.
- 42: the TV's own network cut on the LG.
- 75b: Paymentwall's account. **Run step 1's check again there,** through every one of their screens: that build has a wider policy.
- 76b: Samsung's Partner status and the DPI portal.
