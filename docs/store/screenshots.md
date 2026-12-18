# Store screenshots

Rules (PLAN.md §7, research 03 "risk-minimization checklist"):
1. **Only our own test patterns and the Blender open movies** (credited at the mock provider's `/attribution`). No real channel logos, no broadcaster, league or provider names, no real playlist address or login on screen.
2. Channel names come from the mock catalog (`apps/mock-provider/fixtures/catalog.yaml`): check each frame before it goes in a store.
3. Every listing language gets its own set: English (LTR), Arabic (RTL), French (Canada) and Spanish (US). Each set is captured with the app language set to it (`fr-CA`, `es-US` for French and Spanish), never by flipping or retouching a picture.
4. Size 1920x1080, PNG or JPG as each store asks (check the store's current limits at upload: file size and count differ per store and change).
5. The listing's first image should show Live TV or the guide, not a settings page.

## Shot list (same six in each language)
| # | Screen | What it shows | Mock setup |
|---|---|---|---|
| 1 | Live TV with the channel list | Category rail, list, a test-pattern video behind | `lablo` account, a category with 8+ channels |
| 2 | Setup with the phone | The pairing screen: the QR code and the typed code beside it ("Set up with your phone" in the short description) | `pairing.spec.ts` (its stand-in pairing API: never a live code) |
| 3 | Guide grid | Now/next across several channels, a catch-up mark | the generated guide |
| 4 | Movies | Poster grid with "Continue watching" | Blender titles |
| 5 | Series detail | Episode list with progress | a series in the catalog |
| 6 | Player with info banner | Audio and subtitle picker open | a test channel with two audio tracks |

## Phase 2's features (step 85b)
Lablo 1.1 ships all of PLAN-2's features in the first store build, so the listing's images should show them too. Take these in every language as well, then choose per store, up to its limit: shots 1, 2 and 3 first, then the new ones. Each "Setup" names the e2e spec that already drives the screen there: copy its setup (route stubs, fake clock, profile seed) rather than clicking by hand.

| # | Screen | What it shows | Setup (spec) |
|---|---|---|---|
| 7 | Live preview while browsing | The channel list with the focused channel playing in its preview | `live-preview.spec.ts` |
| 8 | Pause and rewind live | The player paused behind live, the time behind live and "Start over" | `live-rewind.spec.ts`, `live-start-over.spec.ts` |
| 9 | Who's watching | The profile picker with a kids profile; profile names invented (`test/rights-names.test.ts`' rule) | `who.spec.ts`, `kids.spec.ts` |
| 10 | Prayer times | The prayer-times screen for a GCC city; in Arabic first, the Ramadan view in its season | `prayer-settings.spec.ts`, `ramadan.spec.ts` (Arabic and English sets only, unless a store's French or Spanish page asks) |
| 11 | Follow a team | A followed team's next match and its reminder. Team names from the mock catalog only: **never a real club, league or broadcaster** | `follows.spec.ts`, `reminders.spec.ts` |
| 12 | Themes | Live TV in the light theme | `themes.spec.ts` |
| 13 | Check the connection | "Connection speed" measured ("Fast enough for 4K"), next to the provider check | `connection-check.spec.ts` |
| 14 | Buy a licence | The Buy screen: Home first, then One, the promise line (`licence.buyPromise`), the refund of the store's country (`licence.refund…`: take the picture with `?store-country=<the country>`) and "Choose one to pay on this TV." under the offers (step 96k1). **Only for a store and country where the lock is on** (`listing-en.md`, "The paid paragraph") | `licence-buy.spec.ts`, with the store's real price for that country: `?store-one=<One price>&store-home=<Home price>&store-upgrade=<the upgrade's price>` from the store's dashboard (`packages/platform-browser/src/fake-store.ts`) |

- **Shot 14's price** is the one thing in these images that changes per country: one shot per country and currency, or leave the shot out where the prices differ from the listing's country. The browser build's default prices (`FAKE_STORE_PRICES`) are made up: **never in a store image**.
- **Samsung's purchase slide** (`samsung-submission.md`, slide 14) wants the price as Samsung's sandbox shows it: that one is captured on the TV at step 47, not here.
- **The phone remote** (`/remote` on the website) is a phone page, not a TV screen: if a store takes a second-screen image, capture the phone page at a phone's size from the e2e:web setup (`remote-page-api.spec.ts`, its narrowest width), never a real phone's screen with its notifications.

## How to capture (no TV needed)
The e2e harness already renders these screens at 1920x1080 in the browser build with the mock provider; the gallery pictures in `docs/design/` were made that way (`gallery-en-US.webp`, `gallery-ar-SA.webp`, `live-*.webp`, `onboarding-*.webp`).
1. `pnpm mock` (with `pnpm mock:media` run once) and the TV dev build per `docs/runbooks/tv-setup.md`.
2. Open the app at 1920x1080, set the app language in Settings (English, Arabic, French, then Spanish) or as the e2e specs do, add the `lablo` account, and capture with Playwright's `page.screenshot` into `artifacts/store-shots/<lang>/NN-name.png`. `artifacts/` is gitignored; the final images are NOT committed to this public repo until Omar approves them (keep them with the store accounts).
3. Real-TV captures (the Samsung and LG remote screenshot tools) are better for the store's "device" frame and are an `[needs TV]` extra: do them at step 47 if a store asks.

## Checks before upload
- Open each image: no real logo, no LAN address, no token, no personal name.
- Arabic images read right to left, numbers and Latin names isolated correctly.
- Same account state in all shots (no "expired" banner).
