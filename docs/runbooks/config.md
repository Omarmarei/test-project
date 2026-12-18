# Runbook: the signed config

The remote config (architecture.md §3.3 C) is how Lablo changes behaviour without a store review:
kill rules, the minimum app version, the hashed domain blocklist, feature flags and tunables. It is
a JSON doc signed offline with an Ed25519 key; the backend serves it as committed
(`GET /v1/config`), and the TV checks the signature against the public keys it embeds before it
uses anything in it (RELAY step 30b), then enforces it (step 30c).

Built in RELAY step 30a: the files, `pnpm sign-config` (`tools/sign-config`), the host form
(`blocklistHost`, `blocklistCandidates`; in `@lablo/core` until step 94g2 moved it to
`@lablo/crypto`, beside `blocklistHash`, for the admin panel's blocklist form) and `GET /v1/config` in `apps/web`.

## The files

| File | What it is |
|---|---|
| `config/config.json` | The doc **without its dates**. People edit this one (or `pnpm sign-config block`). |
| `config/config.signed.json` | `{doc, sig}`: the dated doc's exact text and its Ed25519 signature (base64url). Written only by `pnpm sign-config sign`. The backend serves it. |
| `config/keys.json` | `{production: [...], dev}`: the public keys. `production` holds the current key and the next one (rotation): **Omar's lablo-config-1 and lablo-config-2 since step 34's key ceremony (2026-12-09)**; `dev` is the dev key's public key. |

Both config files are committed, so git history is the audit trail. `pnpm test` fails when
`config.signed.json` isn't `config.json` signed by a trusted key (`tools/sign-config/test/committed.test.ts`).

**The licence block** (RELAY step 72a): the committed config has `licence` with no rule (the lock off on every TV; one that hasn't reached our server for the trial's days still locks itself until it does, ADR-016 step 98b2), a 42-day trial and 7 days' grace. **Since step 34 its only `tokenKeys` entry is `LABLO_LICENCE_KEY`'s public key** (Omar's lablo-licence-1, `bnD_KQ…`; until then it was the dev licence key): `sign --key` refuses the dev licence key, and a server refuses a key the block doesn't list, **except the dev key outside Vercel** (`licenceSetupFrom`), so `pnpm web:dev` and e2e:web's `next start` still sign with the dev key. Their TVs verify those tokens only under a config that lists the dev key: the e2e's own (`lockingLicence`, `webEveryTv`, served through the front or the config server); under the committed config a dev token is dropped and the TV goes on as `exempt` (no rule).

**The LG's lock rule** (RELAY step 75a1; Omar's decision 3): add it only once LG has answered the ticket (`Lablo-docs/store/payments-questions.md`) and Paymentwall's project is live with `REVENUE_PAYMENT` in its custom pingback parameters (web.md, "Paymentwall"). Until then no rule names `webos`, so every LG is `exempt`. The rule, first in `rules` (the first that matches decides), with the countries LG and Paymentwall cover:

```json
{ "id": "webos-paymentwall", "match": { "platform": "webos", "countries": ["US", "AE", "SA"] }, "lock": true, "from": 1798761600000 }
```

`from` is the day the lock comes on (epoch ms; the example is 2027-01-01 UTC): an LG first seen before it gets the whole trial from that day. To switch it off again, set `"lock": false` (ADR-016: an LG whose trial began reads `exempt` while no locking rule matches it, and the same trial counts on if the lock comes back).

**With the lock off, a TV still needs us once every `trialDays`** (step 98b2): 42 days with neither a licence answer nor a config fetched from lablo.net, and it shows the card that says Lablo needs the internet. Its next config or check lifts it, so the switch-off above works even while the licence service is down.

**The website's QR on the Buy screen** (RELAY step 78w4b1; ADR-016 §C): `licence.web`, a list of `{id, match, on}` beside `rules`. The first rule that matches a TV decides; none, or no list, means the Buy screen offers no QR. Switch it on for a store only once that store allows a licence bought elsewhere (the store tickets' Q3). For example, LGs in two countries on, the rest off:

