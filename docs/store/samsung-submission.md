# Samsung Seller Office submission pack

For **Samsung US first** (Public Seller). GCC and Canada follow once the Partner contract is signed (Omar's business track: the Partner application is waiting on him). Minimum: **Tizen 5.5 (2020)** and newer ([ADR-015](../adr/ADR-015-samsung-minimum-tizen55.md); `required_version="5.5"` in config.xml, checked by the build). The `.wgt` is signed with the Samsung author certificate (never committed; backup is Omar's, see RELAY carry-forward).

Samsung tests the upload with a pre-test, then a function test. **"Anything the testers can't test is a critical defect"**: the tester notes must hold a working account (`samsung-tester-notes.md`).

## 1. UI Description (the PPTX)
Samsung asks for a PowerPoint. The content below is the slide outline; building the `.pptx` from it is a mechanical step done with the real screenshots at step 47 (use the `pptx` skill, keep the file out of the public repo until approved). One slide per row; each slide: a screenshot on the left, the key map and the behaviour on the right.

| Slide | Title | Content |
|---|---|---|
| 1 | Lablo IPTV Player (the GCC: Lablo Media Player) | App name, version, category, one-line description, "Lablo provides no content", support address |
| 2 | Launch and first run | Language choice, notice, empty state; where the test account is entered |
| 3 | Add a source | Phone pairing QR, on-TV entry (Xtream and M3U) |
| 4 | Live TV | Category rail, channel list, number keys, CH up/down, info banner |
| 5 | TV guide | Grid, day navigation, programme details, catch-up |
| 6 | Movies and series | Poster grid, detail, resume, next episode |
| 7 | Player | Audio, subtitles, picture size, stream info, reconnect state |
| 8 | Search | Global search, Arabic and Latin |
| 9 | Settings | Language, player, sources, parental, Licence, About Lablo (terms, privacy); phase 2's rows (Profiles, Reminders, My teams, Prayer times, Phone remote, Family helpers, Appearance); Check the connection with its "Connection speed" row and verdict (SD, HD or 4K; shown only when the signed config names the speed file, step 34) |
| 10 | Remote keys | Table: arrows, OK, Back (one step back; exit confirmation popup on the first screen), numbers, CH, colour keys, Play/Pause/FF/REW, Info, Guide. **Exit key is not registered.** |
| 11 | Network and multitasking | Behaviour when the network drops; hide/show (position saved, resumes) |
| 12 | Accessibility | Voice Guide (heard reading our screens on a Samsung, spike S11) / captions (FCC model groups in the US need caption and TTS support: see step 43), large text, pointer |
| 13 | Privacy and data | What is stored on the TV, what leaves it (to us only encrypted; to the user's own provider as its address asks, so a login goes in plain text over http), retention days, setup's separate questions: the look-up for a backup, the free trial, the backup, the usage reports (the last two off until turned on) |
| 14 | Buying a licence (the Partner build only, step 85b) | **Samsung asks for a screenshot with the price** (PLAN-2 §4). The Buy screen with Home and One at **the DPI price, captured on the TV against Samsung's sandbox** (never the browser build's made-up prices); the days-left chip on Live TV; Settings › Licence; the lock card after the trial (what stays open: Settings, Check the connection, Help, the backup); "I have a voucher". Facts as the listing's paid paragraph (`listing-en.md`): 6 weeks once per TV from its first contact with our server (none while its ID isn't allowed), One for 1 TV or Home for up to 5, each paid once, no renewal, a licence and not ownership (the box before the price), the refund of the store's country (`REFUND_RULES`; the Buy screen shows its line), asked of Samsung or of us (terms, "Refunds"). Leave the slide out of a build whose countries have the lock off |
| 15 | Start over, pause and rewind live (step 66) | On a channel with catch-up (the test server's archive channels): "Start over" on the info bar and on the guide's current programme; PLAY/PAUSE on live, "N min behind live", "Go live"; rewinding inside the provider's catch-up window. On a channel without catch-up, pause is a plain pause and resuming reopens live |
| 16 | Preview while browsing (step 67) | Rest on a channel: it plays in the box beside the list; OK goes full screen without restarting the stream; locked, adult and radio channels never preview; Settings › Player › "Preview while browsing" turns it off |
| 17 | Phone remote and family helpers (steps 78 and 79) | Settings › "Phone remote": the QR, or the typed code with the six digits both screens show and "Allow"; the phone's keys, keyboard, search and Channels tab; "Keep … as a helper?" and Settings › "Family helpers". **Needs step 34's relay live** at the build's relay address, and a phone on the internet: the tester notes say so. Leave the slide (and the listing's line) out if the relay isn't live |
| 18 | My teams and reminders (step 68) | Settings › "My teams": "Add a team or show", the programmes to come that hold the words, "Remind me of all"; "Remind me" on a programme's details; the alert a minute before ("Watch", "Dismiss"), only while Lablo is open; Settings › "Reminders". No real team, league or broadcaster name on the slide: use the test server's generated titles |
| 19 | Prayer times and Ramadan (step 69) | Settings › "Prayer times": the city picker, the method and Asr rows, "Move the time", each prayer's alert (Off, Notice, Pause, Mute) and how long; the alert card over the player; a TV that can't mute Lablo alone pauses instead; the Hijri date and, in Ramadan, the Iftar and Suhoor countdowns beside the clock; the row that turns prayer times off |
| 20 | Profiles and the kids profile (step 81) | "Who's watching?" at each start when the TV has more than one profile; Settings › "Profiles": add, rename, colour, remove, "Set as kids", "What they can watch"; a kids profile sees only what is allowed, and only the PIN leaves it |
| 21 | Appearance (step 82) | Settings › "Appearance": Theme (Dark, Light, High contrast, Black; the player stays dark), Larger text, List density, Channel logos, Channel view (List or Grid), Guide density |
| 22 | Sync across TVs (step 80; with slide 14 only) | Settings › Licence › Your TVs: "Keep this TV in sync" and "Synced N minutes ago"; an edit made on one TV showing on the other (two TVs in the screenshot: the tester has one, and sees the row and its state). Sync needs a Lablo code, which exists only where the lock is on: leave the slide out wherever slide 14 is out |

