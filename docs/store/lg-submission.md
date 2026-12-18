# LG Content Store submission pack

LG Seller Lounge needs a **UX scenario** and the **current self-checklist** with the package, or the app is rejected without QA (research 03 §E2). The checklist changes: **before step 47, download LG's current self-checklist** from the webOS TV developer site (`webostv.developer.lge.com/distribute/app-self-checklist`) and re-map every row below. This file is our answers as of 2026-11-25, from what the app does and what the research recorded.

- Listing minimum: **webOS 5.0** (2020) and newer (ADR-012). Countries: US, **CA**, AE, SA, KW, QA, BH, OM, and only those the signed config opens (`offer`, the terms' "Where Lablo is offered"): a country in the form but not in `offer` gets an app that stops after the language. Canada joins with the French listing (step 84g; architecture.md's launch table: "Add Canada when fr-CA ships, to satisfy Quebec's French-language requirement").
- **Listing languages per country** (the copy in `listing-*.md`): US English (`listing-en.md`) and Spanish (`listing-es.md`); Canada English and French (`listing-fr.md`); the GCC Arabic (`listing-ar.md`) and English. At step 47, check which languages Seller Lounge's form offers for each country's description; where it offers one French, use `listing-fr.md` for it. The app itself picks its language from the TV's at first launch, whatever the listing's.
- `requiredACG` is in the manifest and build-checked (`tools/build/src/acg.ts`).
- Real-TV evidence: marked **TV** where only Omar's LG (OLED55A1PVA, webOS 6) can prove it. Nothing here is "passed on TV" unless step 47 records it.

## 1. UX scenario (to upload)
A numbered walk a tester can follow with the Magic Remote. Use the **test server** (`test-server.md`) credentials from the tester notes.