```json
"web": [{ "id": "lg-gcc", "match": { "platform": "webos", "countries": ["AE", "SA"] }, "on": true }, { "id": "rest", "match": {}, "on": false }]
```

`verify` prints "The website's QR: 2 rules (1 that shows it)." (or "no rules, so no TV shows it"). `sign` refuses a `web` rule id used twice and a `web` rule after one that matches every TV, as for `rules`. The server doesn't read `web`: it sells wherever a country has a price and Lablo is offered (runbook web.md).

**Where Lablo is offered:** `offer`, the open countries as ISO 3166-1 codes (1 to 249, each once):

```json
"offer": { "countries": ["AE", "EG", "SA", "US"] }
```

No list, or a country not known, counts as offered (`offeredIn` in `packages/protocol/src/rules.ts`). In a country off the list:

- **The server** (`not_offered`, 403) refuses a website order, a payment start, Samsung's product list and the first check of a TV it doesn't know. It never refuses what was paid before: the pingbacks, a redeem and a known TV's check don't read the list.
- **A new TV** whose own store is there stops at setup after the language. The TV reads its store's country at each start and each licence check (`apps/tv/src/data/offered.ts`).
- **A TV set up before** goes on playing, with its licence. It sends no usage report, backup or sync, and those three rows say why; a "no" to the backup still deletes our copy.

`sign --key` refuses a config without `offer`, the committed one and an emergency block's included, and `release:check` names it. The committed `config.json` has none until the owner's list exists, so list the countries before the next production signature. Each of them also needs its own prices (admin.md, "Prices"). On the desktop, `pnpm dev` with `?store-country=SA` gives the TV's store country.

