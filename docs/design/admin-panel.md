# Lablo admin panel: RELAY step 94 (answers step 93), decision 21

Omar answered RELAY step 93 with option 2 on 2026-12-11, in his side session iptv-8f, and approved this plan there. It was relayed to leg 476, which checked his answers and the approval in that session's transcript and copied the plan here. This file is the spec the step 94 legs build from.

## Context

Lablo has no admin panel. Operator work today is:
- **The `pnpm licence` CLI.** Production access needs a pasted `DATABASE_URL`, and the CLI keeps no log.
- **`pnpm sign-config`, signed offline.** Every change is a commit plus a deploy.
- **SQL typed by hand.**
- **Vendor dashboards.**
- **Website prices** in one env value.

RELAY step 93 (relay branch, `RELAY.md:5994`) is Omar's "ask me again about a web admin panel". On 2026-12-11, in this side session, he answered it: build one, powerful and very secure. That is option 2: plan it as the next step, with a plan review.

The plan below was reviewed by `plan-reviewer` against the relay branch's code (`relay/iptv-20261101-214120`, ahead of `main`), and all 12 findings are fixed here. Paths are the relay branch's.

## Decisions (Omar, 2026-12-11)

1. Only Omar uses it.
2. Its own app on `joudy.lablo.net`.
3. **TV orders are sent only from Omar's PC** (option A, chosen after the comparison of A, B and the middle option). The orders are the signed config's 10 kinds: messages, forced update, stop playlists, stop playback, close app, website blocks, trial and payment, the buy QR per country, playback tuning, usage-report share.
   - The panel prepares a draft from any device and saves it.
   - On his PC: open the draft, Download, `pnpm sign-config sign --in <file> --days 365`, Upload. It goes live with no deploy.
   - Renewal: once a year the same way, or when the panel's 30-day warning fires.
   - The signing seed stays offline, in his password manager and on paper. The panel never holds it.
   - Everything else in the panel (codes, prices, customers, blocking a TV, freezing a code, refunds, reports) works from any device.
4. The first version covers support desk, sales and trials, app health and control room, plus extras. It must also:
   - generate activation codes and track them;
   - track licences;
   - change a price once and have it reach everywhere relevant;
   - have very strong login;
   - see each TV with its code, block TVs, and detect sharing or over-use.
5. **TV ID only**, no MAC addresses. Omar chose this after the comparison.
6. **Login:** passkey, an authenticator app as backup, and paper recovery codes.
7. **Country:** each TV's latest country, every country it has connected from, and a VPN indication.
8. **Generated codes are readable in the panel.** They are encrypted, and only the admin app can open them.
9. The privacy statement and earlier decisions may change where this needs it. Each change goes through the legal release gate and counsel's open review.
10. **The panel's address is `joudy.lablo.net`**, not `admin.lablo.net`.

**Engineering defaults, which Omar can overrule:**
- Reports use Cairo time, with the week starting Sunday; both can be changed in the panel's settings.
- Step 94 starts after the last relay-buildable step that step 93 waited for (90b4, 90b5, 90c1, 90c2, 90e, 88).

## Limits that stay

- **The Lablo code never reaches the server.** It keys the household's encrypted sync data (ADR-016 §B, ADR-018). The panel shows the household, its TVs and its licences, never the code.
- **What people watch is never visible.** No URLs, hosts, names or logins (ADR-005).
- **Samsung and LG prices** are set in their portals and read live by the TVs. The panel guides those changes; it can't make them.
- **A block has a limit.** A blocked TV that reinstalls and refuses its device ID becomes a new TV:
  - where the trial lock is on, that new TV has no free trial;
  - where the lock is off, every TV is free anyway, which is every country today (`config/config.json` has no `licence.rules`).
  - Blocking matters most against shared paid codes. There the stronger tools are freezing the household and removing seats.

## Architecture