1. Launch Lablo from the home bar. First launch shows language choice (English, Arabic, French, Spanish), then the terms of use in ten points (the first says that Lablo comes with no content; Right, or Left in Arabic, to "I agree", OK), then "New here". Where the signed config locks Lablo, "Start your 6-week free trial?" comes next: press "Start the trial" (a no locks the TV from the start). "Your choices" shows two switches, both off: press Continue. Then the empty state.
2. Choose "Add a source". Either scan the QR code with a phone and enter the playlist on the phone, or choose "Type it on the TV" and enter: Xtream server, user, password from the tester notes.
3. The library loads; progress is shown; the app opens on Live TV.
4. Move with the 4-way keys across categories and channels; point with the Magic Remote at a channel (it takes focus on hover); press OK to play.
5. Press the number keys to zap; CH up/down; the info banner shows the programme.
6. Press the Guide key (or "Guide" in the menu): the grid shows now/next; move across a day; open a programme.
7. Open Movies, pick a title, play, press Back: the position is kept; reopen: "Continue watching" offers resume.
8. In the player: open the audio and subtitle picker; change the picture size; open stream info.
9. Open Settings: change the app language to Arabic; the layout flips and the remote's left/right follow. Open Settings › About Lablo: terms, privacy, the disclaimer.
10. Set a PIN; lock a category; confirm the PIN is asked on opening it.
11. Press Back repeatedly: each press goes back one screen; on the first screen Back returns to the LG home (webOS 23–25 rule) and the app does not trap the key.
12. Disconnect the network while playing: "reconnecting" shows, and playback resumes when the network returns.
13. **Licence** (only where the signed config locks Lablo; leave it out elsewhere): Settings › Licence shows the trial's days left. "Buy a licence" › "I have a voucher": the lock voucher locks the app (Settings stays open; Back out of Settings shows the lock card); then the lock card's "Buy" › "I have a voucher" with the Home voucher opens it again. "Buy a licence" also shows Home and One at Paymentwall's price, paid in Paymentwall's form on the TV (its own QR code to pay on a phone included; our website's QR is not offered on LG).
14. **Start over and pause on live:** on a channel with catch-up, open the info bar and choose "Start over": the programme on air plays from its beginning. Press PLAY/PAUSE on live: the picture pauses and "N min behind live" shows; "Go live" returns to live.
15. **Preview:** on Live TV, rest on a channel in the list: it plays in the box beside the list; press OK: it goes full screen without restarting. Settings › Player › "Preview while browsing" turns it off.
16. **Phone remote** (needs a phone with a camera and internet, and step 34's relay live; leave the step out if it isn't): Settings › "Phone remote", scan the code: the phone's keys move the focus, its keyboard types into a TV field, its search plays a channel on the TV. On the phone, "Keep this phone as a helper": the TV asks "Keep … as a helper?"; Allow, and Settings › "Family helpers" lists the phone.
17. **My teams and reminders:** Settings › "My teams" › "Add a team or show", type a word from the guide's titles: the programmes to come that hold it are listed by day. Open one in the guide and choose "Remind me": a minute before it starts, an alert offers "Watch".
18. **Prayer times:** Settings › "Prayer times", choose a city: today's five times show, with the method and Asr rows. Set a prayer's alert to "Notice", "Pause" or "Mute"; turn the Hijri date on: it shows beside the clock.
19. **Profiles:** Settings › "Profiles" › "Add a profile"; on it, "Set as kids" and "What they can watch". Restart Lablo: "Who's watching?" asks; the kids profile sees only what is allowed, and leaving it takes the PIN.
20. **Appearance:** Settings › "Appearance": Theme › Light, then High contrast; Channel view › Grid; List density › Compact. The player stays dark.
21. **Connection speed:** Settings › Check the connection: "Connection speed" shows the speed and whether it is enough for SD, HD or 4K (only when the signed config names the speed file, step 34).
22. **Sync** (only with step 13): Settings › Licence › Your TVs: "Keep this TV in sync" is on, and the row says when it last synced.

## 2. Self-checklist: our answers
| Requirement (from research; recheck on LG's page) | Our behaviour | Evidence / where |
|---|---|---|
| Everything works with 4-way keys, OK and Back | Focus engine drives every screen | `docs/architecture.md` §1.1; e2e walks |
| Magic Remote pointer works, hover focuses | Pointer events move focus; the Magic Remote's OK (key 13) works while pointing | architecture.md §1.1 (step 11b) |
| Back on the entry page goes to the Home screen (webOS 23–25) | `rootBackPolicy()` is `platform-back` on webOS, which calls `PalmSystem.platformBack` | `packages/platform-webos`; `disableBackHistoryAPI: true` in appinfo |
| No hardcoded credentials | None in the package; test credentials live in the mock provider fixtures only | none in `apps/tv`; recheck with a grep at step 45 |
| Packaged app is a classic script (no ES modules from `file://`) | The build emits one IIFE bundle | `tools/build` bundle and syntax gates |
| `requiredACG` lists every luna call | Build refuses a missing group | `tools/build/src/acg.ts` |
| Memory and image budget | Image LRU, virtualized lists, budgets enforced in the build | steps 8, 12, 41 (41 is **TV**) |
| App does not use a residential-proxy or bandwidth-sharing SDK | None; all dependencies are listed in `pnpm-lock.yaml`, and the package must carry their licence texts (`licences.txt`) before submission | review at step 45 |
| Network loss handled | Reconnect ladder and a visible state | `packages/player`; soak is **TV** (step 42) |
| Exit / lifecycle (visibility, relaunch) | Pauses on hide, saves position, resumes on show | step 40h |
| Privacy policy URL, ToS | `/privacy`, `/terms` on lablo.net; in-app About Lablo | the domain is live; blocked on counsel's text (`LEGAL_DRAFT`) and on Omar's word to publish the site |
| No offensive or infringing content; adult content | App ships with no content; adult-looking groups lock by default | step 38 |
| Language of the UI and the listing | English, Arabic, French (Canada) and Spanish (US) | catalogs (`apps/tv/src/i18n/`), `listing-en.md`, `listing-ar.md`, `listing-fr.md`, `listing-es.md` |

Rows marked **TV** must be proven by Omar on the LG before step 47 ticks.

## 3. Paid content: the form's fields (step 85b)
LG: "To provide paid products or content in your VOD or game app, In-App Purchase is required", through Paymentwall since LG Billing ended (PLAN-2 §4). Recheck each field's name on Seller Lounge's form at step 47.

| Field / question | Our answer | Source |
|---|---|---|
| Paid app or in-app purchase | In-app purchase; the download itself has no price. The whole app free once per TV, for 6 weeks from its first contact with our server, if the owner allows the use of the TV's ID; then a licence. Only where the signed config locks Lablo for LG in that country; elsewhere answer "no in-app purchase" | PLAN-2 §2 decisions 1–3; `listing-en.md`, "The paid paragraph" |
| Payment provider | Paymentwall (its hosted form on the TV, with Paymentwall's own QR code to pay on a phone; our website's QR is not offered on LG), confirmed to our server by Paymentwall's pingback | PLAN-2 §4; `packages/platform-webos/src/paymentwall.ts`; ticket question 5 (`Lablo-docs/store/payments-questions.md`) |
| Products | One-time products (decision 20), priced per country in Paymentwall's dashboard by Omar: `LABLO_ONE` (one TV), `LABLO_HOME` (up to 5 TVs) and `LABLO_HOME_UPGRADE` (One to Home, sold on the TV from step 90c2). No subscription | `PAYMENTWALL_PRODUCT_IDS` |
| Refunds | By the buyer's country, through Paymentwall: 14 days in Egypt, 3 days in Qatar if the licence wasn't used, 7 days in Saudi Arabia from 26 May 2027; elsewhere none for a change of mind, and the law's warranty stands. The licence then stops counting | `REFUND_RULES` (`packages/protocol/src/refunds.ts`); terms section 5; runbook `licence.md`, "Refunds" |
| "Test Account/Password / Voucher Code" | The test server's account (`samsung-tester-notes.md`), and both vouchers in "Voucher Code": the lock code first, then the Home code, each saying what it does. Values in the form only, never in this repo | ticket question 4 (`Lablo-docs/store/payments-questions.md`); runbook `licence.md`, "Vouchers" |
| Price in the description | None: the store shows Paymentwall's price per country | `listing-en.md`, "The paid paragraph" |

LG answered the ticket on 2026-12-10 (`Lablo-docs/store/payments-questions.md`): nothing is approved in advance, and the countries and the contract are Paymentwall's. So the config keeps the lock off for LG, and the form says "no in-app purchase", until Paymentwall's contract covers the LG sale; then the review decides.
