# Samsung tester notes (and LG's "test info")

Paste into the store's test-information field at submission. The values in angle brackets are filled at step 47, **in the store's form only, never in this file**: the test server's account (`test-server.md`), the reviewers' vouchers (runbook `licence.md`, "Vouchers": a `lock` and a `lifetime` code, `--uses 5`, new for each submission) and Samsung's sandbox test buyer and card. This repo goes public while CI runs, and a voucher in it would unlock anyone's TV. `pnpm release:check` refuses a copy of this file that lost one of them (`FORM_ONLY_PLACEHOLDERS`). LG's form has a "Voucher Code" field: put both codes there, the lock code first, and say which is which.

---

**About this app.** Lablo is a player for the user's own IPTV playlist. It ships with no content. To test it you add a playlist; a permanent test account is provided below. The test content is ffmpeg test patterns and the Blender open movies (Big Buck Bunny, Sintel, Tears of Steel, Cosmos Laundromat), credited in the app's About page.

**Test account (Xtream login)**
- Server: `<test server address>`
- Username: `<tester username>`
- Password: `<tester password>`
- The account never expires and allows unlimited device activations and 4 simultaneous streams.

**How to add it**
1. First launch: choose a language (English, Arabic, French or Spanish), press "I understand" on the notice, then "Allow" on the question about the TV's ID ("Not now" works too, but where Lablo needs a licence the TV then has no trial: see "Licence" below).
2. Choose "Add a source" › "Type it on the TV" (or scan the QR code and use a phone).
3. Pick Xtream, enter the server, user and password above, then Done. Wait for the library to load (about 10 seconds).
4. The app opens on Live TV.

**What to try**
- Live: numbers, CH up/down, OK on a channel, info banner.
- Guide: the Guide key opens the grid; move across days.
- Movies and series: play, press Back, reopen: resume is offered.
- Player: audio and subtitle picker (the mock's multi-audio and bilingual channels carry several languages), picture size, stream info.
- Settings › Language: switch to Arabic and back.
- Back key: goes back one screen; on the first screen an exit confirmation appears (Samsung) / returns to Home (LG).

**Network test.** Turn the network off while a channel plays: "Reconnecting" appears; turn it on: playback resumes.

**Special accounts for edge cases (optional).** `<expired account>` shows the expired-account message; `<maxed account>` shows the "too many connections" message.

**Licence** (step 85b; only for a build and country where Lablo needs a licence: leave this part out where the signed config keeps the lock off). Lablo is a paid app. Every TV gets the whole app for 6 weeks from its install, with the days left on screen, then it locks until a licence is bought: a 1-year pass or lifetime, each paid once, for up to 5 TVs. Settings, Check the connection, Help and the backup stay open while it is locked. Two voucher codes let you see both states, each good for 5 TVs:
1. **The lock:** Settings › Licence › "Buy a licence" › "I have a voucher", type `<lock voucher>`, then Redeem. The trial ends at once: the page says Lablo is locked, and Settings stays open. Press Back out of Settings: the lock card shows.
2. **The full app:** on the lock card, choose "Buy" › "I have a voucher", type `<lifetime voucher>`, then Redeem: "Thank you. Your licence is on." Everything opens again.
3. **A purchase (Samsung only):** sign in to the TV with the sandbox test buyer `<test buyer account>` (password `<test buyer password>`), then Settings › Licence › "Buy a licence", pick the 1-year pass or lifetime and pay with `<test card>`. Nothing renews by itself.

Use the lock voucher first: a TV that has a licence stays open. If you chose "Not now" at the first launch, the TV is locked from the start: the lifetime voucher opens it.

**Contact.** lablo.iptv@gmail.com

---
Channel names in the mock catalog are generic test names. If a tester sees a real brand on screen, that is a bug in our catalog: tell us.