- **`apps/admin`:** a new Next 16 app in its own Vercel project, on the same Vercel plan as the site.
  - It reuses the licence logic through one declared entry into `apps/web` (the CLI's `licence-admin.ts` and the server modules it imports).
  - It gets a new `admin` boundary element, allowed only that entry plus `protocol` and `crypto`. `test/lint-boundaries.test.ts` proves it.
  - `apps/web/admin/` stays outside `src/`, so no public route imports it.
- **Admin env:**
  - the `lablo_admin` database login, the mail secret and Resend key, the codes' private key, the TOTP encryption key, its auth secrets and ntfy;
  - never Paymentwall's keys, `LABLO_LICENCE_KEY` or the config seed.
- **The panel's own tables live in a separate database** (a second small Neon database or project):
  - passkeys, TOTP, recovery codes, sessions and the audit log;
  - only the admin app has its login;
  - reason (review finding 4): in a shared database, anyone holding the public site's database password could insert a passkey row; that password lives on more machines and services than the admin app's.
  - The main database is reached through the `lablo_admin` role:
    - read on everything;
    - write only on the columns that actions change;
    - created `NOLOGIN` inside a migration so CI and local databases match;
    - Omar sets its password in production by hand (his word).
- **Login layers:**
  1. **Cloudflare Access** on `joudy.lablo.net`. The app checks the Access JWT, so the bare `*.vercel.app` address is refused.
     - Assumption checked first in 94a: the lablo.net zone is on Cloudflare. DNS and Access are Omar's.
  2. **Passkey** (`@simplewebauthn/server`, pure JS): Omar's phone plus a spare key.
     - **Backup: TOTP.**
       - Its secret is encrypted with AES-GCM.
       - A code can't be used twice.
       - 5 failures lock the codes (the recovery codes too) until a passkey login, and ntfy alerts him. A try is counted before its code is looked at, so codes sent together share the same five (98e2).
     - **10 single-use recovery codes.**
     - **Setup:** the first factors are enrolled with a one-time setup token, which is then deleted. Adding a factor later needs an existing one.
  3. **Step-up:** every write and every code reveal needs a fresh passkey tap or TOTP code (within 5 minutes). That is Omar's "word" for the write.
- **Sessions:** stored hashed; httpOnly, Secure, SameSite=Strict; 8 hours absolute, 30 minutes idle; "sign out everywhere".
- **Hardening:**
  - an Origin check on every POST;
  - a strict CSP;
  - `frame-ancestors 'none'`;
  - login rate limits;
  - ntfy alerts on every login, failure and new factor.
- **Audit:** every write and reveal records who, what, before and after, a reason and when. The admin role can't edit or delete audit rows.
- **One live config for the TVs and the licence server** (finding 1). Today `licence-setup.ts:23,133` and `licence.ts:454` read the config file bundled at build time.
  - A new `liveConfig()` serves the newest `ConfigRelease`, cached about 60 seconds, with the bundled file as fallback.
  - Both `/v1/config` and the licence server's policy use it.
  - An upload whose `tokenKeys` leave out the server's `LABLO_LICENCE_KEY` public key is refused, because the TVs would then reject every token.
- **Crons:** Vercel Hobby runs crons once a day.
  - Event alerts (sale, refund, abuse) fire when the event happens.
  - The daily job builds digests and aggregates.
  - A down-site alert needs an outside uptime monitor (Omar's optional setup).
- **Claude never operates the panel against production.**

## Features

### 1. Home and alerts
- **Health, cron and quotas:** health, the last cron run, Resend's quota.
- **Countdowns:** the config signature (2027-06-07) and the token keys.
- **Today vs. yesterday:** trials, sales, refunds, crashes.
- **Red list:**
  - failing code mails;
  - "order paid twice";
  - Samsung licences refunded on the desk, still to cancel in Samsung's portal (a sale Samsung cancelled ends by itself, step 98c3);
  - upgrades with no One;
  - unapplied Samsung payments from blocked TVs;
  - abuse flags.
- **ntfy alerts and a weekly digest.**

### 2. Find and support desk
- **One search box:** TV ID, order id, invoice or ref (hashed), voucher code (hashed), buyer email, support code. A Lablo code typed here is hashed in the browser.
- **Household page:**
  - TVs with TV ID, platform, version, added, last seen, countries and VPN signs;
  - licences and what counts now;
  - removals;
  - sync usage;
  - buyer emails;
  - a timeline.
- **Actions** (row preview, step-up, audit):
  - refund;
  - reissue (re-seals the admin copy of the new code: `reissue.ts:107`, finding 8);
  - resend the code mail;
  - remove seats;
  - reset removals;
  - block or unblock a TV;
  - freeze or unfreeze a household;
  - close a voucher.
- **Support-report viewer.** Reply templates in en/ar/fr/es.

### 3. TVs, countries, blocking and abuse
- **TV ID:** a short form of `Trial.tvIdHash`, e.g. `7KQ-4M2-X9P`. The TV shows it on its licence and About screens (store release).
- **Countries:** `Trial.country` (latest) and `TvCountry` (TV, country, first seen, last seen, number of checks), both from the geo header at each check.
  - Write load: one upsert per TV per 12-hour check. It is measured in 94c against the check route's latency, and grouped by day if needed. Measured in 94c2: about 2.5 ms per check (one statement with the `Trial` update and a 365-day retention delete), so it stays per check.
- **VPN signs:**
  1. **The TV's own store country differs from its connection's country.**
     - Samsung only at first: both adapters set `country` to null today (`platform-tizen/src/index.ts:116`, `platform-webos/src/index.ts:128`).
     - Samsung's store country is read from the TV for Checkout.
     - LG: the "LG Services country", by a luna settings call under `settings.query`, which the app already declares (tried on the LG on 2026-12-16; in `platform-webos` since step 99c). An LG on an older build sends none, and has signs 2 and 3 only.
  2. **A VPN or data-centre network:**
     - checked against a list of network ranges bundled with the server;
     - only the yes/no is kept, never the address;
     - no outbound call;
     - the list's source and licence, and a refresh script, are chosen in 94c.
  3. **Country hopping** (more than N countries in 30 days).
- **Block a TV** (finding 2): the check answers **`locked` with `blocked: true`**.
  - TVs already installed read `locked` and lock. Their schema drops the unknown key, and a `locked` token stays locked after the offline grace (`licence-state.ts:143`).
  - New builds show a "blocked" screen with no Buy.
  - The server refuses redeem, join, household create, payment start and purchase for a blocked TV before any write (finding 3).
  - A Samsung invoice paid on an old build and then refused lands on the red list for a refund.
- **Freeze a household:** all its TVs get the same answer and the same refusals. Sync stops too, for them and for a blocked TV (403 `blocked`, step 98e1): what the household keeps on the server stays, and each TV syncs on once it is unfrozen.
- **Abuse watch.** The honest app can't go over a licence: a One covers 1 TV, Home 5 seats, and 5 removals per 30 days. So the panel watches for sharing and leaks (a household's and a TV's flag only while it holds a licence that counts, its own or its household's, since step 98c1):
  - households at the removal cap, or whose TVs keep changing;
  - joins refused because the seats are full (`Household.refusedJoins`);
  - redeem tries on a code already used (`Voucher.failedTries`);
  - a batch redeemed unusually fast;
  - one household's TVs in several countries or behind VPNs;
  - one TV trying many codes.
  - Each flag shows its evidence, with block, freeze and close buttons.

### 4. Activation codes
- **Batches:** kind (`one`, `home`, `pass`, `lock`), count, uses per code, name, purpose, notes, an optional redeem-by date (the redeem route refuses later tries).
- **Readable codes:**
  - each new code is sealed (X25519 sealed box, `@lablo/crypto`) to the admin public key, as `Voucher.sealedCode` plus `sealKeyId`;
  - website orders seal theirs when the order is made (`WebOrder.adminSealedCode`), and reissue re-seals;
  - only `apps/admin` holds the private key, so the public site can seal but never open;
  - a reveal needs step-up and writes an audit row;
  - codes made before this stay hash-only.
- **If the admin key is lost or rotated:**
  - old codes still redeem, since redemption uses the hash;
  - only their reveal is gone;
  - a rotation re-seals unused codes with the old key while it is still at hand.
- **Tracking:** per batch and per code: unused, redeemed (when, which household, which TV ID), refunded or closed, failed tries.
- **CSV and printable cards (en/ar).** A store reviewer kit (`lock` plus `home`). Close a batch or a code.

### 5. Licences
- **No subscriptions:** One and Home are paid once; only the old `pass` ends.
- **Every licence:** kind, store, household, covered TV, dates, refunded, and the household's active TVs (seen in the last 14 days).
- **Totals:** active licences and TVs; TVs in trial, locked, blocked; frozen households.
- **Filters:** store, kind, platform, country, state.

### 6. One price book
- **`PriceBook`:** product × channel (website, LG via Paymentwall, Samsung) × country (`*` default) → currency, amount, valid from and to, plus each country's rule flags. These are step 90e's `lock` and the QR-only rule in `sale.ts:155` (finding 7), taken in their final form once 90e merges.
- **Website and the TV's phone QR:**
  - `sale.ts` reads the price book through a 60-second cache, replacing the process-lifetime cache at `sale.ts:209`;
  - the home page's "with prices" switch (`home-words.ts:48`) reads it too;
  - the book is seeded from `LABLO_WEB_PRICES`, and the env stays as a fallback for one release;
  - scheduled country price tests.
- **LG and Samsung:**
  - target prices per country;
  - a portal checklist with links, ticked off when done;
  - the three channels side by side;
  - a warning about a Samsung change within 3 months (the pricing study's limit, whose source 94e checks).
- **Paymentwall minimums:** `PAYMENTWALL_FLOOR_USD` moves into the book. A minimum above the lowest LG price is refused.
- **Optional TV event:** "the store showed this price", which confirms a portal change reached the TVs.

### 7. Sales and trials
- **Sales** by period, product, store and country; refund and chargeback rate (alarm above 6%); trial to purchase; orders and gifts; TVs per code.
- **Purchase amounts and currencies stored:** website orders at order time, Paymentwall's `REVENUE_PAYMENT` (USD), Samsung's invoice price.
- **Purchase country:**
  - the geo country for the website, and the store's country for Samsung (step 98c2);
  - for LG and a TV's QR, the paying TV's country through `PaymentStart`, because Paymentwall's notice names no country (`paymentwall.ts:106`).
- **VAT export.**

### 8. App health (totals only)
- Active TVs and version adoption: `Trial.lastCheckAt`/`lastAppVersion` for all TVs, telemetry for TVs that agreed.
- Funnel, playback, crashes by signature, capabilities, guide matching, pairing outcomes (daily counters).
- `DailyStat` aggregates are kept beyond telemetry's 90 days, with no install ids.

### 9. Control room
- **Forms:** announcements, forced update, the three emergency switches, blocklist, trial, grace, lock, website QR, tuning, sampling.
- **Impact preview:** "about N TVs match".
- **Publishing:**
  1. The draft is saved, from any device. On the PC: diff, then download it.
  2. Omar runs `pnpm sign-config sign --in draft.json --days 365` (a new `--in` mode) on his PC.
  3. He uploads the signed file.
  4. The server checks:
     - the production keys only, never the dev key;
     - the schema;
     - that it is newer than the live config;
     - that `tokenKeys` include the server's key.
  5. It stores a `ConfigRelease`; `liveConfig()` serves it to the TVs and the licence server.
- **Rollback** is a new signed doc with the old content, because TVs refuse older ones. The panel prepares it.
- **Takedown register:** the host, requester, reference, date, action and linked rule.
  - It is an operator record. Its host column gets an explicit, explained entry in the column-name scan's allow-list.
- **Expiry warning** 30 days ahead.

### 10. Compliance
- **Forget an email.**
- **Erase a household** (finding 11), in this order:
  1. its R2 sync blobs;
  2. `SyncSlot`, household `BuyerMail` and `BuyerReminder` rows;
  3. licences;
  4. seats;
  5. the household.

  Everything except the blob deletion runs in one transaction; `Trial` stays. A receipt is produced.
- **"What do you hold about this email".** Retention proof. VAT export.

### 11. Mail
- Quota, failing mails with retry, reminders due, subscribers, a batched announcement within the free cap.

### 12. More
- **Release tracker:** versions, store submission status, adoption, crash rate, "set minimum version".
- **Website notice banner** (4 languages).
- **Settings:** switches, whether each secret is present (never values), time zone and week start.
- **Links hub.**
- **Security page:** factors, recovery codes left, sessions, login history.

## New data (each production migration is Omar's word)

| Where | Tables / columns |
|---|---|
| Admin database | `AdminPasskey`, `AdminTotp`, `AdminRecovery`, `AdminSession`, `AdminAudit` |
| Main: TVs | `Trial.blockedAt`, `lastCheckAt`, `lastAppVersion`, `country`, `storeCountry`, `vpnSeenAt`; `TvCountry`; `Household.frozenAt`, `refusedJoins` (+ reasons) |
| Main: codes | `VoucherBatch`; `Voucher.batchId`, `index`, `redeemBy`, `failedTries`, `sealedCode`, `sealKeyId`; `WebOrder.adminSealedCode` |
| Main: money | amount, currency and USD on `Licence`/`WebOrder`; `PriceBook`, `PortalTask`, `PaymentIssue` |
| Main: config and ops | `ConfigRelease`, `Takedown`, `DailyStat`, `SiteNotice` |
| Main: role | `lablo_admin` (NOLOGIN, grants) |

**Migration safety** (finding 5):
- each migration is first tried in a rolled-back transaction against a Neon branch of production, with row counts;
- it is written with its down-SQL;
- it is applied before the merge whose code needs it;
- it is checked by a schema query afterwards.

## TV-side changes (each ships in a store release)

- The TV ID on the licence and About screens.
- The licence check sends the TV's own store country.
- A "blocked" screen for `blocked: true`.
- Notices in French and Spanish.
- Optional:
  - the store-price event;
  - real `flags` for staged rollouts;
  - a "what's new" card.

## Legal text (decision 9)

Through `legal-*.ts` and the release gate; the lines go to counsel's open review:
- the TV ID;
- latest country and country history;
- the VPN-network check (no address kept);
- the TV's store country;
- blocking and freezing;
- purchase amounts;
- generated codes kept encrypted.

## Build order (step 94, after the steps 93 waits for)

| Group | Content | Rough legs |
|---|---|---|
| 94a | `apps/admin` base, boundary, Access JWT, admin database, passkey + TOTP + recovery codes, sessions, step-up, audit, `lablo_admin` role migration, CI `admin` job added to `gate`, deploy | 5–6 |
| 94b | Search, household page, support-report viewer, CLI actions ported (reissue re-seals), erase and data requests | 3–4 |
| 94c | TV ID, countries and `TvCountry` (write-load check), VPN signs and the range list, block and freeze (server refusals, `locked` + `blocked`, the TV screen), abuse counters and watch list, legal text | 5–6 |
| 94d | Voucher batches, sealed codes and reveal, key id and rotation, tracking, CSV and cards, redeem-by | 3 |
| 94e | Price book, website and home page from it, 90e's rules, price tests, minimums, portal checklist, purchase amounts and country | 3–4 |
| 94f | `liveConfig()`, home, sales and trials, app health, `DailyStat`, licences page, alerts, digest | 3–4 |
| 94g | Control room: forms, diff, `sign --in`, upload checks, `ConfigRelease`, takedowns, rollback, expiry | 3–4 |
| 94h | Notices in fr/es, release tracker, banner, settings and links, optional TV items | 2–3 |

The CLI stays until the panel covers every command.

## Omar's actions

- Vercel project and env for `apps/admin`.
- DNS record and Cloudflare Access app.
- The admin database.
- The `lablo_admin` password.
- Enrol his passkeys and the authenticator app; print the recovery codes.
- His word on each production migration.
- Signing each config release.
- Optional: an uptime monitor.

## Verification

**Per group:** the project's definition of done:
- `pnpm verify`, `pnpm verify:web`, the admin app's unit tests and e2e;
- `test/rights-names.test.ts` after `git add`;
- the legal release gate when legal text changes;
- text-fit in en/ar/fr/es at Larger text for each new TV screen (TV ID, blocked);
- `pnpm verify:engines --self-test` when TV CSS changes;
- PR, CI, merge, migration check, live check;
- a "press these keys" list for the TV screens.

**Required tests,** each able to fail on today's code:
- **Login:**
  - no Access JWT → 403;
  - no session → login page;
  - a write without fresh step-up is refused;
  - a cross-origin POST is refused;
  - a reused TOTP code is refused;
  - lockout after 5 failures;
  - a recovery code works once;
  - the public site's database login can't reach the admin tables (they live elsewhere).
- **Every write and reveal:** the preview count, the database change and the audit row. A Postgres test shows `lablo_admin` can't update or delete the audit.
- **Block and freeze:**
  - the check answers `locked` + `blocked` and an old build locks (built bundle e2e);
  - after the token and the grace pass it stays locked;
  - redeem, join, create, payment start and purchase are refused before any write;
  - unblocking restores the TV.
- **Live config:** a release that turns the lock on changes what the licence check answers (`exempt` → `trial`); an upload without the server's token key, with a bad or dev-key signature, or older than the live one is refused.
- **No address stored** (finding 9): a check from a TEST-NET address (`192.0.2.x`), then every text value in every table is scanned for it. The column-name scan's allow-list is pinned.
- **Sealed codes:**
  - only the admin key opens them;
  - a reissue re-seals;
  - a reveal without step-up is refused.
- **Price book:**
  - a change reaches `/buy`, the home page's switch and the QR's widget amount within the cache time;
  - a minimum above the lowest LG price is refused;
  - 90e's lock and the QR-only rule still hold.
- **Erase:** with sync slots and a household buyer email present it succeeds, and the R2 blobs are gone.
- **Mutation lists** for the auth, step-up, block and refusal guards, written before the run.

## Assumptions to check in the legs

- **94a:** the lablo.net zone is on Cloudflare; how roles are set up in production Neon.
- **94c:** the LG region call and its ACG group; a VPN range list whose licence allows bundling.
- **94e:** the source of the Samsung 3-month rule.