**The dev rule lives in the tests, not here** (RELAY step 78w4b2b): the committed `config.json` has no `web` list, so it stays safe to sign with the production key at step 34. The e2e's own configs turn the QR on (`webEveryTv` in `tools/engines/src/licence-stand-in.ts`, signed with the dev key by the e2e config server and the API front). So the desktop app (`pnpm dev`) shows no "Buy on your phone"; to see it, run `pnpm exec playwright test e2e/licence-phone.spec.ts --headed --workers=1` (about 1 min), or the phone's side against the real API: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/licence-phone-api.spec.ts --headed --workers=1`.

## Commands

| Command | What it does |
|---|---|
| `pnpm sign-config keygen --out <file>` | A new 32-byte signing seed in `<file>`, which must be **outside the repo** and must not exist yet. Prints its public key. |
| `pnpm sign-config pubkey --key <file>` | Prints a seed file's public key. |
| `pnpm sign-config sign --key <file>` | Dates `config/config.json` (`issuedAt` now, `expiresAt` in 180 days; `--days N` for 1 to 400), checks it and signs it into `config/config.signed.json`. The key must be one of `keys.json`'s production keys. |
| `pnpm sign-config sign --dev` | The same with the dev key, allowed only while there are no production keys. |
| `pnpm sign-config sign --key <file> --in <draft> [--out <file>]` | The same for a draft downloaded from the admin panel's control room (RELAY step 94g1): signs it into `--out`, by default the draft's name with `.signed.json` (`draft.json` gives `draft.signed.json`), and leaves `config/` alone. Paths are relative to the repo's root. It refuses `--out` without `--in`, the draft itself or a `config/` file as `--out`, and a draft with dates (the panel's download has none). Upload the signed file on the panel's control room page. |
| `pnpm sign-config verify` | Checks `config.signed.json`: a trusted key's signature, a valid doc, the same doc as `config.json`, not expired. Prints the days left. |
| `pnpm sign-config block <host>...` | Adds the hosts' hashes to `config.json`'s blocklist (sorted, no duplicates). |
| `pnpm sign-config unblock <host>...` | Takes them out. |

`sign` refuses a doc the schema (`configDocSchema` in `@lablo/protocol`) refuses, a production
doc without `offer` ("Where Lablo is offered" above), a field the
schema doesn't know (a typo would otherwise be silently dropped), dates already in `config.json`,
and a blocklist that isn't sorted and unique.

## Changing the config

1. Edit `config/config.json` (or run `block` / `unblock`).
2. `pnpm sign-config sign --key <seed file>` (before step 34: `--dev`).
3. `pnpm sign-config verify`.
4. Commit both files in a PR; `pnpm test` checks them again. The change is live once the backend is
   deployed (step 34 on): the TVs pick it up at their next launch or 6-hourly refresh (step 30b).

**Re-sign before it expires.** A signature holds 180 days by default; `verify` prints the days
left. The TV refuses a config that arrives already expired (step 30b), so an expired committed
file means new installs get the defaults (nothing killed, nothing blocked). Re-signing an unchanged
config is a normal change: sign, verify, commit.

## The doc

```json
{
  "v": 1,
  "minVersion": { "webos": "1.2.0" },
  "kill": [
    {
      "id": "gcc-maintenance",
      "match": { "platform": "tizen", "versions": { "max": "1.0.3" }, "countries": ["AE", "SA"] },
      "mode": "notice",
      "message": { "en": "Lablo 1.0.4 fixes playback on this TV. Update it from the store.", "ar": "..." }
    }
  ],
  "blocklist": { "salt": "<fixed, never change it>", "hashes": ["<43 characters>", "..."] },
  "flags": { "newGuide": true },
  "tunables": { "liveBufferSeconds": 4 },
  "testStream": { "url": "https://<Lablo's storage>/test/pattern.m3u8" },
  "speedTest": { "url": "https://<Lablo's storage>/test/speed-25mb.bin", "bytes": 25000000 }
}
```

- **`kill` rules** match when every condition they have holds (`platform`, an inclusive version
  range, a country list from the request's geo header); a rule with no conditions matches
  everyone. Modes, weakest to strongest: `notice` (shown once per rule `id`; it needs a
  `message`), `block-new-sources`, `disable-playback`, `disable-app`. The message is the doc's own,
  in English and Arabic, plus `fr` and `es` when given (step 94h1): a TV in French or Spanish
  shows its own language's text, or the English when the message has none. Apps before 1.1 drop
  `fr`/`es` (unknown fields) and show the English. What the TV shows for each: "What the TV
  shows" below.
- **`minVersion`** per platform: older apps ask to be updated.
- **`blocklist`:** `hashes` are `b64url(SHA-256(salt + host))` of the blocked hosts; the TV hashes a
  source's host and each parent domain, so blocking `example.com` blocks `tv.example.com` too. The
  doc never names a domain. **Keep the plain list of blocked hosts offline** (with the orders behind
  them): the repo has only hashes, so the list can't be rebuilt from it. The panel's takedown
  register keeps the host each notice names in the main database (only the panel reads it:
  [admin.md](admin.md), "Takedowns"), which is the record of why a host is blocked. **Never change the salt**:
  every hash would have to be made again from that plain list.
- **Hosts** (`blocklistHost`): lowercase ASCII, one trailing dot dropped, `[...]` around an IPv6
  address; a port, path or login is refused. Give a non-ASCII name in its `xn--` (punycode) form.
  IP addresses are taken as written (`127.1` is not `127.0.0.1`).
- **`testStream`** (step 40b, optional): Lablo's own test pattern with a tone, which Settings ›
  "Check the connection" offers to play ("Test stream") when the doc names it. `sign` takes only
  an `https://` link (every TV plays it from Lablo's storage; the e2e stand-in's http link to the
  mock is for tests). The committed config names none until step 34 hosts the file. Played as a
  file (`vod`): a file ends with "The test stream has ended.", a live stream plays on.