## 2. Package and listing fields
| Field | Value / source |
|---|---|
| Package | `.wgt` from `pnpm build:tv` for Tizen, signed (step 45 adds the release script). The Public Seller build declares no `billing` or `sso.partner`; the Partner build (`SAMSUNG_CHECKOUT` in `tv-defines.config.ts`, step 76a2) adds both and sells through Samsung Checkout |
| Name | By country: `listing-en.md`, "Name" |
| Description, keywords | `listing-en.md`; Spanish for the US page where the form takes it (`listing-es.md`); after the Partner contract, Canada's French (`listing-fr.md`) and the GCC's Arabic (`listing-ar.md`) |
| Icons, screenshots | `screenshots.md` |
| Age rating, countries | Questionnaire; **United States** only for a Public Seller. Canada and the GCC with the Partner contract (Canada with the French listing) |
| Privacy policy URL | `/privacy` on the official domain (counsel's final text) |
| Test info | `samsung-tester-notes.md` |
| In-app products (the Partner build only, step 85b; Samsung's support wrote that a Public Seller app may use Checkout, which is not yet a ruling: `Lablo-docs/store/payments-questions.md`) | Three Non-Consumables in the DPI portal (decision 20, step 90's Q5), priced per country by Omar (omar-checklist): `LABLO_ONE` (one TV), `LABLO_HOME` (up to 5 TVs) and `LABLO_HOME_UPGRADE` (One to Home, sold on the TV from step 90c2). The IDs are `SAMSUNG_PRODUCT_IDS` (`packages/platform-tizen/src/samsung-checkout.ts`) and the server's `STORE_PRODUCT_IDS` |
| Paid content for the reviewers | Two vouchers per submission, made with `pnpm licence voucher --kind lock --uses 5 --yes` and `--kind home --uses 5 --yes` (runbook `licence.md`, "Vouchers"); a test buyer and a test card in DPI's sandbox for the purchase (PLAN-2 §4). Their values go into the test-information field only (`samsung-tester-notes.md`, "Licence"), never into this repo |
| Description's paid paragraph | Only in countries where the signed config locks Lablo (`listing-en.md`, "The paid paragraph"). A Public Seller build sells nothing, so its US listing leaves it out unless the config locks there |
| Rollout | Samsung phases 3% → 10% → 100% (research); beta works on 2021+ TVs |

## 3. Self-checks (research 03 §E2, recheck against Samsung's current checklist at step 47)
| Rule | Our answer |
|---|---|
| Return key goes back one page; exit confirmation popup on the home screen; Exit key unregistered | `rootBackPolicy()` is `exit-dialog` on Tizen (architecture.md §1.1); the app does not register Exit |
| Network-drop and multitasking tests | Reconnect ladder; hidden app saves position (step 40h). The 2020 TV ends a hidden app: the next start resumes (step 40h) |
| Privacy policy URL when personal data is collected | Yes: numbers made from the device ID, each use asked for on its own at setup, and a buyer's optional email on our website (the code's mail and "Lost your code?", decision 16; never on the TV, never sent to Samsung); policy on the site |
| Caption and TTS on FCC model groups | Captions: step 43. Voice Guide: heard reading our screens on one Samsung (spike S11); each FCC model group's TTS is checked at step 47 |
| No proxy or bandwidth-sharing SDK | None; the package must carry the licence texts of the code it includes (`licences.txt`) before submission |
| Test account usable by the testers | `samsung-tester-notes.md` and `test-server.md` |
| "If a feature cannot be tested", certification fails: paid features too | The lock and the full app by voucher, a purchase by the sandbox's test buyer (`samsung-tester-notes.md`, "Licence"). A TV whose ID the tester didn't allow at first launch has no trial and is locked at once: the Home voucher opens it |
| The Checkout privileges (`sso.partner`, `productinfo`, `billing`) | Declared only by the Partner build (`SAMSUNG_CHECKOUT`, step 76a2); the Public Seller build declares none. If Samsung confirms in writing that a Public Seller app may use Checkout (its support said so: `Lablo-docs/store/payments-questions.md`), the flag changes, not this rule |
