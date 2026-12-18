# Store listing: English

Used by both stores (LG Seller Lounge, Samsung Seller Office). Draft written in step 44; counsel and the native Arabic review (step 46) may change words. Facts in it come from `docs/PLAN.md` §4 and what the app does today; if a feature is cut, cut its line here too.

## Name
- **Store listing name:** Lablo Media Player on the GCC countries' pages (English and Arabic); Lablo IPTV Player everywhere else
- **Where a form takes one name for all countries:** Lablo Media Player
- **Title on the TV (app manifest):** Lablo

## Short description (max 80 characters)
> Play your own IPTV service on your TV. Set up with your phone.

## Tagline (one line, for banners)
> Your playlist. Your TV. Straight from your provider.

## Long description

**Lablo provides no content.** Lablo is a player. You add your own playlist (an M3U link or an Xtream login) from a service you have the right to watch, and Lablo plays it, in the formats your TV supports. There are no channels, no playlists and no subscriptions inside the app. Try all of Lablo for 6 weeks, once, then buy a licence.

**A real TV guide.** Lablo usually opens on the channel you watched last, and it is built for very large playlists. Browse up to seven days of programmes, as your provider lists them, and, where it offers catch-up, watch past ones, restart the programme on air, or pause and rewind live TV.

**Set up with your phone.** Scan the code on the screen and type your playlist on your phone, or on the TV. Your phone can also work as a remote and a keyboard, and a family helper, once allowed on the TV, can add a source and change favourites and some settings on a parent's TV from anywhere while Lablo is open.

**Made for Arabic, English, French and Spanish.** Choose Lablo's language, whatever the TV's. In Arabic the screen reads right to left and the remote follows.

**Live TV, movies and series.**
- One search across channels, movies and series, in Arabic and Latin script
- Named favourites lists; hide, rename or renumber channels
- Resume, "Continue watching" and next episode
- A preview of the highlighted channel beside the list
- My teams: programmes to come in your guide that match a team, a show or any words, with reminders while Lablo is open
- Prayer times for your city with a notice, pause or mute while Lablo is open, the Hijri date and Ramadan countdowns
- Profiles with their own favourites, and a kids profile that sees only what you allow
- Dark, light, high-contrast and black themes, compact lists and a channel grid
- Audio and subtitle choice where your TV supports it, subtitle files from your provider, picture size and a sleep timer
- A check that tells you if a problem is your provider or the app, and measures your connection's speed

**Private and safe.** No ads and no sign-up. Your playlist and login reach our servers only encrypted, and our servers cannot read them. If you allow it, an encrypted backup brings your sources, favourites and settings back after a reinstall; it is deleted after 180 days without an update. A PIN locks channels, and some groups start locked.

**Accessibility.** Larger text, captions, and the remote's arrow keys or its pointer.

**Your TVs in sync.** TVs on one Lablo code keep the same favourites, lists, channel changes and settings, sent encrypted. Logins and links go only if you choose.

**Six weeks to try it all.** Each TV can have the whole of Lablo for 6 weeks, once. The trial needs your OK to use the TV's ID, and the days left show on screen. To keep watching after that, buy a licence: a One licence for one TV or a Home licence for all your TVs, each paid once. A licence lets you use Lablo while we offer it for your TV; it isn't ownership. There is no subscription, and nothing renews by itself. A Home licence covers up to 5 of your TVs, joined with a Lablo code, no account needed. Refunds depend on your country: see the terms.

### Important
Lablo does not provide, sell, host or link to any channels, programmes, playlists or subscriptions, and it is not affiliated with any content provider. You are responsible for having the right to watch what you add. Support and notices: info@lablo.net

