# ADR-016: The licence: a trial per TV, a signed token, a household of 5 TVs, and the store hosts the server may call

- **Status:** Accepted. Built on Omar's phase 2 decisions 1–4 and 7 (2026-11-28, docs/PLAN-2.md §2).
- **Date:** 2026-11-30 (relay step 70a)
- **Amends:** [ADR-005](ADR-005-servers-never-touch-provider-urls.md)'s list of what the backend handles, and its rule against outbound calls: the backend now also runs the licence service, and it may call fixed store hosts.
- **Implemented in:**
  - `packages/protocol/src/licence.ts`: the requests and the token;
  - `packages/protocol/src/config.ts`: the config's `licence` policy;
  - `packages/protocol/src/rules.ts`: the rule matching that the TV and the server share;
  - `tools/sign-config`: the policy's checks;
  - `packages/crypto/src/licence.ts` (step 70b): the TV's keys (`licenceKeys`) and the token's signature (`signLicenceToken`, `verifyLicenceToken`), with shared vectors in `packages/crypto/test/vectors.json`;
  - `packages/crypto/src/household.ts` (step 70c): the Lablo code's keys, the sealed seat label and the `link` envelope, with shared vectors;
  - `apps/web/prisma/schema.prisma` and its migration `licence_tables` (step 71a): the server's five tables (§G);
  - `apps/web/src/server/licence.ts` and `licence-setup.ts` (step 71b1): the check, the token, the signing key and the policy (§D's "Built in step 71b1");
  - `apps/web/src/server/licence.ts` (step 71b2): redeem, the household and its seats (§F's "Built in step 71b2");
  - `apps/web/src/server/licence.ts`'s `purchaseLicence` and `apps/web/src/server/stores/` (step 71c1): the purchase, Samsung's DPI client and passes that stack (§F's and §G's "Built in step 71c1");
  - `apps/web/src/server/licence.ts`'s `paymentwallPingback` and `apps/web/src/server/stores/paymentwall.ts` (step 71c2): Paymentwall's pingback (§F's and §G's "Built in step 71c2");
  - `apps/web/admin/` (step 71d): the admin CLI `pnpm licence`, and the `lock` voucher in `licence.ts` (§F's "Built in step 71d"; docs/runbooks/licence.md).
  - `apps/web/src/server/sale.ts`, the `WebOrder` table and the order branch of `paymentwallPingback` (step 78w2): the website's sale of a code (§F's and §G's "Built in step 78w2").
  - `packages/data/src/licence-service.ts`, `licence-state.ts` and `licence.worker.ts`, `apps/tv/src/licence/licence-schedule.ts` (step 72a): the TV's licence key, the check, the token, the clock and main's state signal (§A "Decided in step 72a", §E "Built in step 72a").
  - `apps/tv/src/licence/licence-chip.ts`, `licence/screens/` (licence.js) and `lazy/licence-file.ts` (step 72b): the countdown and the Licence page (§E's "Built in step 72b");
  - `apps/tv/src/licence/licence-lock.ts` and licence.js's lock card (step 72c): the lock (§E's "Built in step 72c").
  - `e2e/licence-time.spec.ts`, `e2e/licence-voucher-api.spec.ts` and the schedule's clock-jump watch (step 72d): the tests over time (§E's "Built in step 72d").
- **Built later:** the Lablo code's screens (73), purchase on the TV (74–76).

## Context
- **Omar's decisions (PLAN-2 §2):**
  - Lablo is paid, with no free tier. Every TV gets the full app for 6 weeks from its own install, with a countdown from day 1. Then the app locks, but Settings, Check the connection, Send a report, Help, Backup, About and Licence stay open.
  - One licence covers 5 TVs. It is transferable and can be refunded within 14 days. There are two one-time products, priced per country: a 1-year pass and lifetime.
  - Purchase is in the launch build. The signed config switches the lock per store and country. Where it comes on late, the TVs there get 6 weeks from that day.
  - Closed-beta testers get a free lifetime licence (vouchers).
  - "These TVs are mine" is a Lablo code, with no email.
- **ADR-005:** our servers never fetch a provider URL, and hold nothing that identifies a user's provider. **ADR-006:** pairing and backup are end to end. The backup's `master` comes from the device ID, or from a random backup code when the user said "Not now". The server keeps only the hash of the write token, and the first writer claims it.
- **What the stores' pages say** (read 2026-11-30; PLAN-2 §4 has the rest):
  - **Samsung Checkout:**
    - The seller's server calls `strUrlDPI = "https://checkoutapi.samsungcheckout.com/openapi"`, at `/invoice/verify` and `/invoice/apply`, with the DPI security key: "Do not expose this key."
    - The TV's Billing API chooses `"DEV"` ("Staging server") or `"PRD"` ("Operating server"). No page names a staging host for the server's calls.
    - Sources: [implementing the purchase process](https://developer.samsung.com/smarttv/develop/guides/samsung-checkout/implementing-the-purchase-process.html), [Billing API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/billing-api.html).
  - **Paymentwall:**
    - Paymentwall calls the merchant. Its pingback carries `uid` ("The value of parameter "uid" from Widget call"), `goodsid`, `type`, `ref` and a signature.
    - Type 0 means "When product is purchased". Type 2 means "When user initiates a chargeback, requests a refund, or is implicated in fraudulent activity".
    - The merchant answers `OK`; any other answer is resent "within 30 minutes".
    - Pingbacks come from "216.127.71.0/24".
    - The signature is MD5 (version 2) or SHA-256 (version 3) over the sorted parameters followed by the secret key.
    - Sources: [pingbacks](https://docs.paymentwall.com/reference/pingback-home), [signature calculation](https://docs.paymentwall.com/reference/signature-calculation).
    - The hosted form and its QR code load from Paymentwall (`api.paymentwall.com`), and its widget call is signed with the project's secret key ([Smart TV SDK](https://docs.paymentwall.com/integration/sdks/smart_tv), [digital goods](https://docs.paymentwall.com/integration/widget/digital-goods)).
    - **Amended in step 75a1 (Omar, 2026-12-01: "2"):** the LG pays in Paymentwall's own TV screens, its Smart TV SDK (`pwsmart.1.4.js`, loaded from `api.paymentwall.com`). The signed widget call needs the buyer's email ("_required_" in the docs), against decision 7; the SDK takes none. Its session is opened with the public project key only, and it sends the price from the TV unsigned, so the pingback must say what was paid (§G, "Built in step 75a1").

## Decision

### A. Who a TV is (step 70b builds the keys and their test vectors)
```
licenceKey = HMAC-SHA256(master, "licence")        master: ADR-006's backup master
tvId       = b64url(HMAC-SHA256(licenceKey, "id"))
secret     = b64url(HMAC-SHA256(licenceKey, "secret"))
```
- Every licence request carries `tvId` and `secret`.
- The server keeps `tokenHash(tvId)` and `tokenHash(secret)` (b64url SHA-256). The first TV to send a `tvId` claims it, as with the backup's write token. A later request with another secret is refused.
- The server never sees the device ID, the backup's `lookupId` or its write token. It can't link a licence to a backup.
- A TV that refused the device ID has a random licence seed of its own (step 72a, below; step 70a had the backup code's master). A reinstall starts a new trial there. Counsel reviews the consent wording that says so.
- **Built in step 70b** (`packages/crypto/src/licence.ts`): `licenceKeys(master)` gives `tvId`, `secret` and `tvIdHash` (= `tokenHash(tvId)`, the token's field). The master is kept only once the backup worker's `prepare` has run, so the licence worker (72a) derives it through that path before its first check.
- **Decided in step 72a: what `master` is for the licence** (reversible until step 34; nothing is stored before then):
  - **After "Allow"** (the profile's consent, read as the backup reads it): the device ID's master, the backup's own (reused from the backup's kept record when it is that ID's, else derived with scrypt in the licence worker). The same TV derives the same `tvId` after a wipe or a reinstall, so its trial and its seat stay.
  - **Otherwise** ("Not now", or the platform gives no ID): **a random 32-byte licence seed** of the TV's own, kept in IndexedDB and never in the backup. A backup code typed on another TV brings the profile, not the licence.
  - **Chosen once per install:** the licence worker's first run keeps `{source, master}` (`kv` `licence.master`); later runs use it whatever their request carries, so a device ID that can't be read one day doesn't make the TV a new one to the server.
  - **Why not the backup code's master:** a restore by code gives the restoring TV the backup's onboarding answers, so its consent is the first TV's "Not now", and it keeps the typed code as its own. Every TV that restored one code would be one TV to the server, with one trial and one seat between them: a code shared online would license any number of TVs.
  - **Why not the device ID after "Not now":** the consent screen asks "Use this TV's ID for your backup?", and PLAN-2 keeps the refusal. Using the ID for the licence would need new wording, which is counsel's.
  - **What it costs:** a TV that said "Not now" starts a new trial after a wipe or a reinstall even when its backup code is typed, and joins its household again with the Lablo code (step 73 can carry the code and the old seat's id in the restored profile). **Closed by decision 11 (step 78x1), below.**
- **Built in step 78x1a: no free trial after "Not now"** (Omar's decision 11; architecture.md "Built in step 78x1a"; reversible until step 34):
  - **The TV says it, the server keeps it.** The licence worker keeps the seed it chooses for a run that says `declined` ("Not now") with `trial: false`, and every request that answers a token then carries `"trial":false`. The request that makes the TV's `Trial` row makes it with `noTrial`; a row that exists never changes. The token counts 0 days from the lock-on date for such a row: locked wherever a rule locks (free until a rule's later `from`, as any TV), exempt where none locks, licensed with a licence. A reinstall makes a new seed, a new row, and still no trial.
  - **Why the request and not the TV alone:** the signed token is the one authority every screen and path already follows; a TV overriding it would need a second rule beside it. **A modified client can lie** (leave the flag out, or fake a device ID), and the server can't tell, because it never sees the device ID. What this closes is the honest app's reinstall loophole; a modified app is out of scope, as for every choice made on the TV.
  - **Before its first token** the TV's own count agrees: 0 days, so locked from its first start (or a rule's later `from`).
  - **A platform that gives no ID** (not the user's choice) keeps its trial until Omar answers omar-checklist §2 (78x1's question). Settings has no switch to allow the ID later; if one comes, the kept seed stays and the TV keeps no trial (§A's "chosen once per install"). A reinstall with "Allow" gives the device's own identity, one trial per TV.
  - **Built in step 78x1b (the TV):** main passes `declined` only when the profile's consent is `false` ("Not now"); not asked yet, and "Allow" on a platform with no ID, keep a trial. The consent screen's note adds "Without it, this TV also has no free trial where Lablo needs a licence." (en and ar, counsel's draft, omar-checklist §3). The lock's reason `no-trial` is §E's. The e2e: "Not now" then a locking rule shows the lock card from the first start; "Allow" gives the trial; against the real API the first check makes the row with `noTrial` (`e2e/licence-no-trial-api.spec.ts`: the server's bundled config has no locking rule, so its `locked` for such a row stays the Postgres tests').

### B. The household: the Lablo code (step 70c builds the keys, 73 the screens)
- **The household key** comes from a random Lablo code in the backup code's format (26 Crockford characters, 128 bits), through scrypt.
- **The server sees:**
  - `householdId`, a b64url HMAC of the household key;
  - `auth`, another HMAC of it, of which it keeps only the hash (first writer claims it);
  - each seat's label, sealed under a key from the household key (`secretbox`, at most 160 bytes plain).
- **It never sees** the code or the key.
- **Seats:**
  - A TV joins by typing the code, or by a QR or short code from a TV already in. That route is pairing's new purpose `link`, which sends the code sealed to the new TV (step 70c: the code, so the new TV can show it too).
  - At most 5 TVs. Any TV in the household can remove any TV.
  - A licence belongs to the household, so every TV in it is licensed.
- **The server's seat ids** are 16 random bytes. A TV learns no other TV's `tvId`.
- **Built in step 70c** (`packages/crypto/src/household.ts`):
  ```
  code         26 Crockford characters, 128 random bits (newHouseholdCode)
  key          = scrypt(code, "lablo.household.v1", N=2^15, r=8, p=1, 32)
  householdId  = b64url(HMAC-SHA256(key, "household"))
  auth         = b64url(HMAC-SHA256(key, "auth"))        the server keeps tokenHash(auth)
  labelKey     = HKDF-SHA256(key, info "label")          a label is secretbox(UTF-8 label, nonce, labelKey)
  ```
  - **One salt for every platform and app id,** since a household spans a Samsung and an LG.
  - **The `link` envelope carries the code's text, not the key** (a reversible call, leg 216): the TV already in boxes the code to the new TV's pairing key as a pairing payload (`sealHouseholdLink`, `openHouseholdLink`). The new TV derives the key itself, so it can show the code in Settings like the first TV (step 73a). The code and the key give the same power over the household.
  - The Lablo code and the backup code share a format. A backup code typed where the Lablo code goes gives a household the server doesn't know, so the join is refused.
- **Built in step 73a** (architecture.md "Built in step 73a"; reversible until step 34): the TV makes its household from Settings › Licence ("Make a Lablo code"), as a licence run in the licence worker: the code and its key kept in `kv` (`licence.household`) before the create is sent, so a retry names the same household; the label (the TV's brand and model) sealed there. The code shows once when made, then after the parental PIN (at once with no PIN set). The backup seals the code (`household: {code}`, never the key); a restore keeps it only where the TV keeps none. Main gets only whether a code is kept; licence.js reads the code from the worker to show it.
- **Built in step 73b1** (architecture.md "Built in step 73b1"; reversible until step 34): a TV joins by typing the code, as a licence run that asks `seat` (never the create, so a mistyped code is a 404, not a new household), keeping the code only once the token is taken. Your TVs lists and removes seats through the licence worker (the kept code, or a typed one for a TV with no seat freeing a seat on a full code), labels opened on the TV. With no seat and a code kept, "Add this TV" makes the create with that code (a join on the server), and the code then shows after the parental PIN. The link by pairing (`link`) is step 73b2.
- **Built in step 73b2b1** (architecture.md "Built in step 73b2b1"; reversible until step 34): a TV already on the code sends it to a new TV's link session through three TV routes of their own, `GET /v1/link/:code`, `POST /v1/link/:code/payload` and `GET /v1/link/:code/status`, rather than CORS on the phone's: they answer any origin and see a link's session only (another purpose's is 404), so a TV page can't read or fill an add's or a check's session; `/v1/pair/:code…` stay same-origin. The licence worker sends it (`link`: the kept code sealed to the new TV's pairing key, `sealHouseholdLink`) and follows the new TV's status (`linkProgress`). The screen, Your TVs › "Add a TV", is step 73b2b2.
- **Built in step 73b2b2** (architecture.md "Built in step 73b2b2"; reversible until step 34): Your TVs › "Add a TV" (the kept code's list only) asks the parental PIN when one is set, as "Show the Lablo code" does, since sending the code to a TV gives that TV the code. The new TV's short code is typed on the own keyboard; the licence worker sends the kept code sealed to that TV's key, and the screen waits for the new TV's status. The Lablo code never reaches main or licence.js on this TV.
- **Support names a household by its Lablo code** (step 71d): the user reads it off a TV, and the admin CLI derives the id and the label key on the operator's machine. Only the id reaches the database, so the server still never sees the code; the key opens the seats' labels there, so support can tell the TVs apart.

### C. Policy in the signed config
`licence` (optional; a v1 app drops it):
- `rules[]`: `{id, match: {platform?, versions?, countries?}, lock: true, from}` or `{id, match, lock: false}`. `match` is the kill rules' match.
  - **The first rule that matches a TV decides.**
  - **No rule matching means the lock is off:** no countdown and no lock, so a store and country that has not approved payments still launches.
  - `from` is the day the lock came on for those TVs. A TV first seen before it gets the whole trial from that day (the late switch-on).
- `trialDays` (1–365; 42 at launch), `graceDays` (0–90; the days a TV keeps its last token offline after it expires).
- `tokenKeys` (1–4): the public keys that may sign a token.
- `web[]` (optional; step 78w4b1): `{id, match, on}`, whether the Buy screen offers the website's QR (step 78w4b2) on the TVs a rule matches. **The first rule that matches decides; none, or no list, means off.** Only the TV reads it (the server sells wherever `LABLO_WEB_PRICES` is set). It exists because a store may refuse "a licence bought elsewhere" (the store tickets' Q3): the QR can be switched on per platform, version and country, apart from the lock.
- **sign-config refuses** (in `rules`, and in `web` the same way):
  - a rule id used twice;
  - a rule after one that matches every TV (it could never apply);
  - a token key listed twice;
  - a token key that also signs the config (keys.json);
  - the dev licence key in a config signed with a production key.
- **The matching lives in `@lablo/protocol/rules`** (`matchesRule`, `licenceRuleFor`, `trialEndsAt`, and the version comparison moved from data). The server and the TV's licence worker compute the same answer.
- **Built in step 78w4b1** (`config.ts`'s `licenceWebRule`; sign-config's `ruleListProblems` and `verify`'s line "The website's QR: …"; `config-policy.ts`'s `PolicyLicence.web`; `licence-schedule.ts`'s `web` signal; `licence-page.ts`'s optional `LicenceSource.web`; architecture.md "Built in step 78w4b1"). Calls made there (reversible until step 34):
  - **The TV's answer is main's alone:** `PolicyLicence.web` rides with the policy to the licence worker, which ignores it, and `policyKey` leaves it out, so switching the QR runs no check.
  - **Ids are per list:** a `web` rule may reuse a lock rule's id (the lists are matched apart).
  - **Nothing shows yet:** the Buy screen reads `LicenceSource.web` from step 78w4b2, which also puts a match-all `on: true` rule in the dev config (step 78w4b2b put it in the tests' own signed configs instead: below).
- **Built in step 78w4b2a** (`phone.ts`, `buy.ts`'s `phone` action; architecture.md "Built in step 78w4b2a"): the Buy screen reads `web` at each opening; "Buy on your phone" runs the create run, then the QR screen of `<API base>/buy?h=<household id>&lang=` with a check every 10 s for 10 minutes from each showing, the wait going on after Close; the licence's arrival is a purchase's. licence.js holds its own copy of core's QR encoder. Nothing shows until a config turns `web` on (78w4b2b).
- **Built in step 78w4b2b** (architecture.md "Built in step 78w4b2b"; reversible until step 34): **the dev rule lives in the tests' own signed configs**, never in the committed `config/config.json`: `webEveryTv(on)` (`tools/engines/src/licence-stand-in.ts`) is one match-all rule, which the e2e config server and the API front sign with the dev key. So the file step 34 signs with the production key shows no QR anywhere until a rule is added for a store that allows it (the store tickets' Q3), and step 34's list gains nothing. The desktop app on the committed config shows no "Buy on your phone"; the e2e shows it (runbook config.md).

### D. State: a per-TV token, signed online
- **`{doc, sig}`:** the token's exact text and its Ed25519 signature, the same pattern as the config. The server's online key (`LABLO_LICENCE_KEY`, an env value) signs it. The TV verifies the signature against the config's `tokenKeys` before it parses the text.
- **The doc** is `{v: 1, tvIdHash, state, seats, serverNow, expiresAt}`, plus by state:
  - `trial`: `trialEnds`;
  - `licensed`: `licence`, either `{kind: "pass", until}` or `{kind: "lifetime"}`;
  - `locked`;
  - `exempt`: the lock is off for this TV.

  `expiresAt` is after `serverNow`, and at most 31 days after it.
- **The server works out the state** from its own rows and the config's rules:
  - `trialEnds = max(firstSeen, rule.from) + trialDays`;
  - a household licence wins;
  - a pass past its `until` and a refunded licence give `locked`.
- **Key rotation:**
  1. add the new public key to `tokenKeys` and sign the config;
  2. wait until TVs have it (the config refreshes every 6 h);
  3. sign with the new key;
  4. drop the old key once the last token it signed has expired.
- **The dev licence key's seed** is SHA-256 of the public label `lablo.licence.dev-key.v1`, as for the config's dev key. Development and test servers sign with it.
- **Built in step 71b1** (`apps/web/src/server/licence.ts`, `licence-setup.ts`; `POST /v1/licence/check`). Calls made there (reversible until step 34's production migration):
  - **The state's order:**
    1. a licence that counts → `licensed`;
    2. no rule matches, or the first that does has `lock: false` → `exempt`;
    3. before the trial's end → `trial`; after it → `locked`.

    A licensed TV reads `licensed` even where the lock is off, so a voucher's answer shows that it worked.
  - **A licence that counts** is not refunded, and is lifetime or a pass whose `until` is after now. Lifetime beats a pass; of several passes the latest end wins. The TV's own licences and its household's both count.
  - **The rule is today's:** the request's platform and version and the geo header's country, matched with `@lablo/protocol`'s `licenceRuleFor`, as the TV matches them.
  - **A TV whose trial began, and that now matches no locking rule, is `exempt`.** The config must be able to switch the lock off for a store and country (Omar's decision 3), so today's rule decides and the trial that began does not. The lock-on date stays as written: when a lock is back, the same trial counts on, and one that ended is `locked`. A TV that moves to a country with the lock off (or reaches the server through one) reads `exempt` while it is there.
  - **The trial's end** is the stored lock-on date plus today's `trialDays` (0 days for a `noTrial` row: step 78x1a, §A). The date is written in one statement that keeps a date already there.
  - **A token holds 7 days** (the protocol allows 31). A refund, or a seat removed, reaches a TV that stays offline after at most 7 days plus `graceDays`.
  - **`seats`** is the household's seat count, never more than 5 in a token.
  - **The signing key** `LABLO_LICENCE_KEY` is the seed as 43 base64url characters; `pnpm sign-config keygen` makes one. A server on Vercel refuses an unset key, a malformed one and the dev key. Any server refuses a key the config's `tokenKeys` don't list, since every TV would drop its token. A refusal answers 503 on the licence routes only.
  - **Rate limits per caller address:** 120 checks in 10 minutes; 100 new TVs in a day, because a `Trial` row is kept for good.
  - **Settled in step 72a** (§A, "Decided in step 72a"): a backup code typed on a second TV of the same brand would have made both TVs one `tvId`; the licence's master is now the device ID's after "Allow", else a random seed the backup never carries.

### E. On the TV (step 72 builds it)
- The licence worker checks after the first paint and every 12 h, and caches the token. main.js gets only a small state signal.
- **The clock:**
  - The TV counts time as the later of its own clock and the largest `serverNow` it has seen, plus the running time it has counted since.
  - Setting the clock back never extends a trial once the TV has had one answer ("Found in step 72d" below). Blocking the server doesn't freeze the clock either.
- **Before its first token** (offline from the first start, with the lock on for its rule), the TV counts the trial from its own first start.
- **Offline,** a token holds until `expiresAt`, and then `graceDays` more. After that the TV is locked until a check answers. The lock card says it couldn't check, and Settings and the rest stay open.
- **Telemetry** never carries `tvId`, the secret, `householdId` or the household key. Step 72 adds the trial's, the lock's and the purchase's funnel steps.
- **Built in step 72a** (`packages/data/src/licence-service.ts`, `licence-state.ts`, `licence.worker.ts`; `apps/tv/src/licence/licence-schedule.ts`; architecture.md "Built in step 72a"). Calls made there (reversible until step 34):
  - **The clock's floor** never takes the TV's own clock: the largest `serverNow` seen plus main's running-time count since (kept in `localStorage` every 5 minutes and when the app hides). A clock set wrong forward locks early only while it is wrong.
  - **A token past its hold** locks every state where the TV's own rule locks (`unchecked`), as above; where the rule keeps the lock off, `exempt`.
  - **No `licence` block, or no config yet:** `exempt` and no check. A TV that never reaches our server from its first start therefore never locks (found in leg 224, for Omar: locking after `trialDays` with no config ever is the option).
  - **The check runs** once the live screen has painted (not during onboarding, so the consent is answered first), then every 12 h, 30 minutes after a failure, at the state's next change, and when the config's licence policy changes.
  - **The dev config** carries a block with no rule, 42 days, 7 days' grace and the dev licence key.
- **Built in step 72b** (architecture.md "Built in step 72b"; reversible until step 34): the countdown "12 days left" in the live header from a trial's first day and in a pass's last 30 days, counted on the trusted clock; Settings' last row "Licence" only where a rule locks the TV or it has a licence, opening licence.js's page with the state and "Check now".
- **Built in step 72c** (architecture.md "Built in step 72c"; reversible until step 34): the lock card, licence.js's screen right above the live list, whenever the licence is locked and the live list or a covered screen would show (the guide, movies, series, search, Home, the player). It says why and what stays open, and offers Buy, "I already have a licence" (both the Licence page until 74a and 73b), "Check now" and Settings, which opens over the card with everything decision 1 keeps open. The player, the preview, the resumed channel and the alerts stop under it. The last answer's lock reason is kept in `localStorage`, so a locked TV shows the card from its first paint. The funnel gains `trial_start` and `locked` (the step and its time only; no `tvId`, secret or household). The late switch-on and the rule per store and country are 72a's `licenceRuleFor` and `trialEndsAt`, checked in e2e.
- **Built in step 72d** (architecture.md "Built in step 72d"; reversible until step 34): the licence over time in e2e, with the TV's clock moved in main and in the licence worker alike (`e2e/tv-clock.ts`): days 1, 41, 42 and 43 on the server's token and on the TV's own count, the card coming by itself at the trial's end; the offline grace; the clock set back; a beta tester's voucher unlocking a locked TV against the real API (`pnpm e2e:web`); the lock turned off and on by config. **Found and fixed:** the schedule's due time is on the TV's clock, so a clock set back while the app was hidden left a due run undone with no timer behind it (no more checks until a restart), and the countdown added the days set back until the next run. The schedule now compares the TV's clock with the running time at its 5-minute tick and when the app shows, and a jump of more than a minute either way runs the licence again.
- **Built in step 78x1b: the lock's reason `no-trial`** (architecture.md "Built in step 78x1b"; reversible until step 34). A TV with no free trial (§A, "Not now") reads `no-trial` where the server's `locked` token or its own count (0 days) locks it: the lock card says "This TV has no free trial, as its ID wasn't allowed when Lablo was set up. Buy a licence to watch, or add this TV to a licence you have.", on Buy, and Settings › Licence the first sentence (counsel's drafts). A trial's or a pass's end (`over`) and a token past its hold (`unchecked`) read as for any TV, so a no-trial TV whose pass ended reads `over` until its next check answers `locked` (`no-trial`, still true). The reason is kept for the next start's card as the others are.
- **Found in step 72d (a known limit, not fixed):** before its first token the TV counts its own trial on its own clock (the floor starts at the first `serverNow`), so a TV whose checks have never been answered can stretch its own trial by setting its clock back. Such a TV reached the config (the same server) but never the check. A floor from the TV's own first start would close it, but would keep a clock that was wrong forward on that day: a TV first started with a clock set ahead would stay locked after the clock is right. Every TV that gets one answer is held by the server's time from then on.
- **"Buy on your phone", checked end to end in step 78w4b2b** (architecture.md "Built in step 78w4b2b"): with `web` on, the Buy screen's buttons are "Buy on your phone", "I have a voucher", Close; with a rule that says off, or none, today's two. Against the real API (`pnpm e2e:web`), the QR's link opened on a phone gives the household's offers in the TV's language, Paymentwall's signed type 0 for the household licenses it, and the TV's next check (one every 10 s) closes the QR screen by itself: the code its create made, then the thanks. Each showing runs the create run again (the same household: the route's answer for a household that exists). No purchase post from the TV; the code and the household key in no request.

### F. The routes (step 71b builds them; every body is JSON, every answer `{error}` on failure)
| Route | Body | Answer |
|---|---|---|
| `POST /v1/licence/check` | `tvId`, `secret`, `platform`, `appVersion` (the country from the geo header) | the token |
| `POST /v1/licence/redeem` | `tvId`, `secret`, `platform`, `appVersion`, `code` (12 Crockford characters) | the token |
| `POST /v1/licence/household` | `tvId`, `secret`, `platform`, `appVersion`, `householdId`, `auth`, the sealed `label` | the token (the household is made, the TV seated) |
| `POST /v1/licence/seat` | the same | the token (the TV joins; at most 5) |
| `POST /v1/licence/seats` | `tvId`, `secret`, `householdId`, `auth` | `{seats: [{seat, label, addedAt, seenAt, self}]}` |
| `POST /v1/licence/seat/remove` | the same, plus `seat` | the seats |
| `POST /v1/licence/purchase` | the household's, plus `platform`, `appVersion`, `country` (the TV's own, step 71c1), `store` (`samsung`, or `fake` outside production), `product`, `receipt` | the token |
| ~~`POST /v1/licence/payment`~~ | dropped in step 75a1: the Smart TV SDK opens its own session with the public project key | |
| `POST /v1/licence/samsung` | `tvId`, `secret`, `country` (the TV's own) and `list: "products"`; or with `householdId`, `auth`, `list: "purchases"` and `page` (1 to 20) | `{appId, zone, checkValue}`: what the TV needs to read that Samsung list itself (step 76a1) |
| `GET /v1/licence/paymentwall` | Paymentwall's pingback | `OK` |
| `POST /v1/licence/order` | `product` (`pass` or `lifetime`), `lang` (`en` or `ar`): our buy page's (step 78w2); for a TV's QR also `household` (step 78w4a) | 201 `{order, code, amount, currency, widget}`: the order, its code (shown once), the price for the buyer's country and Paymentwall's signed widget URL; with `household`, 201 `{amount, currency, widget}` (no order, no code) |
| `GET /v1/licence/order/<id>` | none | `{state}`: `pending`, `paid` or `refunded` (step 78w2) |

- **Built so far:** `check` (step 71b1); `redeem`, `household`, `seat`, `seats` and `seat/remove` (step 71b2); `purchase` (step 71c1); Paymentwall's pingback (step 71c2; its refusals are in "Built in step 71c2" below); `samsung` (step 76a1, below). Their refusals: 400 a body the protocol refuses (and the `browser` platform on Vercel), 413 over 2 KB, 401 another secret for a claimed `tvId` (and, for the list and the removal, a TV the server doesn't know, or another household `auth`), 404 an unknown voucher, household or seat, 409 a voucher used up, a sixth seat, or a TV seated in another household, 429 past a rate limit, 503 when the database, a service or the setup fails.
- **Built in step 71b2** (`apps/web/src/server/licence.ts`; runbook web.md "The licence routes"). Calls made there (reversible until step 34's production migration):
  - **The licence's platforms** are `tizen`, `webos` and `browser` (the desktop dev app's, which matches only rules naming no platform). A server on Vercel refuses `browser` with 400. Check, redeem, the household's create and join, and purchase carry `platform` and `appVersion`, because the token they answer follows today's rule.
  - **A voucher:** the server keeps the SHA-256 of its code's text. One TV uses it once: the licence's receipt is the SHA-256 of the code's hash, a colon and the TV's `tvIdHash`, so the same TV redeeming again gets its token and uses nothing more. The use and the licence are one statement, so a voucher is never used past `maxUses` and a use never goes without its licence. A `pass` voucher gives a year from the redeem; a `lock` voucher (step 71d) gives no licence and ends the TV's trial. A licence refunded on that TV isn't given again.
  - **A voucher's licence belongs to the TV's household** if the TV has a seat, else to the TV. It moves to the household the TV makes or joins later.
  - **The household's seats change under its row's lock** (`SELECT … FOR UPDATE`): at most five, whatever the timing (three joins at once on a household of four give one seat).
  - **Create on a household that exists, with the right `auth`,** seats the TV as a join does (a retry after a lost answer, or a second TV with the code). **A TV seated there already** gets its new label. **A TV seated in another household** is refused (409): its seat must be removed first.
  - **The seat list and the removal need the household's `auth` and a TV the server knows, not a seat:** a new TV with the code can free a dead TV's seat when all five are taken. They register no TV. The list is ordered by the time each seat was added, then by its id.
  - **A removed TV** keeps its `Trial` row (its trial counts on); the household keeps its licences; an empty household stays, for the code to join again.
  - **A TV that never checked** is registered by redeem, create and join, as by a check.
  - **Rate limits per caller address:** 10 redeems an hour (a voucher is about 60 bits); 30 creates, joins and removals together in 10 minutes; 60 seat lists in 10 minutes.
- **Built in step 71c1** (`purchaseLicence`; runbook web.md "The licence routes"). Calls made there (reversible until step 34's production migration):
  - **The country comes from the TV:** Samsung says "The country code must be retrieved from the TV", so the purchase request carries `country` (two capital letters) on both stores; the geo header would name another country for a TV abroad or behind a VPN.
  - **The licence belongs to the household the request proves** (`householdId` and `auth`; unknown → 404, another `auth` → 401). The answer is the calling TV's token, so a TV not seated there sees the licence once it joins. A receipt another household holds → 409; the same receipt again (a lost answer) → the token, nothing more written.
  - **The fake store** (the desktop dev app and the e2e) takes its receipt and product as they come; Vercel refuses it with 400, as it refuses `browser`.
  - **Passes stack** ("passes bought again extend it"): at each check, the passes that count are taken in the order they were given; each starts at the later of its own start and the previous end, and lasts its own length. A second pass adds a year to the latest end; a refunded pass takes its year back; two purchases at once need no lock. A row's `until` stays its own end (a year from when it was given); a voucher's pass stacks the same way.
  - **The product ids are constants, the same at both stores:** `LABLO_PASS_1Y` and `LABLO_LIFETIME` (Samsung's `ItemID`, Paymentwall's `goodsid`). The DPI portal holds the pass as a Consumable (a Limited Period item holds 90 days at most) and lifetime as a Non-consumable.
  - **Rate limit:** 20 purchases in 10 minutes per caller address (a Samsung purchase reads Samsung's list).
- **Built in step 71c2** (`paymentwallPingback`; runbook web.md "The licence routes"). Calls made there (reversible until step 34's production migration):
  - **The pingback answers `OK`** as plain text with no CORS header (only Paymentwall's server calls it). Its refusals: 400 a malformed query or a signature version other than 3, 413 over 4096 characters, 401 outside Paymentwall's range on Vercel or a wrong signature, 404 an unknown household or product (live), 503 an unset env or a failed database.
  - **Type 0 gives the household `uid` names the licence**, kept with `ref`'s hash; a resent `ref` writes nothing. **Type 2 marks it refunded,** in one statement that writes it refunded if its purchase never came (a late purchase then adds nothing) and keeps the first refund's date. Other types answer `OK` and change nothing.
  - **A test pingback** (`is_test=1`) for a real household gives a real licence (only our dashboard's tool, or a test-mode widget our server signed, sends one; the admin CLI refunds it); for an unknown household or product it answers `OK` and writes nothing. A live one answers 404, which Paymentwall's dashboard shows.
  - **No rate limit:** the source and the signature refuse before any database or limiter call, and a limit could hold back Paymentwall's own resends after an outage.
- **Built in step 71d** (`apps/web/admin/`, `pnpm licence`; `licence.ts`'s `VOUCHER_KINDS` and `endTrial`; docs/runbooks/licence.md). Calls made there (reversible until step 34):
  - **The voucher kinds** are `lifetime` (a beta tester's, a reviewer's full app), `pass` (a year from the redeem) and `lock`. The store tickets promise reviewers "a voucher code that unlocks the full app, and another that shows the locked state": `lifetime` is the first, `lock` the second.
  - **A `lock` voucher** writes no licence. Its redeem reads the voucher's kind first; then, in one statement, it counts a use (while under `maxUses`) and sets the TV's `lockFrom` 365 days back (the config's largest `trialDays`), so the trial is over under any rule that locks. The rule still decides: where none locks, the TV stays `exempt`, and a licence still wins. Each redeem uses a use, the same TV's too (no licence row records it). The redeem answers the token with the new date.
  - **The CLI** reads `DATABASE_URL` (the env, else `apps/web/.env`) and names the host, port and database on its first line (never the user or the password; `(not local)` for another host). Its writes (`voucher`, `refund`, `seat-remove`) are dry runs until `--yes`: a production write is Omar's word each time. A voucher's code is printed once, at creation; the row keeps `voucherHash(code)`.
  - **A refund** sets `refundedAt` where it is null (the first date stays), by a store's reference (`storeRefHash`), a licence's number, or a voucher: `--voucher` closes it first (`uses = maxUses`) and refunds every licence it gave, in one transaction.
  - **A seat reset** removes one seat or all under the household row's lock, as the route's removal. The household is named by the Lablo code (asked for, never on the command line) or by its id.
- **Built in step 78w2** (`apps/web/src/server/sale.ts`, `licence.ts`'s order branch of `paymentwallPingback`; runbook web.md "The website sale"). Calls made there (reversible until step 34's production migration):
  - **An order, not a buyer.** `POST /v1/licence/order` is our buy page's (same origin: no CORS header). Its body is exactly `{product, lang}`, checked by hand in `apps/web` (no protocol change: only our page calls it). It makes the order id (`o` and 32 lowercase hex characters, Paymentwall's `uid`), a voucher code (12 Crockford characters, `licence.ts`'s `newVoucherCode`, moved there from the CLI) kept only as its hash, and the widget URL signed for the buyer's country's price. It answers 404 while the sale is off or the product has no price there, 400 or 413 (256 bytes) a body it refuses, 429 past 30 an hour per address, 503 when the prices, Paymentwall's keys or the database fail. Nothing is written before the prices and the keys hold.
  - **The order id is not a secret:** Paymentwall's dashboard shows it, and it only reads the order's state. `GET /v1/licence/order/<id>` answers `{state}` (120 in 10 minutes per address, for the page's polling); an id that can't be an order's is 404 without a database read.
  - **The code becomes a voucher only when paid:** until then a TV's redeem finds no voucher (404). After the type 0 pingback it redeems as any voucher, on one TV, and its licence moves to that TV's household.
  - **The switch and the prices are one env value, `LABLO_WEB_PRICES`:** unset or empty, the sale is off; else JSON by country (two capital letters, `*` the default), each entry `currency` (three capital letters) and `pass` and/or `lifetime` (1 to 6 digits and two decimals, above zero, as text; a product left out isn't sold there). Malformed: a `LicenceSetupError` naming the variable, never the value; 503 on the order route only. Read once per process.
  - **Unpaid orders are swept after 30 days** by the next order (never one paid or refunded). A payment arriving after the sweep answers 404 and shows in Paymentwall's dashboard.
  - **The pingback reads two kinds of `uid` by shape:** `o` and 32 hex characters is an order; 43 base64url or 64 hex characters a household. For an order: an unknown order (`order`) or a product not the order's (`product`) is 404 live and `OK` with nothing written for a test pingback; a type 0 needs the price floor, as a household's.
  - **Type 0, one statement:** the order takes this `ref`'s hash and its payment time where it has no `ref` yet, and the code's `Voucher` row is written from it (the order's kind, one use). A resent `ref` writes nothing. Another `ref` for a paid order (a second payment of one order) writes nothing and logs "order paid twice": support refunds the second payment in Paymentwall's dashboard; the code stays.
  - **Type 2, one transaction of three statements:** the order takes its refund time (and the `ref`'s hash if its payment never came) where its `ref` is none or this one; its voucher is closed (`uses = maxUses`); then every licence the voucher gave is refunded. The close comes first, so a redeem waiting on the voucher's row finds it used up; the refund is a later statement, so under READ COMMITTED it sees a redeem that committed while the close waited (a test holds the voucher's row from a second connection to prove it). A refund of another `ref` changes nothing; a refund before the payment leaves no voucher, and the late payment adds none.
  - **A known limit:** someone can make an order and send its widget link to another person who pays, and keep the code. That is a payment-link scam, possible with any provider; the widget URL's `ts` makes Paymentwall refuse it 60 minutes after the order.
- **Built in step 78w3** (the buy page `/buy`: `apps/web/src/app/buy/page.tsx`, `apps/web/src/buy/`; runbook web.md "The buy page"). Calls made there (reversible until step 34):
  - **The code is kept only in the buyer's tab** (`sessionStorage`, one key per order), written and read back before the widget opens in the same tab. **When the tab can't keep it, no payment starts:** a paid code no page can show is the case to avoid. The page's requests are the order's POST and its state's GETs; the code never goes back to our server.
  - **The success URL's origin** is the browser's `Origin` when it is a bare http(s) origin whose host equals the request's `Host`, else the request URL's (`pageOrigin`), and it carries `lang`. `next start` writes `request.url` as `localhost`, so a URL built from it alone sent the buyer to another origin, with no code.
  - **`/buy` is a 404 while the sale is off,** as the order route; the layout's `noindex` stays until Omar launches the sale. Nothing on the page asks about the buyer.
  - **A lost code** (another tab or browser, storage cleared) goes to support with Paymentwall's reference; a replacement must close the lost code (step 78w3b), so a "lost" code can't be redeemed beside its replacement and a refund closes what the buyer holds. Decision 14 (2026-12-03) moves the code to `localStorage` for up to 30 days, with "I've saved it" and an email-to-myself link: step 78w3c.
- **Built in step 78w3c** (decision 14; `apps/web/src/buy/keep.ts`, `format.ts`'s `codeMailHref`, `BuyPage.tsx`; runbook web.md "The buy page"). It supersedes 78w3's "only in the buyer's tab". Calls made there (reversible until step 34):
  - **The code is kept in the browser's `localStorage` for 30 days at most** (`KEPT_FOR_MS`, the span the server keeps an unpaid order), because a bank's or a payment app can bring a phone buyer back in another tab and `sessionStorage` is per tab. Each entry holds its expiry; an expired entry is never shown, and each load purges the page's own expired or unreadable entries (only `lablo.buy.` keys). "Not kept" is still a write read back: no payment starts where the browser won't keep the code.
  - **"I've saved it" removes the entry;** the page keeps the code in memory for "Show the code again" until it is left (a mis-tap's undo, with the first expiry), then says the browser no longer has it.
  - **"Email this code to myself"** is a `mailto:` link with no address, the subject (no code) and the body (the code on its own line, the product, the TV's path) in the page's language through `encodeURIComponent`, lines joined by CRLF; under 2,000 characters in Arabic. It sends nothing to our server and stores no address: decision 7 (no email) stands.
  - **Not done:** a refunded or unknown order's entry stays until its 30 days end (its code no longer works); 78w3's `sessionStorage` entries aren't migrated (the sale never ran).
- **Built in step 78w3b** (`pnpm licence reissue --order <id>`: `apps/web/admin/licence-admin.ts`'s `reissueOrderCode` and `reissueRefusal`, `licence-cli.ts`; runbook licence.md "Reissues"). Calls made there (reversible until step 34; no schema change):
  - **A replacement closes what it replaces, in one transaction:** the order's row is locked (`FOR UPDATE`), it must be paid and not refunded, its code's voucher is closed only while its `uses` is 0, then the new code's voucher (the order's kind, one use) is written and the order's `codeHash` points at it. A "lost" code can't be redeemed beside its replacement, and only one code per order ever works.
  - **Refused for an order unknown, unpaid, refunded, or whose code was used or closed,** checked on the row read first and again under the locks: a redeem holding the voucher's row commits first and the reissue refuses; a refund's pingback holding the order wins; one arriving during a reissue waits, then (its `RETURNING "codeHash"` re-read) closes the new code. A used code's licence is the buyer's already (`lookup` shows its household).
  - **No new column:** a reissue shows as the voucher's `createdAt` later than the order's `paidAt` (the payment writes both at once), which `lookup` prints as `reissued <date>`. No count of reissues is kept; each one requires the old code unused, so repeats give nothing extra.
  - **The new code is printed once and kept as its hash,** as the CLI's vouchers; the CLI writes no log.
- **Built in step 78w4a** (the website's half of the TV's QR path: `sale.ts`'s household branch of `createOrder`, `stores/paymentwall.ts`'s `householdUid`, the `/buy?h=` views in `apps/web/src/buy/`; runbook web.md "The buy page"). The TV's half (the `licence.web` switch and the QR screen) is step 78w4b. Calls made there (reversible until step 34; no schema change):
  - **The QR names the TV's household, not the TV:** `/buy?h=<household id>&lang=`. The id (32 random bytes) lets nobody join or list seats (that needs the household's `auth`, which never goes in a URL); whoever holds it can only pay for that household or learn it exists. A licence on the TV alone would have needed a new order kind in the pingback.
  - **The order route's body is exactly `{product, lang}` or `{product, lang, household}`,** the id as the protocol's `bytes32` takes it (43 base64url characters, the last one canonical, so the pingback's hex names it again); anything else is 400. A household the server doesn't know is 404. Same limit, prices, switch and refusals as an order's.
  - **Paymentwall's `uid` is the household as 64 lowercase hex characters** (`householdUid`, the LG's form: base64url's `-` and `_` aren't alphanumeric), so 71c2's household branch of the pingback gives the licence unchanged: type 0 writes it with `ref`'s hash and the price floor, type 2 refunds it, a resent `ref` writes nothing. `ts` and `history[registration_date]` are the call's time, as an order's; nothing else about the household goes to Paymentwall.
  - **No order, no code, nothing written:** the route answers 201 `{amount, currency, widget}`. No code exists, so nothing can be redeemed on a second household beside it.
  - **The success URL is `/buy?h=<id>&paid=1&lang=`,** and that view says the TV unlocks by itself. **The page doesn't confirm the payment** (it polls nothing: a household's licence state stays off the web); the TV does, at its next check (78w4b's QR screen checks every 10 s).
  - **A malformed `h`** is the "this link from your TV doesn't work" view with no request; an unknown household's 404 gives the same view. Both point to the code's sale (the plain `/buy`).
  - **The server sells on this path wherever the website sells** (`LABLO_WEB_PRICES`); it can't tell the phone's store, so the TV's `licence.web` rules (78w4b) decide where the QR shows.
- **The website sale, both paths, as built and tested (step 78w5; no product code changed):**
  - **The code path:** a phone buys on `/buy`, Paymentwall's type 0 for the order makes the code a voucher, the page shows it in groups of 4, and a real TV's "I have a voucher" takes it as shown (the field drops the spaces). The licence is the TV's own (`store` voucher, its `voucherHash` the order's `codeHash`), or its household's once it has a seat. The order's type 2 refunds that licence, and the page says the code no longer works. Checked by `e2e/licence-website-api.spec.ts` (`pnpm e2e:web`, en lifetime at the default prices, ar pass from Saudi Arabia in SAR); `apps/web/e2e/buy.spec.ts` checks the page's views.
  - **The QR path:** a TV whose `licence.web` rule holds shows its household's `/buy?h=` link; Paymentwall's type 0 names the household, and the TV's next check unlocks it with no code typed (§E, step 78w4b2b; `e2e/licence-phone-api.spec.ts`).
  - **Both are off until step 34 and the stores' answers:** the sale needs `LABLO_WEB_PRICES`, the QR also needs a `licence.web` rule, and neither is in the committed config.
- **No request field takes free text.** Every string is base64url bytes, an enum, a version, a voucher code or a store reference (1–128 characters, no `/`, `.`, `:` or space). A sample test puts a URL, a name and an email in each field and checks each is refused.

### G. The store hosts (step 71c builds the calls)
- **The server's only outbound host is Samsung Checkout's DPI API,** `checkoutapi.samsungcheckout.com` (under `/openapi`: verify, apply, the purchase list), plus Samsung's staging host `sbox-checkoutapi.samsungcheckout.com`, which only Samsung's official sample names (payments-questions.md still asks).
  - The DPI key stays on the server.
  - These are constants in `apps/web/src/server/stores/`, the one place the outbound lint will allow them. The hosts never come from a request, and they are never a provider's.
- **Built in step 71c1** (`apps/web/src/server/stores/samsung-dpi.ts`; docs/research/04-store-server-apis.md Part 1):
  - **The two hosts are constants by zone** (`SAMSUNG_DPI_ZONE`: `PRD` or `DEV`; `DEV` is refused where `VERCEL_ENV` is `production`), each under `/openapi/invoice/`. The file is the one in `stores/` the outbound lint lets call `fetch`, and every call goes through `serviceRequest`, which checks the origin, follows no redirect and gives up after 5 s.
  - **`CustomID` is the household id** (43 characters; Samsung allows 100; its FAQ: "If you have a Unique ID, use it"). The TV passes it as `OrderCustomID` to `buyItem` (step 74). The server lists `invoice/list` for the household the request proved, so a TV can claim only an invoice bought for its own household.
  - **The order:** the list (the invoice there, not cancelled, of the product asked for), verify, the licence row, then apply when the list says it is unapplied. Verify answers no product, so the list is what tells pass from lifetime. A failed apply keeps the row; the TV's retry applies it.
  - **The DPI key** (`SAMSUNG_DPI_KEY`) only keys the list's `CheckValue` (Base64 HMAC-SHA256 under the key's text over `AppID + CustomID + CountryCode + ItemType + PageNumber`); verify and apply take none. The answer's own `CheckValue` isn't checked: TLS to a pinned host proves who answered.
  - **Its env** (`SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, all three or none) is read on the first Samsung purchase, so an unset or malformed value answers 503 for Samsung's purchases only, and the log names the variables, never a value.
- **Built in step 76a1: the TV reads Samsung's two lists itself, keyed by the server** (`samsung-dpi.ts`'s `productsKey` and `purchasesKey`; `licence.ts`'s `samsungList`; `POST /v1/licence/samsung`; RELAY 76a's "Refined in leg 242"; reversible until step 34):
  - **Why:** the TV's `webapis.billing.getProductsList` and `getUserPurchaseList` each take a `CheckValue` keyed with the DPI key (`buyItem`, verify and apply take none). Samsung's samples make it on the TV, but the key must never ship in the app (anyone could take it out of the package; Samsung: "Do not expose this key", "You can use a key management server"). The server already holds it, so it makes the two values and calls nobody.
  - **The product list's** (`AppID + CountryCode`) for any TV the server knows (`knownTv`: it checked once), the country being the TV's own. It is the same for every TV in a country and opens only the product list.
  - **The household's purchase list's** (`AppID + CustomID + CountryCode + "2" + PageNumber`, the household id as `CustomID`, as the server's own list keys it) for a TV the server knows that proves the household (`householdId` and `auth`, as the seat list asks), one page (1 to 20) per ask.
  - **The answer carries the server's `SAMSUNG_APP_ID` and `SAMSUNG_DPI_ZONE`** with the value, so the TV buys in the zone and app the server verifies in. 503 while Samsung's env is unset (before the database); its own rate limit (`licence-store`, 60 in 10 minutes per address); nothing written or registered.
  - **Not chosen:** the key in the app; the server reading both lists for the TV (a call to Samsung per shelf, prices passed on); the CheckValues in the signed config (the key where the config is signed, and no purchase list). Samsung's ticket gets the question (payments-questions.md, Samsung Q7).
- **Built in step 76a2: the Samsung store on the TV** (architecture.md "Built in step 76a2"; RELAY 76a2's "Refined in leg 243"; reversible until step 34):
  - **The store loads with licence.js** (platform-tizen's `@lablo/platform-tizen/checkout`), made there on a Partner build (`SAMSUNG_CHECKOUT`, off until Samsung's Q1 answer) with the licence worker's keys; the Public Seller build holds none of it and declares neither `billing` nor `sso.partner`.
  - **The receipt is the invoice id;** a `SUCCESS` without a readable one takes the household's unapplied invoice of that product from the purchase list, so a payment that went through never reads as failed. A purchase with no answer in 15 minutes is failed; its invoice, unapplied, comes back by restore.
  - **Restore:** at each opening of the Buy screen on a TV with a Lablo code, the household's invoices neither cancelled nor applied are posted to `/v1/licence/purchase` before the offers (a post that never came, an apply that failed). The server takes a receipt once, so a repeat answers the same licence.
- **Paymentwall gets no outbound call.**
  - Its pingback comes in to `GET /v1/licence/paymentwall`.
  - The server checks the signature with the project's secret key (version 3, SHA-256, when the project allows it) and keeps `ref`'s hash so a purchase counts once.
  - It answers `OK`. Type 0 adds the licence to the household named by `uid` (the `householdId`); type 2 marks it refunded.
  - The source range `216.127.71.0/24` is a second check, never the only one.
  - ~~The widget link the TV opens is built and signed on our server.~~ Dropped in step 75a1: the LG opens Paymentwall's Smart TV SDK with the public project key, and the pingback says what was paid.
- **Built in step 71c2** (`apps/web/src/server/stores/paymentwall.ts`; docs/research/04-store-server-apis.md Part 2):
  - **The checks come before any database work, cheapest first:** the query; the source on Vercel; the env; the signature. Each must pass.
  - **The query:** at most 4096 characters; parameter names a letter then letters, digits or underscores, each once (PHP's `$_GET` renames `.` and spaces, nests `a[b]` and sorts digit names as numbers, so only plain names sort the same at both ends); `uid`, `goodsid`, `type` (1 to 3 digits), `ref` (1 to 256 characters) and `sig`; `sign_version` `3`.
  - **The signature (version 3 only):** SHA-256 in lowercase hex over every parameter but `sig`, sorted by name, `name=value` joined with nothing between (empty values kept), the secret key appended; compared in constant time. Checked against vectors from Python's hashlib with a made-up secret.
  - **The source:** `216.127.71.0/24`, Paymentwall's one documented range (the SDKs' five older addresses are left out), on Vercel only. Vercel's edge writes `x-forwarded-for` itself ("we currently overwrite the X-Forwarded-For header and do not forward external IPs. This restriction is in place to prevent IP spoofing", its request-headers page, read 2026-11-30), so the first entry is Paymentwall's address.
  - **`uid` is the household id** (43 base64url characters); anything else is an unknown household without a database read. The Smart TV page calls `uid` "Alphanumeric, up to 64 characters long", and the household id has `-` and `_`: step 75a checks that the widget takes it, or sends the id's 64 hex characters and this route then reads both. (Step 75a1: the hex, below.)
  - **A refund goes by `ref` alone**: a type 2 is taken to carry its type 0's `ref` (the docs: "Make sure you have a record of reference value with type=0 pingback"). Unconfirmed; step 75's first test refund checks it.
  - **Its env** (`PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`, both or none; the project key is the Smart TV SDK's `key`, step 75a2) is read on the first pingback, so an unset or malformed value answers 503 for the pingback only, and the log names the variables, never a value.
- **Built in step 75a2a** (the TV's side): platform-webos's Paymentwall store sends the household id as 64 hex digits and never posts a receipt; the Buy screen waits for the licence the pingback gives (a check at once and every 5 s, 12 in all, then "Check again"). docs/architecture.md, "Built in step 75a2a".
- **Built in step 75a1** (`paymentwall.ts`'s `pingbackHouseholdId`, `paidAtLeast` and `PAYMENTWALL_FLOOR_USD`; reversible until step 34):
  - **`uid` as 64 lowercase hex characters:** the household id's 32 bytes, as the LG sends them (Paymentwall's user id is alphanumeric). The route turns them back into the id; a 43-character id is still taken as it is. Capitals, or 63 or 65 characters, are an unknown household, without a database read.
  - **What was paid:** the Smart TV SDK sends the price from the TV unsigned (`/api/smart-tv/init-session`'s `amount` and `currencyCode`), so a type 0 must carry Paymentwall's custom pingback parameter `REVENUE_PAYMENT` ("End-user payment in USD", added in the project's settings, step 34) at or above its product's floor: pass US$5, lifetime US$15. Missing, malformed or under it: 400 and nothing written, logged as `price` (Paymentwall resends; its dashboard shows it). It is checked after the unknown household or product (a test pingback for an unknown household still answers `OK`), and holds a test pingback for a real household too. A refund needs none.
  - **The floor is a backstop,** far below any real price, so prices set per country in Paymentwall's dashboard need no change here. Whether Paymentwall holds a registered product to its dashboard price whatever the TV sends is step 75b's sandbox question (a tampered amount).
- **Built in step 78w2** (`stores/paymentwall.ts`'s `paymentwallWidgetUrl` and `pingbackOrderId`; reversible until step 34):
  - **The widget URL is built, never fetched:** the buyer's browser opens `https://api.paymentwall.com/api/subscription` with `key`, `uid` (the order id), `widget=pw`, `ps=all`, `ag_external_id` (`LABLO_PASS_1Y` or `LABLO_LIFETIME`, the pingback's `goodsid`), `ag_name` (the product in the page's language), `ag_type=fixed`, `amount`, `currencyCode`, `lang`, `history[registration_date]` and `ts` (the order's time in seconds: the order is the only "user"; `ts` makes the URL expire after 60 minutes), `success_url` (`<origin>/buy?order=<id>&lang=<lang>`, step 78w3's page, in the language the buyer read it in), `sign_version=3` and `sign` (the pingback's rule over every parameter sent; vectors from Python's hashlib). The server makes no outbound call to Paymentwall.
  - **No `email`, and nothing else about the buyer** (decision 7). Paymentwall's docs mark `email` required; whether its form then asks the buyer itself, whether the widget code `pw` is right, whether `history[registration_date]` is needed, and whether one project serves the LG and the website are RELAY 78w1's questions for Paymentwall.
  - **`WebOrder`** (migration `web_orders`): `id`, `kind`, `codeHash` (unique), `refHash` (unique, null until a pingback), `createdAt`, `paidAt`, `refundedAt`; CHECKs `WebOrder_kind` and `WebOrder_ref_when_settled`. No buyer field and no amount (Paymentwall charges what the URL signed). The order id links Paymentwall's record of the payment (which holds the buyer's email) to the code's hash and the licence it gave: counsel's privacy text says so.
- **What crosses the server, and what it stores** (step 71a's tables):
  - the TV's hashes, its platform, first seen and the lock-on date;
  - the household's id and the hash of its auth;
  - seats with sealed labels;
  - licences: kind, until, store, the hash of the receipt or `ref`, refunded;
  - vouchers: the hash of the code, kind, uses.
  - Never a device ID, an email, an IP address (rate limits use ADR-005's HMAC of it), a provider's data or a payment card.
- **Built in step 71a** (`apps/web/prisma/schema.prisma`, migration `licence_tables`): `Trial`, `Household`, `Seat`, `Licence` and `Voucher`, with exactly the columns above. Calls made there (reversible until step 34's production migration):
  - **The lock-on date (`Trial.lockFrom`) is written once,** at the first check under a rule that locks: the later of first seen and the rule's `from`. A later rule, or a check from another country, can't move a trial that began. It is null while no rule has locked the TV.
  - **"Last seen" is kept on a seat only** (the seat list shows it). A TV outside a household has first seen and nothing later.
  - **A licence has one owner:** a household, or the TV that redeemed a voucher before it had a Lablo code (the redeem request carries no household). It moves to the household that TV makes or joins, so it outlives the TV.
  - **A voucher's licence** has store `voucher`, and its receipt hash is the hash of the voucher's code hash and the redeeming TV, so the same TV redeeming twice uses the voucher once.
  - **Refunded is a date** (`refundedAt`), which also says when.
  - **No row is deleted by another's delete:** every foreign key refuses. The admin CLI (step 71d) deletes seats only; anything else (a household's erasure, if counsel's text offers one) goes by hand in the order docs/runbooks/licence.md gives.
  - **A `Trial` row is kept for good:** deleting it would start that TV's trial again. Counsel's privacy text says so (a hash per TV, with no end date).

## Options not taken
- **Accounts with an email** (Omar's decision 7: no email). A code is all the identity a licence needs, and we hold nothing that names a person.
- **The store's own purchase as the licence, with no server.** That route can't cover 5 TVs across two brands, can't hold the 1-year term Samsung's Limited Period can't (90 days at most), and can't take vouchers.
- **A trial kept only on the TV.** A reinstall or a cleared database would reset it. The server's first-seen row survives both, because `tvId` comes from the device ID.
- **The server's answer with no signed token.** The TV would need the server at every start, and an outage would lock paying users. A token signed for up to 31 days, plus `graceDays`, rides out an outage.
- **Rules where the strongest match wins (the kill rules' way).** A lock has no ladder. The first match lets a rule for one country sit above a catch-all.

## Consequences
- **ADR-005 is amended:** the backend's list gains the licence service, and its outbound rule gains Samsung Checkout's host.
- **The server's state wins.** A merge or seat bug that locks a paying user has a support path: a voucher, the admin CLI (step 71d), a seat reset.
- **A clock set back or a blocked server can't extend a trial** once the TV has had one answer (§E, "Found in step 72d": a TV never answered counts on its own clock). A blocked server can keep a licensed TV licensed for at most the token's life plus `graceDays`.
- **Refunds:**
  - Samsung's go through a Samsung ticket (no refund API), and the admin CLI marks the licence refunded;
  - Paymentwall's arrive as type 2 pingbacks, a website order's included (it closes the order's code and refunds the licence the code gave, step 78w2);
  - either way the TV locks at its next check.
- **The store tickets can change steps 72–76** (docs/store/payments-questions.md). Until both stores answer, the config's rules keep the lock off.