- **`speedTest`** (step 64a, optional): Lablo's speed test file, which Settings › "Check the
  connection" downloads for up to 8 s to read the connection's speed (its line: "What the TV
  shows" below). `bytes` is the file's exact size, 1,000,000 to 50,000,000, and the most a TV downloads.
  `sign` takes only an `https://` link. Nothing is sent back. The file on Lablo's storage:
  - **random bytes** (incompressible): `head -c 25000000 /dev/urandom > speed-25mb.bin`. 25 MB
    lasts the 8 s at 25 Mbit/s, the 4K line, so a slower link always reads its own speed;
  - served with **`Access-Control-Allow-Origin: *`** (the desktop app's XHR is cross-origin and
    fails as a network error without it; an engine that enforces CORS on a TV would too) and a
    browser cache lifetime of zero (`Cache-Control: no-store` to the TV);
  - the TV adds `?t=<time>` to the link, so its own cache never answers. **The CDN's cache key
    must ignore the query string** on this path, or every test pulls the file from the origin
    (still a measurement, of the origin rather than the edge);
  - the mock serves one for dev and e2e: `http://127.0.0.1:<port>/speedtest/<bytes>[?kbps=N]`
    (paced at N kbit/s at most);
  - where it goes, with the test stream: R2's public bucket behind Lablo's custom domain, and how
    to check its cache and CORS: web.md, "Deploying" (step 65b).
- Unknown fields are refused by `sign` and stripped by older apps; a change older apps must not
  misread needs a new `v` (they refuse it and keep their cached config).

## The keys

- **The dev key:** its seed is SHA-256 of `lablo.config.dev-key.v1`, public on purpose. Dev and test
  builds trust it; a store build never does (step 30b). While `keys.json` has no production keys,
  the committed config is dev-signed.
- **The production keys** are Omar's. Their seeds never enter the repo, a chat or a CI secret:
  `keygen` refuses a path inside the repo, and signing happens on his machine.

### The key ceremony (step 34, Omar)

1. On his own machine, outside the repo folder: `pnpm sign-config keygen --out <folder>/lablo-config-1.seed`,
   then the same for `lablo-config-2.seed`. Each prints its public key.
2. Store each seed file's one line in the password manager (one entry per key: "current" and
   "next") and on paper (the 43 characters after `lablo-config-seed-v1:`). Then delete the files, or
   keep them only on encrypted offline storage.
3. Give Claude the two **public** keys (safe to paste); they go into `keys.json`, current first.
4. Sign the production config himself: `pnpm sign-config sign --key <file of key 1>` (the seed file
   back from the password manager for the moment), `pnpm sign-config verify`, and commit
   `config.signed.json` with `keys.json`. From then on `verify` and `pnpm test` refuse a dev
   signature.

### Rotation

The apps embed both production keys, so either can sign. If the current key is lost or exposed:
sign with the next key at once (the apps already trust it); make a new "next" key; ship app
versions that embed the remaining good key and the new one; take the old key out of `keys.json`
once those versions have replaced the old ones. Until then, apps that still trust an exposed key
accept a config it signs, which matters only to someone who can also answer for the API host.

## `GET /v1/config`

`{"doc": "<the signed text>", "sig": "<base64url>", "country": "AE" | null}`, status 200.

- `doc` and `sig` are the live config's ("Releases" below); its fallback is `config.signed.json`,
  bundled into the function at build time. The function checks the file's shape when it loads.
- `country` comes from Vercel's `x-vercel-ip-country` header when it is two capital letters, else
  `null` (locally there is no such header). It isn't signed: it only picks which kill rules apply,
  and it comes over HTTPS.