## The paid paragraph (step 85b)
- **Lablo is a paid app** (PLAN-2 §2, decisions 1–3): no listing calls it free, in any language. The paragraph "Six weeks to try it all" holds the facts, quoted from the app's Buy screen and the terms (sections 2–5; `LICENCE_TERMS` in `packages/protocol/src/legal-common.ts`): 6 weeks per TV (the signed config's `licence.trialDays`, 42), a One licence (one TV) or a Home licence (all your TVs, up to 5), each paid once with no renewal (decision 20, step 90b4), up to 5 TVs on a Lablo code, and that the refund depends on the country (`REFUND_RULES` in `packages/protocol/src/refunds.ts`). `test/store-listings.test.ts` pins these numbers in all four listings.
- **Only where the lock is on.** Put the paragraph in a store's description for a country only while the signed config locks Lablo there (a `lock: true` rule in `licence.rules`). Where the lock is off, leave it out: Lablo there has no countdown, and it locks only on a TV that hasn't reached our server for 42 days (PLAN-2 decision 3). That is every store and country until its payments are approved, and Samsung as a Public Seller if Samsung's answer to ticket question 1 (`Lablo-docs/store/payments-questions.md`) says Checkout needs Partner status. When the lock comes on later, add the paragraph when the config's rule changes.
- **The first paragraph's last sentence goes with it** (step 96z): "Try all of Lablo for 6 weeks, once, then buy a licence." tells a buyer before installing that the app is paid after a trial. Where the lock is off, take it out too, in each language. The test pins its weeks.
- **"Your TVs in sync" goes with it** (step 85d). Sync needs a Lablo code, and the code lives in Settings › Licence, which the app hides where the lock is off (`licenceListed` in `apps/tv/src/settings/settings-state.ts`). So the sync paragraph sits right before the paid one, and the two go in or come out together. The test pins that order in all four listings.
- **No price in any listing.** Each store shows its own price per country (Samsung's DPI portal, Paymentwall's dashboard; Omar sets them, omar-checklist). A price in the text would be wrong in every other country.
- **The forms' paid fields** are in `samsung-submission.md` §2 and `lg-submission.md` §3; the reviewers' vouchers in `samsung-tester-notes.md`.

## Phase 2's features and the length (step 85d)
- **Every feature of the first store build has a line** (PLAN-2 decision 8: all of phase 2 ships in it): start over, pause and rewind (the guide's paragraph); the phone remote and the family helpers (the phone's paragraph); the preview, My teams and reminders, prayer times and Ramadan, profiles and the kids profile, themes and layouts, and the connection speed (bullets); sync (its own paragraph, with the paid one). The words are the app's own (the catalogs: `player.startOver`, `playerSettings.preview`, `follows.*`, `prayer.*`, `ramadan.*`, `viewers.*`, `appearance.*`, `connection.speed.*`, `licence.sync`, `remote.*`, `settings.helpers`). No team, league or broadcaster name, in any language.
- **4,000 characters at most.** Samsung's description field takes "up to 4000 characters" per language (Seller Office, "Entering application information", read 2026-12-07). LG's form gives no number in its public guide: check it at step 47. Counted as the form gets it (no `**` marks, the "Important" note included, the lock's two paragraphs in), French runs longest, a few characters under 4,000 since the licence sentence and the backup's end went in (legal run, store step), and `test/store-listings.test.ts` fails a listing over 4,000: a native reviewer's change there must not make it longer.
- **Samsung's form gets the Voice Guide; LG's only once it is heard on an LG.** LG's manifest asks for Audio Guidance (`accessibility.supportsAudioGuidance` in `platforms/webos/appinfo.json`, which the build checks), but nobody has heard it read our screens on an LG yet (`docs/runbooks/tv-session.md`). Until then LG's form leaves the words out. In the accessibility paragraph, after the captions, add for Samsung only: "a Voice Guide where the TV supports it,", «ومرشد صوتي حيث يدعمه التلفاز،», « guide vocal si la télé le permet, », "guía de voz donde el televisor lo admita,". No maker's own name for a remote in either form.
- **Paste without the Markdown.** The forms take plain text: drop the `**` marks, keep the line breaks and the "- " bullets.
- **What must be live before submission** (step 34): the phone remote and the family helpers need the relay at the build's `__RELAY_BASE__` (nothing in the app hides the "Phone remote" row); the speed line needs the signed config's `speedTest` file (the row shows only when the config names one); sync needs the licence server. A reviewer who can't test a feature fails the app (Samsung), so if one of these isn't live, cut its line before submitting.

## Keywords (LG and Samsung search tags)
player, playlist, m3u, tv guide, epg, arabic, live tv, movies, series, favourites, prayer times

Do NOT use: any broadcaster, league or provider name; "free" (Lablo is paid); "free channels"; "unlimited"; "codes"; "reseller".

## Category
Video / Entertainment (the store's player category). Not "News", not "Sports".

## Age rating
Answer the stores' questionnaires as **a general-purpose player with no content of its own**, user-supplied content, and a PIN-based parental lock. Do not claim a rating higher or lower than the questionnaire gives. Record the rating the store assigns in RELAY.md's progress row at step 47.

## What's new (first release)
> Use your phone as a remote. Prayer times for your city. A kids profile.

## Links to give the store
- Privacy policy: `https://lablo.net/privacy` (apps/web serves `/privacy` and `/terms` from `packages/protocol/src/legal.ts`; lablo.net is the official domain since step 34, decision 17)
- Terms of service: `https://lablo.net/terms`
- Support: info@lablo.net
- **Blocked until counsel's text is in** (`LEGAL_DRAFT` false): do not submit with the draft mark on the pages.
