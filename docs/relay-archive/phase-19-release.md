# RELAY archive: phase-19-release

Finished steps of this section, moved here unchanged from RELAY.md. Each keeps its one-line entry there.

- [x] 85. **Texts for a paid app.** 3 legs. **Done in legs 397-399** (85a PR #399, 85b and 85c PR #400, 85d PR #401 as `dcce68b`).
  - [x] 85a. **Legal.** Done in leg 397 as 85a1 + 85a2 (PR #399, merge `3e8c854`).
    - `legal.ts` terms: the licence, the trial, the 14-day refund, 5 TVs, transfers.
    - `legal.ts` privacy: the licence record, the household, sync, the relay, the email opt-in, funnel telemetry.
    - `legal.test.ts`, and the consent wording on the TV and the phone.
    - It stays `LEGAL_DRAFT` until counsel's text.
    - **Done when:** standard done.
    - **Split in leg 396** (one step is four languages' new sections plus two apps' wording: more than a leg). Each part is green on its own.
      - [x] **85a1. The terms and the privacy policy, all four languages** (`packages/protocol/src/legal-en.ts`, `-ar`, `-fr`, `-es`, `legal-common.ts`, `legal.test.ts`). The test pins 6 terms sections and 8 privacy sections (legal.test.ts:78-80), the same paragraph counts in every language, at most 3 paragraphs and under 620 characters per section (French is near it: a long section becomes two), French OQLF spacing (the `<NBSP>` marker and a script, as in leg 391), Spanish “ ” and ¿ ¡. Add the numbers the text quotes to `LegalFacts`/`LEGAL_FACTS` from their constants (never typed twice), and a test per number, as the retention test does (legal.test.ts:156).
        - **Done in leg 397** (PR #399, merge `3e8c854`): terms 6 -> 10 sections (the free trial, buying a licence, your TVs and moving a licence, refunds; "free of charge" gone; sync and the phone remote join "Our servers"), privacy 8 -> 13 (sync between your TVs, the phone remote, setup steps in the reports, your licence record, your purchases; "In short" and "Your sources" name sync; the backup section says the device ID also makes the licence ID). The numbers are facts in legal-common.ts (`RETENTION_DAYS.sync`, `LICENCE_TERMS`, `RELAY_ROOM_LIMITS`), copies since that file imports nothing, each pinned in legal.test.ts to its constant (`SYNC_KEEP_DAYS`, `LICENCE_SEATS_MAX`, `SEAT_REMOVALS_MAX`/`_DAYS`, `RELAY_ROOM_TTL_MS`/`_IDLE_MS`), the trial's to config.json's `licence.trialDays`, the refund's to PLAN-2's "refundable within 14 days"; `FUNNEL_STEPS` pinned to the six steps the text names. French with `${NB}` in templates (no script needed: the file's own way). Longest section 601 characters (Spanish terms' last; it was 612). about-page.test.ts: page counts 10/13, the infringement page is terms 8, the support report privacy 8. Counsel's open points in omar-checklist §3. `LEGAL_UPDATED` 2026-12-07; `LEGAL_DRAFT` stays true.
      - [x] **85a2. The consent wording on the TV and the phone.** TV: `apps/tv/src/i18n/en.ts:117-127` (`onboarding.consentBody` says the device ID is for the backup only, but since step 72a it also makes the TV's licence ID (ADR-016 §A): say so; `consentTrial`, `telemetryNote` (now also the setup steps)) in en/ar/fr/es (`ar.ts`, `fr.ts`, `es.ts`); text-fit e2e for the onboarding screens (memory iptv-text-fit-check). Phone: `apps/web/src/phone/catalog.ts:376` (`buy.privacy`), `:434-447` (`home.privacy*`, `sub.privacy`) and their -fr/-es/-ar twins. Mark both as counsel's draft in omar-checklist §3.
        - **Done in leg 397** (PR #399, merge `3e8c854`): `onboarding.consentBody` says the ID also makes the TV's licence ID, `onboarding.telemetryNote` names "a few setup steps", in en/ar/fr/es; `consentTrial` already said it (unchanged). The phone's `buy.privacy`, `home.privacy*` and `sub.privacy` were checked against the new policy and left as they are. A new about-page test ties each language's consent words to the policy (the licence ID in the backup section, the setup steps' heading); the Arabic policy now says "معرّف ترخيصه" like the catalog. omar-checklist §3: the consent line's item lists both strings and asks whether the title ("Use this TV's ID for your backup?") should name the licence.
    - **The facts, gathered in leg 396 from the code** (write only these; anything else is a question for counsel in omar-checklist §3):
      - **Trial** (PLAN-2 §2 decisions 1-3; `config/config.json` `licence.trialDays` 42, `graceDays` 7): every TV gets the full app for 6 weeks from its first start, with a countdown from day 1. After it, watching needs a licence, while Settings, diagnostics, support and backup stay open. Where a store and country haven't approved payments, no countdown and no lock; switched on later, each TV there gets 6 weeks from that day (ADR-016 §C `from`). A TV that refused its device ID has no free trial (`onboarding.consentTrial`, counsel's item in omar-checklist §3).
      - **Licence** (`packages/protocol/src/licence.ts`: `LICENCE_PRODUCTS` pass, lifetime; `LICENCE_STORES` samsung, paymentwall): two one-time purchases, a 1-year pass and lifetime, priced per country by the stores; no auto-renew; when a pass ends the countdown shows again. Bought in the TV's store (Samsung Checkout; the LG through Paymentwall) or, where the config allows, on the website (Paymentwall, `buy.privacy`). Beta testers' vouchers give a lifetime licence (PLAN-2 decision 4).
      - **5 TVs and transfers** (`LICENCE_SEATS_MAX` 5, `SEAT_REMOVALS_MAX` 5 in `SEAT_REMOVALS_DAYS` 30; ADR-016 §B): a licence belongs to a Lablo code, so it covers every TV on that code, at most 5. Any TV on the code can remove any other; a transfer is a removal plus the new TV joining. At most 5 removals in any 30 days. Whoever has the code can use and remove the TVs: keep it private.
      - **Refunds** (PLAN-2 decision 2; runbook licence.md "Refunds"): within 14 days of a purchase. A Samsung purchase is refunded through a Samsung support ticket (no API); Paymentwall's (LG and the website) through Paymentwall, its refund reaching us by itself; then the licence stops counting (`refundedAt`). Write it as "ask the store you bought from, or write to us"; counsel's item "The refund policy" (omar-checklist §3) stays open.
      - **What the licence server keeps** (`apps/web/prisma/schema.prisma`: `Trial`, `Household`, `Seat`, `Licence`, `Voucher`, `WebOrder`): per TV, a hash of its licence ID and of its secret (derived from the backup's master, so the server can't link a licence to a backup or to the device ID, ADR-016 §A), the platform, the first day seen, the lock's day and country. Per Lablo code: an HMAC id, an auth hash, each TV's label (brand and model) sealed so only the code's TVs can read it, the removal times. Per licence: the kind, the end date, the store, a **hash** of the receipt or order, the refund's date. No name, email, card or address. **No deletion exists in the code** for these rows (a trial must not restart), and "a household's data deletion" is counsel's open item: write "kept while Lablo runs the licence service; write to us to ask about it" and leave the period to counsel.
      - **Sync across TVs** (ADR-018; `packages/protocol/src/sync-limits.ts`: `SYNC_SECTIONS`, `SYNC_KEEP_DAYS` 180): favourites, lineups, what you watched and recently, settings, parental settings, sources (logins included), viewers, encrypted on the TV with a key from the Lablo code, so the server can't read them; a code's copies with no push for 180 days are deleted. Each TV's own choices (language, telemetry, player) never sync. Optional: only TVs on a Lablo code sync.
      - **The phone remote's relay** (ADR-017; `packages/protocol/src/relay.ts`: `RELAY_ROOM_TTL_MS` 12 h, `RELAY_ROOM_IDLE_MS` 10 min): messages between the phone and the TV are encrypted end to end; the relay passes them on and stores nothing (rooms in memory, ended after 12 hours or 10 idle minutes). The phone keeps its seat key in the browser (`lablo.remote.seats`).
      - **Funnel telemetry** (`packages/protocol/src/telemetry-buckets.ts` `FUNNEL_STEPS`): each step once per install, with the random install number only: the first start, the first source, the first play, a return after 7 days, the trial's start, the lock. Kept 90 days like the other reports.
      - **Email updates:** already in the privacy text (step 83c); keep it.
      - **The terms' "free of charge"** (legal-en.ts:63 and its twins) goes.
  - [x] 85b. **The store pack.** Done in leg 398 (PR #400, merge `5f1c8f1`).
    - Listings in en and ar without "free": a paid app, the trial, 5 TVs. Since 84g also listing-fr.md and listing-es.md (already without "free"): add the paid lines to all four.
    - The Samsung submission's purchase slide, test card and vouchers, and the tester notes.
    - The LG form's paid-content fields.
    - The beta kit's licence voucher.
    - The screenshot plan for the new features.
    - **Done when:** standard done; `release:check` knows the new placeholders.
    - **Done in leg 398** (`a557038`; PR #400, merge `5f1c8f1`):
      - The four listings: "free" gone; the paid paragraph ("Six weeks to try it all" and its ar/fr/es twins: 6 weeks per TV, a 1-year pass or lifetime paid once, no renewal, up to 5 TVs on a Lablo code, refunds within 14 days). Only where the signed config locks Lablo; no price in any listing (`listing-en.md`, "The paid paragraph"). `test/store-listings.test.ts` pins the numbers to `LICENCE_TERMS` and refuses "free" and prices in the store copy.
      - Samsung: slide 14 (the Buy screen at the sandbox's price), the DPI products `LABLO_PASS_1Y`/`LABLO_LIFETIME`, the reviewers' vouchers and test buyer, two self-check rows. Tester notes: the licence walk (lock voucher, then lifetime voucher, then a sandbox purchase) and the consent's "Not now" (no trial, locked at once). LG: UX scenario step 13 and §3, the paid-content fields. Beta kit: each tester's lifetime voucher (en/ar invitation, Omar's checklist). Screenshots: shots 7–14 for phase 2's features, the Buy screen at the store's real price only.
      - `release:check`: the test server's account had to be filled in the repo while `test-server.md` says "in the form, not the repo". Now `STORE_PLACEHOLDERS` is only `<official domain>`; `FORM_ONLY_PLACEHOLDERS` (ten in samsung-tester-notes.md, the vouchers and test buyer among them) must stay placeholders, and a voucher-shaped code anywhere in `docs/store/` is refused.
      - Not done, for later: the listings still describe v1's features only (no line for the phone remote, profiles, prayer times, themes and the rest). A line per feature in four languages is a step of its own: 85d, added by leg 398.
  - [x] 85c. **The plans.** Done in leg 398 (PR #400, merge `5f1c8f1`). PLAN.md's "free" lines are marked as replaced by PLAN-2, and architecture.md gets "Built in" notes for phase 2.
    - **Done when:** the docs are merged.
    - **Done in leg 398** (`24fe6ee`; PR #400, merge `5f1c8f1`): PLAN.md: a note under the executive summary and each line that calls Lablo free marked "replaced by PLAN-2" (10 places). architecture.md: the Key decisions' Chromium 53 lines note step 61a's Chromium 68; a "Phase 2" bullet maps each feature to its steps and section; §7's post-launch table says which rows phase 2 built; the layout's "entitlements seam" says it was never built.
  - [x] 85d. **The listings' phase 2 features** Done in leg 399 (PR #401, merge `dcce68b`) (added by leg 398: the listings describe v1 only, while all 14 features ship in the first store build, PLAN-2 decision 8).
    - In `listing-en.md`'s long description, a line or a short paragraph each for: the phone remote, viewer profiles and the kids profile, start over and pause/rewind on live (where the provider has catch-up), the live preview, reminders and Follow my team (no team, league or broadcaster names), the prayer times and Ramadan pack, themes and the light theme, sync across TVs on a Lablo code, the connection speed check. Quote what the app does and its own words (the catalogs), as 85b did; keep the store's length limits in mind (recheck each form's at step 47).
    - The same lines in `listing-ar.md`, `listing-fr.md` (OQLF spaces) and `listing-es.md`, in the app's own words in each catalog. They join 84h's native review.
    - `samsung-submission.md`'s slide outline and `lg-submission.md`'s UX scenario: a slide or a step per feature a reviewer should see (the phone remote needs step 34's relay: say so).
    - **Done when:** the docs are merged; `test/store-listings.test.ts` and rights-names green.
    - **Done in leg 399** (`dca79f5`; PR #401, merge `dcce68b`):
      - **Samsung's limit decided the shape.** Its description field takes "up to 4000 characters" per language (Seller Office, "Entering application information", read 2026-12-07; LG's public guide gives no number, check its form at step 47). A paragraph per feature reached 5,369 characters in English and 6,627 in French, so every long description was rewritten tighter: v1's paragraphs merged, phase 2's features as bullet lines under "Live TV, movies and series". Now en 2,979, ar 2,766, fr 3,671, es 3,503, the lock's paragraphs and "Important" in.
      - **Each feature's place:** start over, pause and rewind in the guide's paragraph; the phone remote and the trusted helper phone in the phone's; bullets for the preview, My teams and reminders, prayer times and Ramadan, viewers and kids, themes and layouts, the connection speed; "Your TVs in sync" a paragraph right before the paid one, in or out with it (the Lablo code is in Settings > Licence, hidden where the lock is off: `licenceListed`). Keywords: prayer times in each language.
      - **The test** (`test/store-listings.test.ts`, 25 tests): a paragraph or bullet per English one in each listing, the sync then the paid paragraph last, 4,000 characters at most. Mutation 7/7 with the right assertion, a control.
      - **Reviewers:** Samsung slides 15-22 and slide 9's phase 2 rows; the tester notes' "What to try" per feature; LG's UX scenario steps 14-22. The phone remote needs step 34's relay live (nothing in the app hides its row), the speed row the config's `speedTest` file: `listing-en.md`'s "Phase 2's features and the length" says to cut a line whose service isn't live.
- [x] 86. **Regression and the release build.** 3 legs. **Done in legs 400-402** (86a PR #402, 86b PR #403, 86c PR #404 as `3927f07`). **The build-out is done:** next are the TV checks ("Then, in order" below).
  - [x] 86a. **Everything.** Done in leg 400 (PR #402, merge `36682fb`)
    - `pnpm verify`, every e2e spec, and the engines on Chromium 68.
    - Text fit in four languages.
    - A mutation sample over phase 2's logic.
    - The budget table.
    - **Done when:** all green; the table is in the row.
    - **Leg 400, run here (2026-12-07/08); CI: PR run 47944801124 green (8 passed, 3 skipped by the path filter); dispatch run 47936554259 green in all 11 jobs (web, relay with load:relay, media, engines; e2e 3/3 after one rerun of the XX:59 text-fit flake); main's ffmpeg packages run 47947675144 green.**
      - **Green on this PC:**
        - lint 26 s; typecheck 24 s;
        - unit 536 files (20,291 tests) 85 s;
        - `build:tv` 105 s, every bundle within its budget (the table is in the row);
        - `pnpm e2e` 433/433 in 15.6 min, which includes text-fit's eight runs (en-US, ar-SA, fr-CA, es-US, normal and large text, about 3.5 min each);
        - `verify:engines --self-test --engine chrome68`: all 44 runs as expected, the 31 seeded failures caught (10.6 min);
        - `verify:media` (fixtures; test:media 45; lab:media 2; e2e:media 35) in 8.7 min;
        - `test:web` 491; `build:web`.
      - **Not finished here:** `e2e:web` was stopped by Claude Code for low memory at 84 of 216 passed. Its other failures were all "Target crashed" and exit 0xC0000142 (a process that could not start). Per the rule it was not restarted. The PR's CI runs `e2e:web` (the web job: `packages/<pkg>/src/` changed). A `workflow_dispatch` run on the branch runs every job, so `test:relay` and `load:relay` too.
      - **Mutation sample** (`artifacts/mutate86a.py`, one group of the sampled modules' unit tests, about 3 s a mutant, a comment-only control): 33 mutants over sync's merge and apply, the licence's state and schedule, Ramadan, prayer times, the Hijri date, the relay's addresses and limits, the speed test, viewers, the phone's keys, start over, My teams' reminders, and themes. Each kill was checked against its assertion.
        - 31 killed on the first run.
        - `nameOf`'s cut moved one letter on survived, because the tests' long names repeated one letter. A distinct-letter name was added (`3f4b6b1`) and it is now killed.
        - The prayer guard `< 90` → `< 91` is equivalent: a probe with the guard loosened found no day at ±90.2-90.8 that gives times.
        - So 32 of 32 killable mutants were killed.
  - [x] 86b. **Start-up with everything in.** Done in leg 401 (PR #403, merge `6a13914`). Cold start to the last channel on the desktop (throttled), against step 41's numbers. Nothing new runs on the start path before the first frame.
    - **Done when:** standard done.
    - **CI:** the first run failed in two jobs. `e2e throttled` built no `dist/`, so `ci.yml` now runs `pnpm build:tv` in that job too (`db11c26`). `e2e 1/3` failed on a new flake candidate, `config-blocklist-play.spec.ts:161` (Arabic), which passed 9/9 locally. The second run was 11/11 green (47955730413). CI's spec line at 4x (measured 4.2x), medians in ms: bare first frame 467, resume 452; everything 472 and 457. The budget allows 634.
    - **Leg 401 (2026-12-08):** `e2e/start-throttled.spec.ts` (project `throttled`) and a new User Timing mark, `lablo:start-paint`.
      - **What already measured start-up:** the start's marks (`lablo:resume`, `lablo:resume-frame`, `lablo:live-ready`, step 20c1), whose order resume.spec.ts checks on the dev server, and the lab's S6 cold start (`pnpm lab:scale`). Neither ran the store build with phase 2's settings, so the spec is new.
      - **"The first frame" here is the start's first frame:** the frame `afterPaint` waits for, which config (30b2), extras (62b), the licence (72a) and the helpers (79b3b) already start after. The last channel's first frame is the TVs' (the placeholder streams never play on the desktop): step 41.
      - **The mark:** `lablo:start-paint`, the first `afterPaint` in `startWith`, so it runs before every task that waits for that frame. `pnpm tv marks` lists it on a TV too.
      - **The run:** the store webOS build from file://, onboarded by keys with the mock's M3U, a channel played. Then 5 cold starts per profile, in turn, each a new page throttled 4x before it navigates:
        - "bare": the source and the last channel;
        - "everything": phase 2's settings on top: prayer times (Makkah, every alert), the Hijri date, 5 reminders, two followed texts (one with "Remind me of all"), a favourites list, the contrast theme.
        - Each start logs every worker the page makes (with its first RPC calls) and every request, on the page's clock.
      - **The numbers** (this PC; 4x asked, 6.2-6.8x measured; medians of 5 starts; ms from navigation start; 3 clean runs):

        | Profile | DOMContentLoaded | Start's first frame | Last channel's stream opened | Live screen's categories |
        |---|---|---|---|---|
        | bare | 260-289 | 462-477 | 452-475 | 611-657 |
        | everything | 246-287 | 428-459 | 402-456 | 588-684 |

        - Everything in costs the start nothing measurable.
        - Step 41's thresholds are the TVs': cached cold start to usable ≤ 3 s (S6), and launch to the last channel's first frame ≤ 4 s (step 21: the LG passed at 1.9-2.3 s from navigation start; the Samsung's was 6.7 s after 39s4).
      - **Before the start's first frame only the query worker starts** (the profile, then the last channel's check). The resume itself (`lablo:resume`) comes 0-3 ms before the mark. After it, in order:
        1. the config worker;
        2. the extras worker (with "Remind me of all"'s guide scan when a followed text has it);
        3. the helpers' listener (a relay worker: `listen`, then `stopListening` with no trusted phone);
        4. the licence worker.

        No request to the API (127.0.0.1:3100) or the relay (8790) comes before the mark.
      - **The spec's checks:**
        - only the query worker before `lablo:start-paint`, and no API or relay request;
        - the theme, so the profile's settings reached the start;
        - everything in at most 1.25x + 50 ms of bare, on the paint's and the resume's medians (this PC's medians differed by up to 50 ms).
        - Mutants: the extras worker started before the paint fails the worker check. 300 ms of work on the start path with prayer times set fails the budget (773 against 627.5).
      - **Found for step 41 (not a failure here):** the resumed stream's request comes about 45 ms after `lablo:live-ready`, in both profiles: the query worker answers the live screen's reads before the stream's checks. The extras worker's scan, the helpers' listener and the licence worker start during that wait. On the desktop they cost nothing; step 41 checks on the Samsung whether they delay the first frame.
  - [x] 86c. **The release build.** Done in leg 402 (PR #404, merge `3927f07`; CI 9/9 with relay and media skipped by path, first run).
    - Version 1.1.0 (Omar's decision 9: v1 is the tag; this build is Lablo 1.1) and both packages.
    - `release:check` fails only on counsel's text, the fr/es catalog drafts (84h) and the domain. (Updated in leg 402: since 85b the test server's values are form-only placeholders that must stay, so they no longer fail.)
    - **Done when:** the packages are built and listed in the row.
    - **Leg 402:**
      - **The version:** `apps/tv/package.json` is `1.1.0`, the one source for both manifests and About. No test pinned the app's own version: the tests that say `0.1.0` pass it in as a sample, and the e2e specs read the file.
      - **The packages** (the store build, `pnpm build:tv` with the Tizen CLI on PATH and `TIZEN_SIGNING_PROFILE=lablo-dev`; budgets: main.js 480.9/500 KB on Tizen, 468.9 on webOS; settings.js 173.8/200):

        | Package | Bytes | SHA-256 | Inside |
        |---|---|---|---|
        | `dist/packages/com.lablo.iptv_1.1.0_all.ipk` | 936,108 | `0c5500ee582680c8de8ed76534c230ca6c0e7a42f3a2a34b7c86ffa48b981e30` | appinfo `com.lablo.iptv` 1.1.0 |
        | `dist/packages/Lablo.wgt` | 947,808 | `367220e6d93e64c65d76dbe58c31e1b632e646001271fe09a3a1953843a2549c` | config.xml 1.1.0, `LabloIPTV1.Lablo`; `author-signature.xml` and `signature1.xml` |

        - Signed with `lablo-dev`, the profile made for the test TV. A store submission signs with the publisher's certificate (Samsung Seller Office); `build:tv --release` refuses the draft legal text, so these are the plain store build's packages, not release-gated ones.
        - Packages are never committed (`.gitignore`, and the release check refuses a tracked `.ipk`/`.wgt`); expect a rebuild of this commit to hash differently (archive times; the `.wgt`'s signature).
      - **`release:check`:** 18 problems on `--no-build` (counsel 9, catalog drafts 6, `<official domain>` 3); the full run adds `build:tv --release` refused (19). Before this leg there were 22: four were the check's own hits on its test file and on the Samsung's hotspot address in two RELAY.md lines. The test now puts its samples together at run time and RELAY.md says "its old hotspot address" (the address stays in memory).
      - **Fixed:** the check looked for the `.ipk` and `Lablo.wgt` in `dist/tv`, but build:tv writes them to `dist/packages` (it had never got that far: the release build always refused the draft). It now reads `PACKAGES_DIR`, pinned to build-tv.ts's `DIST_PACKAGES` by a test, and counts the `.wgt` (no version in its name) only when this run wrote it.
      - The runbook's release checklist and Tizen section say what is true now (the catalog gate, form-only placeholders, the CLI at `C:\tizen-studio`).