- `cache-control: private, max-age=300`: a TV may keep the answer 5 minutes, a shared cache never
  (architecture.md §3.2 said "5-minute CDN cache", but the answer carries the caller's country);
  `access-control-allow-origin: *` (a public document, read without credentials, so the desktop
  dev app on another origin can read it).

Try it: `pnpm build:web`, `pnpm --filter @lablo/web start`, then
`curl -H "x-vercel-ip-country: AE" http://localhost:3100/v1/config`.

**Releases (steps 94f1 and 94g1).** Since 94f1 `doc` and `sig` are the live config's
(`apps/web/src/server/live-config.ts`): the newest `ConfigRelease` that passes its checks, or the
bundled file when that is newer. The control room's upload takes a file from `sign --in` only if
(`checkUpload`, 94g1; the panel's write is 94g3):
- it is signed with a production key, never the dev key, even outside Vercel;
- its doc passes the schema and keeps the trial's days;
- it keeps every token key of the bundled file (the panel holds no licence key, and the site
  refuses a licence key the bundled file doesn't list);
- it hasn't expired, it is newer than the live config and the bundled file, and it was issued at
  most a day ahead of the server's clock.

## On the TV

What the TV does with the answer (`packages/data`, step 30b1; the config worker and the app's
schedule, step 30b2; the test plumbing, step 30c1; the enforcement comes with steps 30c2 and 30c3):

- **When** (`apps/tv/src/data/config-schedule.ts`): a config worker runs after the start's first
  screen has painted (never before it, never waited for), then 6 h after a run that brought a new
  doc, or 30 min after one that didn't (offline at boot, a time limit, a refusal) or whose worker
  died. A run that falls due while the app is hidden happens when it is visible again; a TV that
  slept past the due time runs one as it wakes. One run at a time.
- **The config worker** (`@lablo/data/config.worker`, 134 KB: the schemas and the signature
  check, which the main bundle can't take) starts for one run and is terminated after it. It reads
  the cached copy and sends its policy first (the app applies it at once), then fetches, and
  answers the fetched policy, or the cached one again with why. The app keeps the policy in a
  signal (`config.policy` in main.tsx); nothing shows it before step 30c.
- **The blocklist lives in the query worker** (`blocked(urls)`): it reads the salt and the hashes
  from the cached copy (no schema there: only the config worker writes that record, after its
  checks), when first asked and again after each config run (`reloadConfig`).
- **What the build embeds** (`tv-defines.config.ts`, read by tools/build and by Vite):
  - the keys: a TV build trusts `config/keys.json`'s production keys, or the dev key while there
    are none, **never both** (a build with production keys never trusts the dev key, whose seed is
    public); the desktop dev app (`pnpm dev`, the e2e tests) trusts both;
  - the API base: `http://127.0.0.1:3100` (the local backend) until step 34 sets the production
    domain in `PRODUCTION_API_BASE`. On a TV that address is the TV itself, so the fetch fails and
    the defaults stay: harmless until step 34;
  - the version: `apps/tv/package.json`'s (the doc's `minVersion` compares with it).
- **Checking it locally:** run the backend (`pnpm --filter @lablo/web start` on port 3100, or any
  server answering `/v1/config` with a dev-signed answer and `access-control-allow-origin: *`),
  then `pnpm dev`: after the first screen, the app's IndexedDB (`lablo`, store `kv`, key
  `config`) holds the copy. Without a backend the fetch fails quietly (the worker's failed
  request isn't a page console error).
- **Pointing a run at another server** (step 30c1): `?api=<origin>` (before `source`), for example
  `http://localhost:5173/?api=http://127.0.0.1:8099`. Only an origin is taken
  (`http(s)://host[:port]`, one trailing slash dropped). The desktop dev app takes any origin; a
  TV build only one on the device itself (`127.0.0.1`, `localhost`, `[::1]`), so a store build's
  address can't point the app at another server. Anything else keeps the build's base.
- **The backup in a test** (step 32c2): the dev app with `?device=<any id>&api=<origin>` looks for a backup at a start with no profile (the e2e's config server answers the backup routes from `BackupStandIn`); `window.__LABLO_TEST__.uploadBackup()` sends one now, and `backupIdle()` says no backup worker runs.
- **Reading the policy and refreshing now** (step 30c1, every build): `window.__LABLO_TEST__.config()`
  gives the last answer as plain data (`status`, `failure`, `issuedAt`, the kill rule's `id` and
  `mode`, the notices' ids, `updateRequired`; `null` before the first and on the developer
  screens), and `refreshConfig()` runs the schedule now (`refreshNow`: after the run in progress,
  if any; the schedule then counts from its end) and resolves with that run's answer. A changed
  config served by a test arrives without waiting 6 h.
- **The hello screen's config rows** (`?screen=hello`, a developer screen with no schedule): one
  config run with the build's request and `?api=`, shown as `config-status` (`ok: fresh, issued …,
  nothing killed, no notices`; `ok: cached (<why>) …`; `none: <why> (nothing killed, nothing
  blocked)`; with `data-status`, `data-failure`, `data-kill`, `data-notices`), then the query
  worker's `blocked` for each `?check=<url>` (repeatable, percent-encoded, before `source`) as
  `blocked-status` (`ok: blocked, allowed`, `data-blocked="true,false"`). The old-engine harness
  checks them on Chromium 68 (53 and 56 too until step 61b) against a config it serves (runbook old-engines.md, item 4),
  and `e2e/config.spec.ts` in current Chromium.

- **Taking an answer** (`checkConfigResponse`): JSON, `configResponseSchema`, the signature against
  the keys the build embeds, the signed text's JSON, `configDocSchema`. Refused when it has expired
  (`now > expiresAt`: an old signed doc replayed) or is older (`issuedAt`) than the TV's cached copy.
  An equal `issuedAt` is taken (it refreshes the country). A TV clock running behind refuses
  nothing: an `issuedAt` in the TV's future is fine.
- **The fetch** (`ConfigService.refresh`): `GET <api>/v1/config`, the whole answer within 3 s and at
  most 4 MiB. A good answer replaces the cached copy (IndexedDB `kv`, key `config`: the exact text,
  the signature, the country, when it was fetched). On any failure (network, time limit, status,
  size, any refusal) the cached copy stays in force; with none, the defaults: nothing killed,
  nothing blocked. If IndexedDB can't keep a good answer, it still applies until the app closes.
- **The cached copy** is checked again against the build's keys when it is read (a key rotated out,
  or a dev-signed copy once a build trusts only production keys, is deleted, so the query worker's
  blocklist drops it too), but never for its
  age: **an expired cached config stays in force** until a newer one arrives, so a kill rule can't
  lapse while a TV is offline. Re-signing on time still matters for new installs and wiped TVs.
- **The policy** (`configPolicy`): the strongest matching rule other than a notice, each mode
  including the weaker ones (`block-new-sources` < `disable-playback` < `disable-app`; the doc's
  first among equals), the matching notices in the doc's order, `updateRequired` below the
  platform's `minVersion`, the flags and tunables. A rule with `countries` needs a known country
  (an answer with `country: null` matches no such rule). The desktop dev app (`browser`) matches
  only rules without a platform and has no `minVersion`.
- **The blocklist** (`Blocklist`): the URL's host (any `scheme://`, the login, port, path, query and
  fragment dropped; for http, https, ws, wss and ftp a `\` is a `/`, as browsers read them), percent
  escapes decoded, then a Unicode host mapped as browsers map it (NFKC, lowercase, the ignored
  code points dropped, NFC, the ideographic dots) and each non-ASCII label written as `xn--`
  punycode, then the host form above, then the host and each parent hashed under the salt. So
  `http://TV.Ｅｘample.com:8080/x` is blocked by `example.com`. It follows the current UTS #46
  (Unicode 17): it equals Node 24's `url.domainToASCII` wherever Node answers, except for letters UTS #46 case-folds beyond
  lowercase (Greek letters with an iota subscript, the lunate and mathematical sigmas, the old
  Cyrillic variants U+1C80 to U+1C88, Cherokee): for a host written with those, the TV's `xn--`
  form differs from Node's, and a block on Node's form misses it. A Latin host never has them. An
  IP address is taken as written, and a URL without a host blocks nothing.

## What the TV shows

The gate (step 30c2a, `apps/tv/src/gate/`) covers onboarding and the live screen, whatever shows,
and takes every key while it is up. `block-new-sources` and `disable-playback` work inside
onboarding and the player (step 30c2b). The blocklist works in the data engine (step 30c3a) and in the player (step 30c3b). Each mode includes the ones below it: `disable-app` also
stops plays and adds, and `disable-playback` also stops adds.

- **`disable-app`:** a full-screen "Lablo is unavailable" with the rule's message (without one,
  "Lablo can't be used on this TV right now.") and "Close Lablo"; OK or Back closes the app. The
  player closes and the catalog refreshes stop. The TV keeps fetching the config every 6 h (and
  at each start), so a signed doc without the rule gives the app back where it was.
- **Below `minVersion`:** a full-screen "Update Lablo" with this version and the one needed, and
  "Close Lablo". `disable-app` shows instead when both apply.
- **`notice`:** a dialog, "A message from Lablo", with the rule's message and "OK"; OK or Back
  closes it. It shows once per `id` on each TV (the profile's `noticesShown` keeps the latest 100):
  **to show a changed notice again, give it a new id.** Several notices show one after another, in
  the doc's order, after the two screens above. **A notice without a `message` never shows.**
- **`block-new-sources`:** onboarding's "Add source" (once the form's own checks pass) says at
  once "Couldn't add <name>" with the rule's message (without one, "Lablo isn't adding new sources
  right now. Try again later."), with "Edit details" and "Try again". Nothing loads and nothing is
  kept. "Try again" asks again, so a refresh that lifts the rule lets it through. A source that
  was already loading when the rule arrived finishes. Onboarding is the only way to add a source
  so far.
- **`disable-playback`:** every play (a channel, a zap, a number, the previous channel, catch-up,
  the start's last channel, a movie, an episode, "Resume", the next episode) shows the player's
  card "Playback is turned off" with the rule's message (without one, "Lablo isn't playing
  anything right now. Try again later.") and one button, "Channels" (or "Back" for a movie),
  instead of the stream. A stream playing when the rule arrives stops (a movie's place is kept)
  and the card shows. A refresh that lifts the rule changes nothing on screen by itself: the next
  channel or movie chosen plays. At a start whose cached copy carries the rule, the last channel
  may begin to play for a moment before the cached policy stops it (the config never delays the
  start).
- **The blocklist at add and on refresh** (step 30c3a): the data engine checks a source's server
  (an Xtream login's server, an M3U link's host, with each parent) before every catalog refresh,
  and each guide's link before reading it. So:
  - onboarding's "Add source" on a blocked server says "Couldn't add <name>" with "This server
    can't be used with Lablo." (`data-code="blocklisted"`), with "Edit details" and "Try again";
    nothing loads and nothing is kept;
  - a source added before its server was blocked keeps its channels and films but is no longer
    refreshed (the schedule tries again every 2 h, so a lift is picked up within 2 h, or at the
    next start), and its guides on that server are no longer read (their stored programmes stay);
  - **Settings → Sources** lists each source with its server (host and port only) and when it
    was last updated; a blocked one says "Not updated since <day>, <time>: this server can't be
    used with Lablo.". **Settings → Guide sources** says "Not read: this server can't be used with
    Lablo." for a guide on a blocked server;
  - if the TV can't read its cached config (a broken database), nothing counts as blocked.
  - **Not covered:** the host an M3U link redirects to (the download follows redirects).
- **The blocklist before playing** (step 30c3b): the player checks each stream's server (with each
  parent) before it opens it, whatever the play (a channel, a zap, a number, the previous channel,
  catch-up and its seeks, the start's last channel, a movie, an episode, "Resume", the next
  episode, and every retry). So a source on an allowed server whose streams are on a blocked one
  adds and refreshes, but its streams don't play. So:
  - a blocked stream shows the player's card "Can't play this" / "Its server can't be used with
    Lablo." (`data-rule="BLOCKLIST"`) with one button, "Channels" (or "Back" for a movie), over
    black, instead of the stream;
  - **a refresh that blocks the server of the stream playing stops it** (a movie's place is kept)
    and the card shows: the player asks again at each config answer;
  - a lift changes nothing on screen by itself: the next channel or movie chosen plays;
  - on Samsung (Tizen), the server a stream redirects to (the player's redirect probe) is checked
    too, before it plays;
  - the check is quick but not instant, so a blocked channel has already become the last channel:
    the next start shows the card for it until another channel is chosen;
  - if the TV can't read its cached config, nothing counts as blocked;
  - **Not covered:** on LG (webOS) and the desktop the TV follows a stream's redirects itself, so
    only the stream's own link is checked; an HLS stream's playlists and segments on other
    servers; a movie's subtitle files.
  - **To measure on the LG** (legal Task 13 step 3; at the next TV session, docs/runbooks/tv-session.md):
    whether the app can see where a stream's redirect lands before it plays: play a mock stream
    that redirects (`pnpm mock`, a stream link with `?mock_fault=redirect:hops=1,host=<a second
    name>`, docs/runbooks/mock-provider.md) and record what `<video>.currentSrc`,
    the media events and a `fetch(url, { method: 'HEAD', redirect: 'manual' })` from the app
    show. Write the result here: "seen, by …" (then the check can cover it, as Tizen's probe
    does) or "not seen" (it stays not covered). Not measured yet.
- **How often the TV reads the config, and what more often would cost** (legal Task 13 step 3;
  worked out, nothing changed): each read is one `GET /v1/config`, one function call on Vercel
  and one answer of about the signed file's size (the committed `config/config.signed.json` is
  611 bytes; a doc with a long blocklist or kill list grows by its lines). Per 10,000 TVs that
  run all day: every 6 hours (today) is 40,000 calls a day, about 1.2 million a month; every
  hour, 240,000 a day, about 7.2 million a month; every 15 minutes, 960,000 a day, about
  29 million a month. Bytes stay small (7.2 million × 1 KB is about 7 GB a month); the calls
  are what count against the plan, so read the Vercel plan's included function calls and
  their price per million on the Usage page before changing the 6 hours. A TV that starts
  reads the config at once in any case, so a new block reaches most TVs at their next start;
  a TV playing for hours waits up to 6 hours today.
- **The connection speed** (step 64b): with `speedTest` in the doc, Settings › "Check the
  connection" has a "Connection speed" line after the internet's, and lists one source fewer.
  Once the providers' servers have answered, the TV downloads the file for up to 8 s
  ("Measuring…" with a bar), then shows the speed ("42 Mbit/s") and what it is enough for: 4K
  from 25 Mbit/s, HD from 10, SD from 3, below that "Too slow for smooth video". A failure says
  "Couldn't measure it" with the status, "Couldn't reach the server", or "No answer within 8
  seconds". Offline nothing is measured. "Check again", leaving the page and the test stream stop
  the download. It is not playback, so `disable-playback` keeps it. Nothing is sent back.
- **The test stream** (step 40b): with `testStream` in the doc and no `disable-playback` (or
  stronger) in force, Settings › "Check the connection" has a "Test stream" button and line. The
  button plays the link on the app's own player, as a channel plays, under a bar ("If you see the
  picture and hear the sound, this TV and Lablo play video.", or "Didn't play" with the player's
  code) with "Close". Back on the page, the line says whether it played, and the verdict reads it:
  a failed test says Lablo's test stream didn't play on this TV; a played test with the last
  channel failed by the provider says the problem is with the provider's streams. The test's
  plays stay out of "Last stream" and telemetry. A `disable-playback` arriving during a test
  doesn't stop it (Lablo's own stream); the button is gone at the next check.
- **The language:** the one the user picked (else the TV's); the rule's message in it, English for
  any language but Arabic.
- **Trying it locally:** start a stand-in server that answers `GET /v1/config` with a dev-signed
  answer (`e2e/config-server.ts` with `devSignedAnswer` from `tools/engines/src/config.ts`), open
  the dev app with `?api=<its origin>`, then `window.__LABLO_TEST__.refreshConfig()` in the console
  after changing what it serves. The desktop dev app has no `minVersion` (it is the `browser`
  platform): try the update screen with the built webOS bundle from `file://` and `?api=` on
  127.0.0.1 (e2e/config-gate.spec.ts does both; e2e/config-modes.spec.ts the two modes inside
  the app; e2e/config-blocklist.spec.ts the blocklist at add and on refresh, with the mock
  provider's `127.0.0.1` on it; e2e/config-blocklist-play.spec.ts before playing, with an M3U link
  on `localhost` whose streams are on `127.0.0.1`; e2e/connection-check.spec.ts the test stream's
  button and a failed test, e2e/player-media.spec.ts a played one, with a `testStream` naming the
  mock's first channel). `pnpm dev` against apps/web shows no "Test stream" until the committed
  config names one (step 34): try it with the stand-in and a `testStream` naming a mock channel's
  `.m3u8` (`http://127.0.0.1:<mock port>/live/<user>/<password>/101.m3u8`).

## Gotchas

- **`config.json`'s formatting is the tool's** (`JSON.stringify(…, null, 2)` and a newline): the
  committed-file test checks it, so `block` and `sign` never leave stray diffs.
