# Runbook: the backend (`apps/web`)

The backend is a Next.js app (App Router, route handlers on Vercel) over Postgres through Prisma
(docs/architecture.md §3). Until RELAY step 34 it runs **only on this machine and in CI**: there is
no production database and no deploy yet.

What it will serve (architecture.md §3.2): the signed config (step 30), the pairing relay and the
phone page `/p` (step 31), the encrypted backup (step 32), telemetry and diagnostics (step 33).
What it serves now: `GET /v1/health` (step 29a), `GET /v1/config` (step 30a: the committed signed
config and the caller's country; see [config.md](config.md)) and the pairing API's eight routes
(step 31a, "Pairing" below) and the phone page `/p` (step 31b, "The phone page" below; the TV's
screen comes with 31c). What it has ready for the later steps
(step 29b2a): the messages' schemas in `@lablo/protocol`, and the blob store and rate limiter
interfaces with their in-memory fakes (below). It imports `@lablo/protocol` and `@lablo/crypto`
(workspace dependencies, compiled by Next through `transpilePackages`).

**It never fetches a user-supplied URL and never relays a stream** (ADR-005). The lint enforces it:
see "No outbound network" below.

## Commands

| Command | What it does |
|---|---|
| `pnpm web:db` | Starts the local Postgres 17 in Docker (`apps/web/docker-compose.yml`) on `127.0.0.1:54329` and waits until it is ready. The data stays in the `lablo-web_postgres` volume. Needs Docker Desktop running. |
| `pnpm web:db:down` | Stops it, and the stand-ins (the volume stays; `docker compose -f apps/web/docker-compose.yml down -v` deletes the data too). |
| `pnpm web:stand-ins` | Starts the production services' stand-ins (step 65a): an S3 server on `127.0.0.1:54330` and Redis behind an Upstash-style REST API on `127.0.0.1:54331`. `LABLO_STAND_INS=1 pnpm test:web` then runs the R2 and Upstash adapters' contract against them ("The production adapters" below). |
| `pnpm web:r2-config --origin https://<host> --out <dir>` | Writes the R2 buckets' lifecycle and CORS files for wrangler and prints the commands that apply them (step 65b, "Deploying" below). It changes no bucket. |
| `pnpm licence <command>` | The licence's admin CLI (step 71d): vouchers, refunds, seat resets and lookups against `DATABASE_URL`'s database; writes are dry runs until `--yes`. See [licence.md](licence.md). |
| `pnpm web:dev` | `next dev` on http://localhost:3100. |
| `pnpm build:web` | `next build` (Turbopack). |
| `pnpm --filter @lablo/web start` | `next start` on port 3100, after a build. |
| `pnpm test:web` | The tests that need the database (`apps/web/test/*.web.test.ts`, `vitest.web.config.ts`). Each run drops, creates and migrates `lablo_test` first, so it never touches the development database `lablo`. |
| `pnpm e2e:web` | Against `next start` on port 3101 and a fresh `lablo_e2e` database (`playwright.web.config.ts`; the price book's own server on port 3103 has a fresh `lablo_e2e_book`, step 94e1): the phone page in a phone-sized Chromium (`apps/web/e2e/`, project `phone`), and the TV's pairing screen in its dev app on port 5393 (`e2e/pairing-api.spec.ts`, project `tv`, step 31c3). Needs `pnpm build:web` first and `pnpm web:db` up. |
| `pnpm verify:web` | `test:web`, `build:web`, then `e2e:web`. CI's `web` job runs the same. |

`pnpm lint`, `pnpm typecheck` and `pnpm test` cover `apps/web` too (its unit tests need no
database: `apps/web/test/*.test.ts`, and `test/lint-web-outbound.test.ts`).

## First time on a machine

1. `pnpm install`. The app's postinstall runs `prisma generate` into `apps/web/src/generated/prisma`
   (gitignored). Run `pnpm --filter @lablo/web exec prisma generate` by hand after a schema change.
   The app's `build` script runs `prisma generate` too: Vercel restores `node_modules` from its
   cache, so its install runs no postinstall (the deploy of d775123 failed on the missing client).
2. `pnpm web:db`.
3. Copy `apps/web/.env.example` to `apps/web/.env` (gitignored). It holds only
   `DATABASE_URL=postgresql://lablo@127.0.0.1:54329/lablo`.
4. `pnpm --filter @lablo/web exec prisma migrate deploy` (the development database), then
   `pnpm web:dev` and open http://localhost:3100/v1/health: `{"ok":true,"db":"up","blobs":"up","limiter":"up"}` (the memory fakes, without the R2 and Upstash names).

**No password exists anywhere.** The local Postgres listens on 127.0.0.1 only and trusts its
connections (`POSTGRES_HOST_AUTH_METHOD: trust`), and CI's service container does the same. The repo
is public and holds no credentials (CLAUDE.md "Legal guardrails"). Production's URL (Neon, step 34)
will live only in Vercel's settings and in a gitignored `.env`, which Omar fills in himself.

## The database

- **Prisma 7.** The client is Rust-free: the `prisma-client` generator writes TypeScript, a wasm
  query compiler runs the queries, and node-postgres connects (`@prisma/adapter-pg`). The CLI's
  schema engine (`schema-engine-windows.exe`, from `@prisma/engines`' postinstall, allowed in
  `pnpm-workspace.yaml`) runs the migrations; it starts under Smart App Control (checked 2026-11-16).
- **`apps/web/prisma.config.ts`** holds the URL (Prisma 7 keeps it out of the schema): the
  environment's `DATABASE_URL`, or else `apps/web/.env`. Without either, `prisma generate` still
  works (no datasource needed).
- **The tables** (`apps/web/prisma/schema.prisma`, architecture.md §3.2–3.4): `PairSession`,
  `Backup` (the metadata; the envelope goes to R2), `TelemetryEvent`, `DiagReport`. Steps 31–33
  change their own table with their own migration. Step 71a adds the licence's five: `Trial`,
  `Household`, `Seat`, `Licence`, `Voucher` ("The licence's tables" below). Step 78a2a adds
  `RemoteCode`, the typed code's registry ("The remote page" below).
- **Never a column for an IP address, a URL, a host, a device id or a credential.**
  `database.web.test.ts` splits every column's name into words and rejects those
  (`FORBIDDEN_COLUMN_WORDS` in `apps/web/test/web-db.ts`).
- **A secret is kept only as its hash** (step 71a). A column named for one (`secret`, `auth`,
  `token`, `receipt`, `voucher`, `code`, `key`, or `tv` with `id`) must end in `Hash`
  (`plainSecretColumn`). `DiagReport.code` is the one exception the test lists.
- **A rule Prisma's schema can't say** (a CHECK) is written by hand at the end of the generated
  migration, named `<Table>_<rule>`, with a test that has Postgres refuse a broken row by that
  name. The drift check doesn't see a CHECK, so only that test holds it.
- **A schema change:** edit `schema.prisma`, start `pnpm web:db`, then
  `pnpm --filter @lablo/web exec prisma migrate dev --name <what-changed>`. It writes
  `prisma/migrations/<timestamp>_<name>/migration.sql` and applies it to the development database.
  Commit the migration. `pnpm test:web` fails while the schema and the migrations differ (the drift
  check: `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`).
- **Production migrations** (Neon, from step 34) need Omar's one-word OK each time, and a schema
  query afterwards (RELAY "Definition of done", item 3). Never point `DATABASE_URL` at production
  from this machine without it.

## `GET /v1/health`

`{"ok":true,"db":"up","blobs":"up","limiter":"up"}` with status 200 when the database answers
`SELECT 1`, the blob store answers its `ping()` and the rate limiter answers its own (step 65b),
each within 2 s (`HEALTH_TIMEOUT_MS`, all three at once). Anything down gives 503 with that part
`"down"`. Never cached (`cache-control: no-store`).

- **The answer never says why.** The server log gets only what is down and the error's kind
  (`health: the database is down (ECONNREFUSED)`, Prisma's `P2010`, `health: the blob store is down
  (R2_HTTP_403)`), because a driver's message can name the host. A missing `DATABASE_URL` is
  "down" too, and so are both services when `createServices` refuses (Vercel without their env).
- **The pings:** the memory fakes answer at once. R2: a signed GET of `health/ping`, a key nothing
  writes; a 200 or a 404 for the object is up, `NoSuchBucket` is `R2_NO_BUCKET`, a wrong or
  revoked key `R2_HTTP_403`. Upstash: `PING` answers `PONG`; a wrong token is `UPSTASH_HTTP_401`.
- **Each answer is reused for 10 s per instance** (`SERVICES_CHECK_REUSE_MS`; requests during a
  check share it). The route is public, and each check costs an R2 read, an Upstash command and a
  query: this caps them at one each per instance every 10 s, however often it is asked (the
  database's since step 98d1). So a part that comes back shows up within 10 s.
- **`limiter: "down"` doesn't stop the API** (step 98d1): the limits are then counted in each
  instance's memory (the log says `rate limiter: the shared one failed, counting here`), and only
  the email sign-ups wait, with a 503. Look at Upstash's console: the month's commands, then the token.
- **On a bigger Upstash plan,** raise `SHARED_ASKS_A_DAY` and `SHARED_ASKS_A_CALLER`
  (`layered-rate-limiter.ts`): they are set for the free plan's 500,000 commands a month.

## Under construction: the public site's switch

Until Omar says "publish" (2026-12-16), lablo.net shows "Lablo, under construction" at every page's
address and says nothing about the app. The site goes on being built, merged and deployed behind it.

- **The switch:** `SITE_PUBLISHED` in `apps/web/src/server/site-gate.ts`, read by `apps/web/src/proxy.ts`
  before any page or picture. **To publish:** set it to true in a PR, on Omar's word only. No Vercel
  setting opens the site.
- **Open while it is closed:** `/v1/*` (the TV app, the stores, the cron job), but not the email sign-up
  (`POST /v1/subscribe` answers 404); the stop links of mails already sent, with their token.
- **The private preview:** `https://lablo.net/?preview=<key>` opens the whole site in that browser for 180
  days, the phone pages behind a TV's QR codes too. The code holds only the key's hash; the link is in
  Omar's private checklist. A new key is a new `PREVIEW_HASH`.
- **A live check of a page after a merge** needs that link. `/v1/health` doesn't.
- **On this machine:** `pnpm web:dev` shows the site. A built one (`next start`) is closed without
  `LABLO_SITE_OPEN=1`, which the e2e's servers set; one more server (port 3104) stays closed for
  `apps/web/e2e/site-closed.spec.ts`.

## No outbound network

`eslint.config.js`'s `NO_OUTBOUND_RULES`, for every file in `apps/web` except its tests and e2e
specs:

- the globals `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` (also as properties of
  `globalThis`, `window`, `self`);
- the modules `http`, `https`, `http2`, `net`, `tls`, `dgram`, `dns`, `child_process` and `module`
  (with or without `node:`), and the HTTP client libraries (`undici`, `node-fetch`, `axios`, `got`,
  `ky`, `ws` and others), in static imports, `export … from` and `import()`, including paths inside
  them;
- CommonJS's `require` and `module`.

The database connection goes through Prisma and node-postgres, which the lint doesn't see (they
are libraries, and the URL is ours).

**Six files may call `fetch`** (`FETCH_ALLOWED_RULES`: everything else in the block still holds
there):

- `apps/web/src/phone/api.ts` (step 31b), the phone page's requests: it runs in the phone's browser
  and calls only relative `/v1/pair/` paths, plus the encrypted file's `PUT` to the presigned URL
  they answer (step 31d1: only one `presignedUrlSchema` takes, a `/dev/blob/` path on the same
  origin in development, R2's in production). The page's content security policy (`connect-src`)
  holds the browser to those origins (R2's from the build's `R2_ACCOUNT_ID`, step 65b).
- `apps/web/src/server/r2-blob-store.ts` and `upstash-rate-limiter.ts` (step 65a), each at the one
  origin its env names. A lint can't read a host built from env, so the hosts are pinned where they
  are built: `services.ts` builds R2's from the account ID (`<id>.r2.cloudflarestorage.com`) and
  takes only an https origin on `upstash.io` for Upstash, and `service-request.ts` checks every
  request's origin before `fetch` ("The production adapters" below).
- `apps/web/src/server/stores/samsung-dpi.ts` (step 71c1, ADR-016 §G), Samsung Checkout's DPI
  client: only Samsung's two hosts, `checkoutapi.samsungcheckout.com` (`PRD`) and
  `sbox-checkoutapi.samsungcheckout.com` (`DEV`), held as constants in that file and chosen by
  `SAMSUNG_DPI_ZONE`, never by a request; `service-request.ts` checks the origin before `fetch`.
  The rest of `stores/` may not call it.
- `apps/web/src/server/resend-sender.ts` (step 88a, decision 17), the mail provider: only
  `api.resend.com`, a constant in that file; `service-request.ts` checks the origin before `fetch`.
  Resend's own client (`resend`) is refused everywhere, like the other request libraries.
- `apps/web/src/server/ntfy-alert.ts` (step 88b), the mail warning's push to Omar's phone: only
  `ntfy.sh`, a constant in that file (`LABLO_ALERT_NTFY_URL` must be a topic URL on it);
  `service-request.ts` checks the origin before `fetch`.
- `apps/web/src/remote/relay-http.ts` (step 79c1), the helper page's requests to the relay, in
  the phone's browser, at the build's relay origin only (`/h`'s `connect-src`).

**One file may open a `WebSocket`:** `apps/web/src/remote/socket.ts` (step 77d2, `WEBSOCKET_ALLOWED_RULES`), the
remote page's socket, in the phone's browser, to the relay's origin the build names (`/r`'s `connect-src`).

`test/lint-web-outbound.test.ts` proves each form is rejected in `apps/web`, that `fetch` passes in
those seven files and fails beside them, that `WebSocket` passes in the socket file alone, and that the TV app, the mock, the tools and the tests are
left as they are.

## The blob store and the rate limiter (step 29b2a)

`apps/web/src/server/blob-store.ts` and `rate-limit.ts` (architecture.md §3.2, "Built in step
29b2a"): the interfaces and the memory fakes. The production adapters, R2 and Upstash, came in step
65a ("The production adapters" below).

- **`BlobStore`:** `put`, `get`, `delete`, `presignPut(key, size, ttlMs)` (exactly `size` bytes)
  and `presignGet(key, ttlMs)`, 1 s to 24 h. Large bodies never pass through the backend: the
  phone PUTs the encrypted M3U file to R2 and the TV GETs it from there. Keys are the server's
  own: a lower-case prefix and one to three base64url segments (`pair/<sid>/<id>`).
- **`MemoryBlobStore`:** in memory, so one process only: never in production. Its presigned
  URLs are paths on the API's own origin, `/dev/blob/<key>?m=…&n=…&e=…&s=…` (step 31d1:
  `DEV_BLOB_PATH`; the phone page and the TV resolve them against the address they reach the API
  at), and carry an HMAC under a secret made at start; `redeem(method, url, body?)` answers them
  as R2 would (403 for a changed, expired or other-method URL, 400 for a PUT of another length,
  404 for no object), and the development route `/dev/blob/[...key]` serves them (below, "The M3U
  file"). `keys()` lists what it holds (tests). The routes get one per process from `services()`
  (step 31a).
- **`RateLimiter`:** `limit(key, {limit, windowMs})` gives `{ok: true, remaining}` or
  `{ok: false, retryAfterMs}`; `retryAfterSeconds` makes the `Retry-After` header.
  `MemoryRateLimiter` keeps an exact sliding-window log in memory.
- **IP addresses:** a route limits on `rateKey(scope, ip, secret)`, an HMAC of the address under
  a server secret (at least 32 characters; from the environment in step 34), so neither the
  database nor the limiter's store ever holds an IP (architecture.md §3.2, "Retention").

The routes will check every body against `@lablo/protocol`'s schemas (zod), the same ones the TV
and the phone page use. When the first route imports a workspace package (step 30), add it to
`apps/web`'s dependencies and to `transpilePackages` in `next.config.ts`.

## The production adapters (step 65a)

R2 for the blob store and Upstash for the rate limiter, behind the interfaces above (architecture.md
"Built in step 65a"). No SDK: the vendors' clients make requests of their own, which the lint
couldn't see.

- **Which ones a process gets** (`services.ts` `createServices`): each real adapter when all its
  env names are set, the memory fake when none is; a partial set is an error naming the missing
  ones (names only, never a value). On Vercel (`VERCEL` set) it refuses unless both services and
  `LABLO_RATE_SECRET` are set, and the routes answer 503: a random secret per instance would give
  each instance its own keys in the shared limiter.

  | Name | What it holds |
  |---|---|
  | `R2_ACCOUNT_ID` | The Cloudflare account ID (32 hex characters). The S3 origin is built from it: `https://<id>.r2.cloudflarestorage.com`. **The build reads it too** (step 65b): the phone page's `connect-src` names that origin. |
  | `R2_BUCKET` | The bucket (3 to 63 lower-case letters, digits and hyphens). |
  | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token's S3 key pair, read and write on that bucket only. |
  | `UPSTASH_REDIS_REST_URL` | The database's REST origin, `https://<name>.upstash.io` (no path). |
  | `UPSTASH_REDIS_REST_TOKEN` | The database's REST token (not the read-only one). |
  | `LABLO_RATE_SECRET` | The secret addresses are hashed under, at least 32 characters (above). |

- **The R2 store** (`r2-blob-store.ts`): path-style requests, `<origin>/<bucket>/<key>`, region
  `auto`, signed with AWS SigV4 by hand (`sigv4.ts`, pure; its tests use vectors from botocore,
  `apps/web/test/sigv4-vectors.py`). `put`, `get` and `delete` are header-signed over the body's
  SHA-256; `get` gives null for a 404, and deleting nothing is fine. `presignPut` signs
  `content-length`, so R2 refuses another size (403; the memory fake says 400); `presignGet` signs
  the host. `X-Amz-Expires` is the ttl in whole seconds, and `expiresAt` the signing second plus
  that. 10 s per request.
- **The Upstash limiter** (`upstash-rate-limiter.ts`): one `POST <origin>/` per decision, an
  `EVAL` of a Lua script that keeps the memory limiter's sliding-window log in a string, with
  the caller's clock. 2 s per request. Unlike the fake, a key used with two rules keeps only the
  current rule's window; every scope has one rule.
- **Each instance's own counts in front of it** (`layered-rate-limiter.ts`, step 98d1): a refusal is
  asked once and kept until its end, polls and reports are counted in memory alone, and when a day's
  share of questions is used or Upstash fails, the limits go on in memory (a pairing code's guesses
  stay limited). What every caller shares (the day's email sign-ups) fails with Upstash instead: 503.
  It tells the calls and the questions to `call-meter.ts` (step 98d2), which warns before a plan's
  month is used ("Near a plan's limit").
- **Every request** (`service-request.ts`): its origin checked before `fetch`, `redirect: 'error'`,
  `cache: 'no-store'`, a timeout. A failure is a `ServiceError` whose `code` (`R2_HTTP_503`,
  `UPSTASH_TIMEOUT`, …) is all the route's log shows: never a URL (a presigned one carries a
  signature, and R2's host names the account), a token or a body.
- **The contract** (`apps/web/test/contract/`): one suite per interface, the same cases for every
  implementation.
  - `pnpm test` runs it against the fakes (`contract.test.ts`), and against the real R2 and
    Upstash when their names are set in the shell; otherwise those suites are skipped, and their
    names say why. A real run's keys go under `contract/<run>/` (deleted as it goes; a failed run
    can leave a few bytes behind) and `contract:<run>:` (gone after the window).
  - `LABLO_STAND_INS=1 pnpm test:web` runs it against the stand-ins (`contract.web.test.ts`;
    `pnpm web:stand-ins` first): versitygw, an S3 server that checks SigV4 signatures, presigned
    URLs and signed headers (MinIO's images left Docker Hub in 2025), and Redis behind
    serverless-redis-http, Upstash's REST API. Their keys are made-up strings bound to 127.0.0.1.
    CI's web job starts them and sets `LABLO_STAND_INS=1`.
- **A missing bucket** (step 65b): `get`, `delete` and `ping` read a 404 whose code is
  `NoSuchBucket` as a failure (`R2_NO_BUCKET`), and any other 404 as no object. Before, a misnamed
  bucket looked empty ("no backup") instead of failing.
- **No stand-in for the built app** (step 65b): the env parsers take only R2's and Upstash's own
  hosts, so `next start` can't be pointed at the stand-ins. The adapters meet them in the contract
  suite, and the routes' wiring is tested with the fakes; a test-only switch in production code
  wasn't worth it.

## Deploying (step 65b; run in step 34)

Nothing below has run yet. Step 34 does it once Omar has made the accounts; **each production
migration and deploy, and applying the buckets' settings, needs his one-word OK**. Values go into
Vercel and a gitignored `apps/web/.env` by Omar himself, never into the repo or the chat.

### What Omar makes (step 34)

1. **Vercel:** a project on this repo with root directory `apps/web`, and the domain. The phone
   page and the API share its origin, `https://<domain>`, which is also the TV's
   `PRODUCTION_API_BASE` (tv-defines.config.ts).
2. **Neon:** Postgres 17 → `DATABASE_URL`.
3. **Cloudflare R2:**
   - **the pairing bucket**, private (no public access, no custom domain: presigned URLs "cannot be
     used with custom domains") → `R2_BUCKET`, and the account ID → `R2_ACCOUNT_ID`;
   - **an R2 API token**, "Object Read & Write", scoped to that bucket only → `R2_ACCESS_KEY_ID`
     and `R2_SECRET_ACCESS_KEY` (its S3 key pair);
   - **the public bucket** for the speed test file and the test stream, connected to a custom
     domain on Lablo's zone (for example `media.<domain>`): Cloudflare's cache needs one.
4. **Upstash:** a Redis database near Vercel's functions → `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN` (not the read-only token).
5. **`LABLO_RATE_SECRET`:** 32 or more random characters, for example
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`, kept in his
   password manager. Changing it later only resets the rate limits.
6. **`LABLO_LICENCE_KEY`** (step 71b1): the licence's signing seed, made with
   `pnpm sign-config keygen --out <file outside the repo>` ("The licence routes" below). Its
   public key goes into the config's `licence.tokenKeys` before the config is signed.
7. **Samsung Checkout** (step 71c1), once Samsung has approved the app's payments, from the DPI
   portal: the DPI security key → `SAMSUNG_DPI_KEY` (Samsung: "Do not expose this key"), the app's
   id there → `SAMSUNG_APP_ID`, and `SAMSUNG_DPI_ZONE` = `PRD` (`DEV` is Samsung's staging zone,
   refused on Vercel's production). The three products (decision 20) are registered there as
   Non-consumables (step 90's Q5) with the ids `LABLO_ONE`, `LABLO_HOME` and
   `LABLO_HOME_UPGRADE` (One to Home), "The licence routes" below.
8. **Paymentwall** (step 71c2), once its merchant account and project exist, from the project's
   settings: the project key → `PAYMENTWALL_PROJECT_KEY` and the secret key →
   `PAYMENTWALL_SECRET_KEY`. In the same settings: the pingback URL
   `https://<domain>/v1/licence/paymentwall`, **signature version 3** (a version 2 pingback is
   refused with 400 and the log says `version`), and the products' ids `LABLO_ONE`, `LABLO_HOME`
   and `LABLO_HOME_UPGRADE` (Digital Goods products with their prices per region; the Smart TV SDK's
   `productId`, step 75a2). **Custom Pingback Parameters: add `REVENUE_PAYMENT`** ("End-user
   payment in USD"): without it every purchase is refused with 400 and the log says `price`
   (step 75a1). **Optional, step 94e4:** `PAID_AMOUNT` (what the buyer paid, in their currency)
   and `PAID_CURRENCY` (its 3-letter code), both or neither; with them an LG purchase's licence
   keeps the local price beside `REVENUE_PAYMENT`'s dollars, without them only the dollars (a QR's
   purchase keeps the price its widget signed either way). For the sandbox, Evaluation Mode on (the Smart TV SDK's page). Then send one
   pingback from the project's Test Pingback Tool with a made-up `uid`: it answers `OK` and
   writes nothing. **A test purchase on lablo.net gives a licence only while
   `PAYMENTWALL_TEST_UNTIL` is set** (step 98c1; the table below): for a test sale there, set it to
   the day, deploy, and remove it afterwards (it ends by itself at 00:00 UTC). Turn the project's
   test mode off before the first real sale. **The TV's side** (step 75a2a): the same public project key goes into
   `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY` (committed: the LG app sends it to
   Paymentwall's SDK) before the LG's store build; while it is `null` the LG has no store (the
   Buy screen says so and takes vouchers). The secret key never leaves Vercel.
   **The website sale** (step 78w2) uses the same project and keys until Paymentwall answers
   RELAY 78w1's questions; it starts with the admin panel's first live website price (step 94e,
   admin.md "Prices"), or, while the price book has no website price, once `LABLO_WEB_PRICES` is
   set (below, and "The website sale").
9. **The mails** (steps 83c1, 87 and 88; "A buyer's email" below): Resend (decision 17: the
   account and `mail.lablo.net` are set up; its API key, `LABLO_MAIL_FROM` and
   `LABLO_MAIL_REPLY_TO` in the table below), **`LABLO_MAIL_SECRET`** (32 or more random characters, the same
   Node line as item 5, kept in his password manager: **never rotate it**), `LABLO_SITE_ORIGIN`
   (`https://<domain>`) and **`CRON_SECRET`** (16 or more random characters) for the daily job.
10. The config keys (config.md, "The keys") and the later steps' keys (RELAY step 34's list).

### Vercel's environment

**Only `main` deploys** (Omar, 2026-12-13): `vercel.json`'s `git.deploymentEnabled` is
`{"**": false, "main": true}` here and in `apps/admin` (`test/vercel-main-only.test.ts`), because
branch previews spent the Hobby plan's 100 deployments a day and a merge's production deploy was
then refused ("Deployment rate limited — retry in 24 hours"). A branch push shows no Vercel build.

Set each name for Production (and for Preview, if previews should work: without the services
they answer 503).

| Name | Read by | Notes |
|---|---|---|
| `DATABASE_URL` | the runtime, and `prisma migrate deploy` from this PC | Neon's pooled URL. |
| `R2_ACCOUNT_ID` | **the build** and the runtime | The build fails on Vercel without it (the phone page's `connect-src`). Changing it needs a new deploy. |
| `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | the runtime | |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | the runtime | `https://<name>.upstash.io`, no path. |
| `LABLO_RATE_SECRET` | the runtime | At least 32 characters. |
| `LABLO_LICENCE_KEY` | the runtime (the licence routes) | The seed file's line. Without it, or with the dev key, the licence routes answer 503; the other routes go on. |
| `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE` | the runtime (a Samsung purchase; Samsung's lists' CheckValues, step 76a1) | All three or none. Unset or malformed: a Samsung purchase and `/v1/licence/samsung` answer 503 and the log names the variables; every other route goes on. The app id and zone also go to the TV (step 76a1), so it buys where the server verifies. `SAMSUNG_DPI_ZONE` is `PRD` or `DEV`; `DEV` is refused where `VERCEL_ENV` is `production`. |
| `LABLO_RELAY_ORIGIN` | **the build** (step 77d2) | The relay's https origin (no path, no trailing slash), from step 34's Cloudflare route. The build fails on Vercel without it: the remote page `/r` connects to it, and its `connect-src` names it. Changing it needs a new deploy. |
| `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY` | the runtime (Paymentwall's pingback; the website's widget URL, step 78w2) | Both or none. Unset or malformed: the pingback and the website's orders answer 503 (Paymentwall resends a pingback every 30 minutes) and the log names the variables; every other route goes on. |
| `PAYMENTWALL_TEST_UNTIL` | the runtime (Paymentwall's pingback, step 98c1) | Optional, and unset but for a test sale on the live site: the last day, `YYYY-MM-DD` in UTC, a **test** purchase (`is_test=1`) gives anything on Vercel; at most 14 days ahead. Unset, past, further ahead or not a day: a test purchase answers `OK`, writes nothing and logs `test purchases are closed`. Live purchases and refunds, and a test refund, don't read it. A change needs a new deploy. |
| `LABLO_WEB_PRICES` | the runtime (the website sale, step 78w2) | **The fallback for one release (step 94e):** read only while the admin panel's price book has no website (`web`) row; from its first one the env is ignored, never merged (admin.md "Prices"; the panel's "Copy from LABLO_WEB_PRICES" moves its prices in). Remove it after the release that follows 94e. **Unset or empty, with no website price in the book: the website sale is off** (`POST /v1/licence/order` answers 404). Set: JSON prices by country, for example `{"US": {"currency": "USD", "one": "12.99", "home": "24.99"}, "SA": {"currency": "SAR", "one": "49.00", "home": "94.00"}}` ("The website sale"). There is no default price: a `*` key is refused, and a country without an entry is sold nothing. The prices are Omar's (decision 20: One US$12.99, Home US$24.99; local prices his too). Malformed: the order route answers 503 and the log names the variable, never the value. Read once per process: a change needs a new deploy. |
| `LABLO_STORE_TIZEN`, `LABLO_STORE_WEBOS` | the runtime (the landing page `/`, step 83a; the phone page's "Rate Lablo", step 83b) | Each store's https page for Lablo, set once that store lists the app (no store ID exists before). Unset, empty or anything but an `https:` URL with a host: that TV shows "Coming soon" with no link, never an error (`src/server/store-pages.ts`). Read per request. |
| `LABLO_STORE_ANDROID` | the runtime (as the two above, RELAY step 100b) | Android's https page: Google Play's listing, or the website's download page. Unlike the TVs', the landing page names no Android device until it is set (no "Coming soon"): the website announces nothing before. |
| `LABLO_MAIL_SECRET` | the runtime (every mail: steps 83c1 and 87) | At least 32 characters. **Never rotate it:** it signs every stop link and confirm link already mailed, and seals the codes still waiting for their code mail; a new value breaks those links and makes those codes unreadable ([ADR-019](../adr/ADR-019-buyer-email.md), Consequences). Until this and `RESEND_API_KEY`, `LABLO_MAIL_FROM` and `LABLO_SITE_ORIGIN` are set, `mailSetup()` throws on Vercel and the log names the missing ones: the subscribe routes, every buyer-mail route and `/v1/licence/mail-link` answer 503, the buy page hides its email box and the TV's "Get reminders by email" says they aren't available. |
| `LABLO_SITE_ORIGIN` | the runtime (every mail's links) | `https://<domain>`: no path, no trailing slash; https on Vercel. Mail links never use the request's Host. |
| `RESEND_API_KEY` | the runtime (every mail, step 88a) | Resend's key (`re_…`), from Omar's file outside the repo, never a chat. A sending-only key is enough. Malformed: `mailSetup()` throws, naming the variable. Off Vercel it is never read: development always uses the memory sender. |
| `LABLO_MAIL_FROM` | the runtime (every mail) | The sender on the domain Resend verified, for example `Lablo <hello@mail.lablo.net>`: plain ASCII, no quotes. |
| `LABLO_MAIL_REPLY_TO` | the runtime (every mail) | Optional: `info@lablo.net`, since `mail.lablo.net` has no inbox. Unset: no Reply-To. |
| `LABLO_ALERT_NTFY_URL` | the runtime (the mail warnings, step 88b; the sale, refund and payment-issue pushes, step 94f6a) | `https://ntfy.sh/<topic>`: a topic of letters, digits, `_` and `-` (64 at most) that only Omar knows, since whoever knows it can read and post. Never logged. Unset or another shape: each warning is one log line with no push; the mail goes on ("A buyer's email", the count and the warnings); and no sale, refund or issue is pushed (they stay on the panel; "The sale, refund and issue pushes"). |
| `LABLO_MAIL_WARN_AT` | the runtime (the mail warnings, step 88b) | Optional: the day's count that warns, 1 to 99. Unset: 80. Anything else: 80, and one log line naming the variable. |
| `CRON_SECRET` | the runtime (`GET /v1/cron/daily`, step 87c) | At least 16 characters. Vercel's cron sends it as `Authorization: Bearer <CRON_SECRET>`. Unset or shorter: the route answers 503 and logs `daily: CRON_SECRET is not set`; another header: 401. |

`VERCEL` is Vercel's own. With it set, `createServices` refuses a missing name (the routes answer
503 and health says which part is down), and the build refuses a missing `R2_ACCOUNT_ID`. The
licence's setup refuses a missing or dev `LABLO_LICENCE_KEY` the same way, for its own routes.

### The order

1. **The accounts and the env** (above).
2. **The buckets' settings** (Omar's OK): `pnpm web:r2-config --origin https://<domain> --out
   artifacts/r2 --bucket <R2_BUCKET> --public-bucket <public bucket>` writes three files
   (`apps/web/deploy/r2-bucket.ts`) and prints the commands. After `npx wrangler login` (Omar's
   Cloudflare login: lifecycle rules need the "Workers R2 Storage Write" permission, more than the
   app's token has), run them, then the printed `list` commands to read back what each bucket
   holds.
   - **The pairing bucket's lifecycle:** objects under `pair/` and `contract/` go 86,400 s after
     upload; `backup/` stays. Cloudflare removes them "typically … within 24 hours" after that.
   - **The pairing bucket's CORS:** a `PUT` from `https://<domain>` only (the phone sends a typeless
     Blob, so no header is allowed), a `GET` from `*` with `content-length` exposed (the TV is
     file:// or its own app's origin, and checks the encrypted length before reading).
   - **The public bucket's CORS:** `GET` and `HEAD` from `*`.
   - `cors set` replaces the bucket's CORS rules (the API "Replaces the … CORS rules"); take
     `lifecycle set` as replacing its lifecycle rules too, and read both back with `list`. A rule
     R2 made itself (such as one that aborts unfinished multipart uploads) may go: nothing here
     uploads in parts. CORS changes "can, in rare cases, take up to 30 seconds".
3. **The public files** (config.md, `speedTest` and `testStream`):
   - **the speed test file:** `head -c 25000000 /dev/urandom > speed-25mb.bin`, then
     `npx wrangler r2 object put <public bucket>/test/speed-25mb.bin --file speed-25mb.bin
     --content-type application/octet-stream --cache-control no-store --remote` (`no-store` reaches
     the TV, so its browser never keeps 25 MB; the Cache Rule below still caches it at the edge);
   - **the test stream** (a 60 s test card with a 1 kHz tone, H.264 720p and AAC, 4 s segments;
     checked with ffmpeg 7 in leg 182):
     `ffmpeg -f lavfi -i "testsrc2=size=1280x720:rate=25" -f lavfi -i
     "sine=frequency=1000:sample_rate=48000" -t 60 -c:v libx264 -profile:v main -level 3.1
     -pix_fmt yuv420p -g 50 -keyint_min 50 -sc_threshold 0 -b:v 2500k -c:a aac -b:a 128k -ac 2
     -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_filename "pattern-%03d.ts"
     pattern.m3u8`, then each file put under `test/` (`--content-type
     application/vnd.apple.mpegurl` for the playlist, `video/mp2t` for the segments);
   - **a Cache Rule** on the public host's `/test/*`: eligible for cache, the cache key's query
     string set to "Ignore query string" (the TV adds `?t=<time>` to the speed link so its own cache
     never answers), an Edge TTL of "Ignore cache-control header and use this TTL" (the speed
     file's `no-store` would otherwise keep it out of the edge), and a Browser TTL of "Bypass
     cache". Not "Respect origin TTL": with the Edge TTL overriding, the edge drops the file's
     `no-store` and sends the zone's default `cache-control: max-age=14400` instead (seen in leg
     427). wrangler's login can't make the rule (its scopes read zones only): the dashboard,
     Caching › Cache Rules. Then check with GETs, since a `curl -I` (HEAD) always says `DYNAMIC`
     here: `curl -s -o /dev/null -D - "https://media.<domain>/test/speed-25mb.bin?t=1"` and again
     with `?t=2`: the second says `cf-cache-status: HIT`; with `-H "Origin: https://example.com"`
     the answer carries `access-control-allow-origin: *`.
   - The config doc then names both links, and Omar signs it (config.md).
4. **The first migration** (Omar's OK): `pnpm --filter @lablo/web exec prisma migrate deploy` with
   Neon's URL, then a schema query (RELAY "Definition of done", item 3).
5. **The first deploy** (Omar's OK).
6. **The checks:**
   - `curl -s https://<domain>/v1/health` gives `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
     A part that is down names itself, and Vercel's log has its code: `R2_HTTP_403` (the token),
     `R2_NO_BUCKET` (the bucket's name), `UPSTASH_HTTP_401` (the token), `…_TIMEOUT`;
   - `curl -sI https://<domain>/p`: the `content-security-policy` has
     `connect-src 'self' https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`;
   - a phone sends an M3U file to a TV (the PUT passes R2's CORS, the TV gets the file);
   - the contract against the real services from this PC: the `R2_*` and `UPSTASH_*` names set in
     the shell, then `pnpm exec vitest run apps/web/test/contract.test.ts` (keys under
     `contract/<run>/`; the lifecycle sweeps what a failed run leaves). It also settles whether R2
     refuses a PUT of another length than the signed `content-length` (versitygw does). **Settled
     on 2026-12-10 (RELAY step 34, leg 429): R2 refuses it too**; the run passed 28/28.

### What Cloudflare's docs say (read 2026-11-29, leg 182)

- **Lifecycle file** (developers.cloudflare.com/r2/buckets/object-lifecycles/): the JSON "should be
  in the format of the request body of the put object lifecycle configuration API": `rules` of
  `{id, enabled, conditions: {prefix}, deleteObjectsTransition: {condition: {type: "Age", maxAge}}}`,
  maxAge "an age in seconds" (the API reference). "Objects will typically be removed from a bucket
  within 24 hours of the `x-amz-expiration` value." "Managing object lifecycles is a bucket-level
  action, and requires an API token with the `Workers R2 Storage Write` permission group."
- **CORS file** (the CORS API, developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/cors/methods/update/):
  "rules: optional array of object { allowed, id, exposeHeaders, maxAgeSeconds }"; `allowed` has
  `origins`, `methods` ("GET", "PUT", "POST", "DELETE", "HEAD") and `headers`. The wrangler guide's
  example has the same shape: `{"rules": [{"allowed": {"origins": [...], "methods": ["GET"]}}]}`.
  The wrangler command page doesn't name the format, so read the rules back with `cors list`.
- **Presigned URLs and CORS** (developers.cloudflare.com/r2/buckets/cors/): "When a browser makes a
  request to a presigned URL on a different origin, the browser enforces CORS." "Without a CORS
  policy, browser-based uploads and downloads using presigned URLs will fail". Presigned URLs
  "cannot be used with custom domains".
- **The token** (developers.cloudflare.com/r2/api/tokens/): Object Read & Write "Allows the ability to
  read, write, and list objects in specific buckets", and such a token can be scoped "to a set of
  buckets".
- **Errors** (developers.cloudflare.com/r2/api/error-codes/): `NoSuchKey` 404 "The specified object
  key does not exist."; `NoSuchBucket` 404 "The specified bucket does not exist."
- **The public bucket's cache** (developers.cloudflare.com/r2/buckets/public-buckets/ and the Cache
  Rules settings page): a custom domain lets the bucket use Cloudflare's cache; "only certain file
  types are cached" by default; the cache key's query string can be set to "Ignore query string".

## Pairing (step 31a)

The relay between the phone and the TV (architecture.md §3.2, §3.3 A and "Built in step 31a"). The
work is in `apps/web/src/server/pair.ts`; each route under `src/app/v1/pair/` is a thin wrapper.

| Route | Who | Answers |
|---|---|---|
| `POST /v1/pair` `{tvPk}` | TV | 201 `{sid, code, pollToken, exp}` |
| `GET /v1/pair/:code` | phone (typed code) | `{tvPk, exp}` |
| `POST /v1/pair/:code/upload-url` `{size}` | phone | a presigned PUT `{url, key, exp}`, before the payload |
| `POST /v1/pair/:code/payload` `{phonePk, nonce, ct}` | phone | `{state: "sent"}`, once |
| `GET /v1/pair/:code/status` | phone | `open` (+`exp`), `sent`, `received`, `done` (+`status`) |
| `GET /v1/pair/s/:sid` (Bearer poll token) | TV | `waiting` (+`exp`), then `ready` (+`payload`) once |
| `POST /v1/pair/s/:sid/status` `{status}` (Bearer) | TV | `{state: "done", status}`, once, after the read |
| `GET /v1/pair/s/:sid/file` (Bearer) | TV | a presigned GET `{url, key, exp}`, after the read |
| `GET /v1/link/:code` | TV on a Lablo code (step 73b2b1) | `{tvPk, exp, purpose: "link"}`, a link's session only |
| `POST /v1/link/:code/payload` `{phonePk, nonce, ct}` | TV on a Lablo code | `{state: "sent"}`, once |
| `GET /v1/link/:code/status` | TV on a Lablo code | as the phone's progress |

- **Errors** are `{error}` with the status: 400 `bad_request`, 401 `unauthorized` (the poll token),
  404 `not_found` (a code unknown, malformed or past its 10 minutes), 409 `conflict` (already sent,
  read or reported; or too early), 410 `expired` (the TV's poll after the code ended with nothing
  sent), 413 `too_large`, 429 `rate_limited` (with `Retry-After`), 503 `unavailable` (the database
  or the services; the log says only the operation and the error's kind).
- **Kept:** hashes of the code and the token, the TV's public key, the sealed payload until the read,
  the category; the encrypted file in the blob store until the TV reports. Rows go an hour after
  they were made: each `POST /v1/pair` takes the 20 oldest, the daily job 200 (two sweeps at once
  take different rows), the row first and then its file, ten files at a time. A file that won't go
  is left to the bucket's own rule, which deletes everything under `pair/` a day after its upload.
  A failed sweep is one log line and never refuses the new code (step 98d2, `sweep.ts`). Never a
  body in a log.
- **Rate limits per address, per 10 minutes:** 20 new codes; 30 code guesses (the key, the upload,
  the payload together); 400 progress reads; 400 TV calls.
- **CORS:** the TV's routes answer any origin and their `OPTIONS` preflight; the phone's don't.
  `/v1/link/:code…` (step 73b2b1) are the phone's three for a link's session only (another purpose's
  is 404), with the TV's CORS on every answer, and share the phone's rate limits.
- **Environment** (both optional locally; Omar sets production's in step 34):
  - `LABLO_RATE_SECRET`: the secret the rate limiter hashes addresses under, at least 32
    characters. Without it each process makes a random one (fine for one process).
  - (`LABLO_DEV_BLOB_URL` is gone since step 31d1: the memory store's URLs are paths on the
    API's own origin, so nothing needs setting for a phone on the LAN.)
  - On Vercel (`VERCEL` set) the routes answer 503 unless R2's, Upstash's and
    `LABLO_RATE_SECRET` are all set (step 65a, "The production adapters" below): the memory fakes
    never run there.
- **Try it:** `pnpm web:db`, then `pnpm --filter @lablo/web exec prisma migrate deploy` (the
  `pair_progress` migration), `pnpm build:web` and `pnpm --filter @lablo/web start`; a scripted
  TV and phone (`@lablo/crypto`'s `newBoxKeyPair`, `sealPairPayload`, `openPairPayload`) can then
  pair over HTTP on port 3100. `pnpm test:web` runs `apps/web/test/pair.web.test.ts`, including the
  "only ciphertext" check over every row and blob.

## The M3U file (step 31d1)

A phone can send an M3U file instead of a link (architecture.md §3.3 A, step 4, and "Built in step
31d1"). The page encrypts it and uploads it straight to the blob store; the API only signs URLs.

- **On the phone** (`src/phone/flows.ts`): the file is read one 1 MiB frame at a time
  (`File.slice`), each frame sealed with `secretbox` under a fresh `fileKey` and nonce base
  (`@lablo/crypto`'s `sealFileFrame`), the frames joined into one `Blob`; then `POST
  /v1/pair/:code/upload-url {size}` (the encrypted length), the `PUT` to the URL it answers, and
  the payload, whose source `{type: "m3u-file", file: {key, fileKey, base, size}}` is sealed to the
  TV's key with the rest. The form takes files from 1 byte to 41,942,400 bytes (40 frames and
  their tags make the 40 MiB the upload allows); a file left unnamed names the source after itself
  (`Living room.m3u` → "Living room").
- **The URLs:** R2's own (https) in production, from step 34; in development and tests, paths on
  the API's origin (`/dev/blob/...`), which the upload and file answers' schema takes as exactly
  that shape (no other host, no dots, nothing escaped). The page's `connect-src 'self'` covers them;
  with R2 the build adds R2's origin from `R2_ACCOUNT_ID` (step 65b), and the bucket's CORS rules
  allow a `PUT` from the page's origin and a `GET` from any ("Deploying" above).
- **The development route** `src/app/dev/blob/[...key]/route.ts` (the work in
  `src/server/dev-blob.ts`): `PUT` (the body read with a cap of the URL's own size) and `GET`
  (`application/octet-stream`, `access-control-allow-origin: *`: the TV is another origin), both
  through `MemoryBlobStore.redeem`, every answer `no-store`. It answers 404 on Vercel (`VERCEL`
  set) and whenever the services' store isn't the memory one.
- **On the TV** (step 31d2a, architecture.md "Built in step 31d2a"): the pair worker asks
  `GET /v1/pair/s/:sid/file` with its poll token, resolves a relative URL against the API base it
  pairs with, downloads the file with no token (headers within 10 s; exactly the encrypted length)
  and opens it one frame at a time; the ingest worker reads the plain frames from a
  `MessageChannel` port and parses them as an M3U link's body. A frame that doesn't open fails
  the add with the ingest's `file` code. The pairing screen adds it as a source with no link
  (step 31d2b1, architecture.md "Built in step 31d2b1"): Settings › Sources shows it as
  "M3U file", the schedule never refreshes it, and the same file sent again under the same name
  replaces it in place. A file that fails says why on the TV ("The file from your phone couldn't
  be read. Send it again.") and sends the phone `unreachable`; the screen then offers only
  "Show a new code" (the status deleted the blob). Proven end to end against the stand-in in
  `e2e/pairing.spec.ts` and on Chromium 53 and 68 in the old-engine pairing walk (step 31d2b2a,
  architecture.md "Built in step 31d2b2a"), and through the real API in the `tv` project
  (step 31d2b2b, below). The phone page words `unreachable` after a file as "Your TV couldn't
  read the file…" (`done.unreachableFile`): the TV sends `unreachable` for every failure of a
  file but a refusal.
- **Try it:** as "The phone page" below; choose "M3U playlist file" and any `.m3u`. A scripted TV
  then reads the file's URL from `GET /v1/pair/s/:sid/file`, downloads it and opens it with the
  payload's `fileKey` and `base` (`openFile`); `apps/web/e2e/phone-file.spec.ts` does exactly that.

## The phone page (step 31b)

`/p` is where a phone sends a source to a TV (architecture.md §3.3 A and "Built in step 31b"). The
server component (`src/app/p/page.tsx`) only picks the language; everything else runs in the
browser (`src/phone/`): the code, the forms, the sealing (`sealPairPayload` to the TV's key), the
post and the progress poll.

- **Reaching it:** the TV's QR code opens `https://<domain>/p#c=<code>&k=<tvPk>` (the fragment
  never reaches the server; the page reads it once and takes it out of the address bar), or a
  person opens `/p` and types the code (lower case, spaces, a dash, I/L for 1 and O for 0 are all
  fine). The QR path uses the key from the fragment; the typed path asks `GET /v1/pair/:code`.
- **Is it this person's TV?** (step 98e1) A QR link to a Lablo code (`&p=link`) first shows the
  code large and asks "Does your TV show this code?" (`state.ts` view `confirm`). "Yes" opens the
  form; "No" says what a Lablo code gives away and offers another code only. Every form, the typed
  path's too, has the line "Your TV should be showing this code now. If it isn't, don't send
  anything." (`form.mine`).
- **Language:** `?lang=en|ar`, else `Accept-Language`, else English; the link at the top switches in
  place and keeps what was typed. Its text is `src/phone/catalog.ts` (its own: `apps/web` can't
  import the TV's catalogs), in the TV's terms.
- **Headers in a production build** (`next.config.ts` `pageHeaders`): every path of the site has
  them since step 98e1 (a page that isn't there and the API's answers too), by one entry for
  `/:path*` that comes first; `/p`, `/terms`, `/privacy`, `/r` and `/h` follow with a policy of
  their own, and Next sets a header to the last entry that matches. `Content-Security-Policy`
  (`connect-src 'self'`, plus R2's origin when the build has `R2_ACCOUNT_ID` (step 65b),
  `default-src 'self'`, `frame-ancestors 'none'` and the rest),
  `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`. `next dev` gets none (its
  reloads need eval and a websocket), so check headers against `next start`.
- **Try it on the desktop:** `pnpm web:db`, `pnpm --filter @lablo/web exec prisma migrate deploy`,
  `pnpm build:web`, `pnpm --filter @lablo/web start`, then play the TV with a script (`POST
  /v1/pair` with a `newBoxKeyPair()` public key; `apps/web/e2e/support.ts`'s `Tv` shows the calls)
  and open `http://localhost:3100/p#c=<code>&k=<tvPk>` in a narrow window, or `/p` to type the code.
- **On a real phone** (before step 34): the phone must reach this PC: `next start --hostname
  0.0.0.0` and the PC's LAN address. The page needs a secure context for nothing it uses (it seals
  with tweetnacl, not WebCrypto), so plain http on the LAN works.
- **E2E (`pnpm e2e:web`):** each spec plays the TV over the API from Node and checks the payload it
  opens with its own secret key. Each test sends its own `x-forwarded-for` (Next's own server keeps
  a client's; Vercel's edge sets it), so the rate limits never meet across tests. Every request the
  page makes is checked against its origin. Screenshots: `artifacts/screenshots/phone-*.png`.
  `phone-file.spec.ts` (step 31d1) sends a file of three frames and opens what the store holds.

## The remote page (step 77d2)

`/r` is the phone's end of the TV's phone remote (ADR-017's "The phone page"; architecture.md "Built in
step 77d2"). The server component (`src/app/r/page.tsx`) only picks the language; the rest runs in the
browser (`src/remote/`): the fragment, the seat key, the phone's relay client and its socket.

- **Reaching it:** the TV's QR (step 78a) opens `https://<domain>/r#r=<room>&k=<T>`. The fragment stays
  in the address bar (a reload finds the room again); it never reaches our server. `/r` alone asks for
  the code the TV shows (step 78a2a, below).
- **The relay's origin:** the build's `LABLO_RELAY_ORIGIN` (without it `http://127.0.0.1:8790`, `pnpm
  relay:dev`'s), inlined into the page and named in `/r`'s `Content-Security-Policy` (`connect-src 'self'
  ws(s)://<relay>`). `/p` and the legal pages keep their own policy.
- **The seat key:** in `localStorage` (`lablo.remote.seats`), one per room, for a room's life.
- **The typed code (step 78a2a; ADR-017 "The typed code"):** `/r` with no fragment shows a field for the
  code the TV shows beside its QR (the TV's side is step 78a2b, "Try the TV's side by hand" below).
  - `POST /v1/remote` (the TV, any origin) with `{room, tvPk}` answers 201 `{code, exp}`.
    `GET /v1/remote/:code` (the page) answers `{room, tvPk, exp}`, or 404 for a code that is unknown or
    past its 10 minutes. The table `RemoteCode` keeps the code's hash, the room and the key; each create
    deletes the rows past their end.
  - Rate limits per address (the limiter's keyed hash of the address, as pairing's): `remote-new`, 20
    creates per 10 minutes; `remote-code`, 30 reads per 10 minutes.
  - For a code found, the page writes `r=<room>&k=<key>` into its fragment and loads it as a QR's link.
  - The TV registers a code for its room while its QR shows (step 78a2b), with the room's second
    key T2, and asks a new one every 9 minutes.
  - **See it:** `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts
    --project=remote -g typed.code --headed --workers=1` (stop `pnpm relay:dev` first; about 40 s), or
    the screenshots `artifacts/screenshots/remote-code-*.png`. By hand, with the TV played from Node as
    below and a code POSTed for its room:
    1. open `http://127.0.0.1:3100/r` in a narrow window: "Connect to your TV" and the field;
    2. type `7K3M` and press "Connect": the format error, with the example `7K3M Q9XD`;
    3. type `ZZZZ ZZZZ`: the "unknown code" error;
    4. type the real code in lower case with a space: the address gains `#r=…&k=…` and the six digits
       show; take the session on the TV: connected;
    5. open `/r#r=abc&k=def`: "This link doesn't work"; "Type a code instead" brings the field back,
       and the fragment leaves the address bar.
- **The pad (step 78b1; ADR-017 "A phone's keys"):** once the TV takes the phone, the connected view
  shows the remote's keys under the status line, left to right in both languages: Back and
  Play/Pause, the arrows around OK, CH − and CH +, the colours, the digits. Each press is one `key`
  request; a key the TV can't take (an update or licence screen, its keyboard open, the app hidden)
  shows "Your TV can't take keys right now" until one is taken. The keys are disabled while the TV
  is away. Home isn't there: it's the TV's own key. Screenshots: `remote-pad-*.png` (the page alone)
  and `phone-remote-<en|ar>-pad.png` (the phone beside the TV app).
- **The box (step 78c; ADR-017 "A phone's text"):** above the pad, the TV's focused text field by
  its label, an input of its kind and "Done". Typing there fills the TV's field (its keyboard closes
  if it was open) one `text` at a time; Enter or "Done" sends `done`, and the TV's focus moves down.
  A password's box starts empty: what is typed replaces the password, and Done on an empty box keeps
  it. With no field focused on the TV, the box is disabled and says "Select a text box on your TV";
  with one, the line says to type only if the TV shows this box (step 98f2).
  Screenshots: `remote-type-*.png` (the page alone) and `phone-remote-<en|ar>-typed(-tv).png` (the
  phone beside the TV app).
- **The search (step 78d; ADR-017 "A phone's search"):** the connected card has two tabs, "Remote"
  (the box and the pad) and "Search". The search's field asks the TV's own search as it is typed (one
  page request at a time, the newest next) and lists its hits, 50 at a time with "Show more", each
  with its kind and group; the line under the field says how many ("The best 200 of 1234" past the
  TV's limit). A tap opens the hit on the TV as OK on the TV's search would: a channel plays, a movie's
  or a series' details open. The TV refuses while a key would be refused (the gate, an alert, the app
  hidden): "Your TV can't do this right now"; under the licence's lock: "Lablo is locked on your TV";
  a hit gone since: "This isn't on your TV any more". Screenshots: `remote-search-*.png` (the page
  alone) and `phone-remote-<en|ar>-search(-played-tv).png` (the phone with the TV app's results, and
  the TV playing the tapped channel).
- **The lineup (step 78e2; ADR-017 "A phone's lineup"):** a third tab, "Channels", reads the TV's
  lists as its own screens list them: home ("Favourites lists", then "Sources"), a source's groups, a
  group's or a list's channels, each view but home with "Back" and its name. Rows show counts, the
  TV's channel numbers and the marks as words ("Hidden", "Locked", "Favourite", "Edited"); 100 rows at
  a time with "Show more". A channel's tap plays it on the TV, over the player too (the player closes
  first). The search's and the lineup's page requests share the one in flight. A read the TV refused
  or didn't answer shows "Try again"; a source, group or list gone since says "This isn't on your TV
  any more". The tab keeps its view while the phone is on another tab. Screenshots:
  `remote-lineup-*-<en|ar>-<412|320>.png` (the page alone) and
  `phone-remote-<en|ar>-lineup-(groups|group|played-tv).png` (the phone with the TV app's lineup).
- **The edits (step 78f2a; ADR-017 "A phone's edits"):** in a source's groups and a group's channels
  each row has an Edit button (a pencil) at its end. Its actions open under the row: a group's hide or
  show, "Move up" and "Move down"; a channel's Rename, "Channel number", hide or show, and "Undo my
  changes" (not on a channel the PIN guards: that is changed on the TV). One edit goes at a time,
  "Saving on your TV…" while it does; then the view is read again and shows the TV's answer. A note
  under the actions says when the TV didn't make it. Screenshots: `remote-edit-*-<en|ar>-<412|320>.png`
  (the page alone, `-wide` with the labels letter-spaced) and
  `phone-remote-<en|ar>-edit-(groups|channel|tv).png` (the phone and the TV app).
- **The lists' edits (step 78f2b; ADR-017 "A phone's edits"):** home's lists have a pencil too:
  Rename, "Move up", "Move down" and Delete (which asks "Delete this list?" first); "New list" sits
  under them while there are fewer than 20. A list's channels: "Move up", "Move down" and "Remove
  from this list". A group's channel's first action is "Add to a list": the TV's lists, "New list"
  and Cancel. Screenshots: `remote-edit-(list|list-name|list-delete|list-new|list-refused|list-channel|picker|picker-refused|picker-new)-<en|ar>-<412|320>.png`
  and `phone-remote-<en|ar>-edit-(picked|lists|lists-tv).png`.
- **The finish (step 78h1; ADR-017 "The page's finish"):** every tap target on `/r` and `/p` is 48 px
  or more (the e2e fails on one under, as `<testid> <w>x<h>`); after a row's actions close the focus
  is back on its pencil, after a form's Cancel on the action that opened it; a screen reader hears
  "Saved on your TV." after each edit the TV took; the box's label carries the TV's language.
- **A held key (step 78h2; ADR-017 "A phone's keys"):** hold an arrow or CH − / CH +: after 400 ms it
  repeats every 150 ms, each key once the TV answered the last; it stops as the finger lifts or
  slides off. A tap is one key; OK, Back and the rest never repeat.
- **The heartbeat (step 78b2):** the page's socket sends the relay's text `ping` as it opens and 30 s
  after each pong; a pong missing 10 s later drops the socket and the page reconnects, keeping the
  session. `e2e/remote-page-api.spec.ts` allows those pings, and only those, as the page's text frames.
- **A key's latency (step 78b2):** `e2e/phone-remote-api.spec.ts`'s latency test (tv project,
  English) taps DOWN and UP on the pad 20 times and prints a `[latency]` line: the tap to the first
  painted frame with the TV's new focus, the phone's round trip from its key's frame to the TV's ack,
  and the tap to the ack, each as median, p95 and max. Both pages run on the desktop's clock, through
  the local relay (`wrangler dev`). It fails only if a median passes 1 s. On this desktop (leg 258, 20 taps, two runs): the tap to the TV's painted focus median 12.8 / 12.4 ms (p95 13.8 / 13.1, max 14.5 / 13.3); the phone's round trip median 13.1 / 12.6 ms (p95 14.0 / 13.5, max 15.0 / 13.5); the tap to the ack median 13.3 / 12.8 ms. A TV's and a real network's numbers are unknown until a TV and step 34.
  Run it alone: `pnpm build:web`, then
  `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g latency --workers=1`.
- **Try it on the desktop:** `pnpm relay:dev`, then `pnpm build:web` and `pnpm --filter @lablo/web start`.
  Play the TV from Node (data's `RelayService` on Node's WebSocket, as `e2e/remote-page-api.spec.ts`'s
  `Tv`), and open `http://127.0.0.1:3100/r#r=<room>&k=<key>` in a narrow window. The page must be on a
  loopback origin (`127.0.0.1` or `localhost`): Chromium's Local Network Access refuses a socket to
  127.0.0.1 from any other page.
- **E2E (`pnpm e2e:web --project=remote`):** the fourth web server is `wrangler dev` on 127.0.0.1:8790
  (never one left running: stop `pnpm relay:dev` first), rooms of 30 s, its state in
  `artifacts/relay-e2e-state`. The spec opens 4 rooms of the relay's 10 a minute from 127.0.0.1 (the
  typed-code tests' 2 carry a TEST-NET `cf-connecting-ip` of their own), so run it at most twice a
  minute. Screenshots: `artifacts/screenshots/remote-*.png`.
- **The TV's side (step 78a1):** the TV's "Phone remote" makes the QR (ADR-017 "The TV's screen"),
  and since step 78a2b the typed code under it, with "Allow this phone?" for a phone that typed it.
  Its e2e is `e2e/phone-remote-api.spec.ts` in the `tv` project (`pnpm e2e:web --project=tv
  phone-remote`, about 40 s a test): the TV's dev app, the same `wrangler dev`, and the real `/r` on a
  phone-sized page through the test front. Its room opens carry a TEST-NET `cf-connecting-ip` of
  their own (a run's own address pair), so they don't count against 127.0.0.1's 10 a minute.
  Screenshots: `artifacts/screenshots/phone-remote-<en|ar>-<view>-<normal|large>.png`.
- **Try the TV's side by hand:** `pnpm relay:dev`; `pnpm build:web` and `pnpm --filter @lablo/web
  start` (port 3100); `pnpm dev` (the TV's dev app), opened at `/?api=http://127.0.0.1:3100`. Then
  press these keys (desktop keys in brackets):
  1. On the live list, UP to the header, then to "Settings" and OK; DOWN to "Phone remote" (after
     "Language") and OK. Or press yellow (F3) anywhere on the live list.
  2. The QR shows, "Waiting for your phone…". Open its link (the screen's `data-link`, or scan the
     QR with a phone that reaches the machine) in a narrow window on `127.0.0.1`.
  3. The TV says "Phone connected" and the page says connected, with no digits to compare.
  4. Back (Esc) twice: the live list; the page stays connected. Yellow (F3): "Phone connected" again.
  5. RIGHT twice to "Disconnect the phone" and OK: the live list; the page says the TV ended it.
  6. Yellow (F3): a new QR. Leave it 12 h (or 30 s under the e2e's relay): "This code has ended";
     OK on "Show a new code" gives another. "Done" closes it, and that room closes with it.
  7. The typed code (step 78a2b): open the screen again. Under the QR: "Or open this address…",
     `127.0.0.1:3100/r`, and an 8-character code in two groups. Open `http://127.0.0.1:3100/r` in a
     narrow window and type the code (lower case and a space are fine): the page shows six digits, and
     the TV asks "Allow this phone?" with the same six. OK on "Allow": "Phone connected" on both.
  8. "Show a new code", type it in another window, and choose "Don't allow" (RIGHT, OK): that page
     says the TV didn't accept it, and the TV shows a new QR with a new code.
  9. The pad (step 78b1), with a phone connected: on the page, Back closes the TV's remote screen
     (the page stays connected); DOWN and UP move the TV's focus in Settings; OK on "Phone remote"
     opens it again; yellow opens it from the live list; CH + and CH − zap on the player. With an
     update or licence screen on the TV, a key shows the page's "can't take keys" line.
  10. The box (step 78c), with a phone connected: on the page, Back twice to the live list; UP to
      the header, then to "Search" and OK. The box above the pad wakes with the TV's label,
      "Channels, movies and series". Type `test` there: the TV's field fills and the results come.
      OK on the pad opens the TV's keyboard; typing on the phone again closes it. Enter on the
      phone: the TV's focus moves to the results and the box waits again.
  11. The search (step 78d), with a phone connected: on the page, tap "Search" and type `test`. The
      line says how many and the TV's hits come, each with its kind and group, while the TV's own
      screen stays as it was. Tap a channel: it plays on the TV. Tap "Remote", then Back on the pad
      returns the TV to where it was. Tap a movie on the "Search" tab: its details open on the TV.
  12. The lineup (step 78e2), with a phone connected: on the page, tap "Channels". "Favourites
      lists" and "Sources" come, as the TV's Settings › "Channel groups" lists them. Tap the source:
      its live groups in the TV's rail order, each with its count, and "Hidden" or "Locked" where
      the user set it. Tap a group: its channels with the numbers the TV's list shows. Tap one: it
      plays on the TV; tap another while it plays: the TV switches to it. "Back" goes up a view;
      "Search" and "Channels" each keep what they showed. Switch the page to Arabic at a 320 px
      width: the three tabs each sit on one line, and the numbers sit at the right of the rows.
  13. The edits (step 78f2a), with a phone connected and the TV on Settings: on "Channels", tap the
      source, then the pencil beside a group: "Hide group" (or "Show group"), "Move up", "Move down"
      and Cancel open under it. Tap "Move down": the group goes a place down, its actions stay on it.
      Hide a group, then Back on the pad to the live list: the rail no longer has it, and the moved
      group sits in its new place. On the page, tap a group, then a channel's pencil and Rename: the
      field starts with its name; type a new one and Save. "Channel number": type `0` (it says
      "Type a number from 1 to 9999."), then `77` and Save. The TV's list shows the new name and
      number; "Undo my changes" brings back the provider's. Switch the page to Arabic at 320 px: the
      pencil sits at the left of the rows and Save and Cancel side by side.
  14. The lists' edits (step 78f2b), with a phone connected and the TV on Settings: on "Channels",
      tap "New list", type a name and "Create list": it appears under "Favourites lists". Tap the
      source, a group, then a channel's pencil and "Add to a list": the lists come with their counts;
      tap the new one: the channel is marked "Favourite". Tap another channel's "Add to a list" and
      "New list" in it, name it and create it. Back home: tap a list's pencil, "Move up", then
      Rename it; tap the other's pencil and Delete: "Delete this list?" asks, the focus on Cancel;
      Delete. Open the list left: its channel is there, numbered 1; tap it: it plays on the TV.
      Back on the pad to the live screen: the rail shows the renamed list and not the deleted one.
  15. The finish (step 78h1), with a phone connected and a screen reader on (TalkBack, or VoiceOver):
      on "Channels", a group's pencil, then Cancel: the pencil has the focus again. Rename a channel
      and Save: "Saved on your TV." is read. Open "Channel number" and Cancel: "Channel number" has
      the focus. With the TV in Arabic and the page in English, the box's label is read in Arabic.
  16. A held key (step 78h2): on "Remote", hold DOWN on the TV's live list: the focus walks down
      after a short wait, and stops when you lift. Hold OK: one press. Hold DOWN and slide off the
      key: it stops there.

## The TV's pairing against the API (step 31c3)

`pnpm e2e:web`'s second project, `tv` (`e2e/pairing-api.spec.ts`): the TV's pairing screen in its
dev app against this server, end to end except for the phone, which is scripted
(`tools/engines/src/pair-phone.ts`: the typed-code path, the payload sealed in Node).

- **What runs:** `playwright.web.config.ts` starts two web servers: `next start` on 127.0.0.1:3101
  (as for the phone page) and the TV's Vite dev app on `localhost:5393`
  (`LABLO_WEB_E2E_TV_PORT`). Since step 76a3 a third, the same build on 127.0.0.1:3102
  (`LABLO_WEB_E2E_SAMSUNG_PORT`) with Samsung's made-up env (`E2E_SAMSUNG_ENV` in
  `apps/web/test/web-db.ts`), for `e2e/licence-samsung-api.spec.ts` only: the real CheckValues.
  No spec posts a Samsung purchase there (it would call Samsung's real staging host); the first
  server keeps Samsung's env unset. The spec starts the mock provider in its own process, and a **test
  front** (`e2e/api-front.ts`) for each test.
- **The test front:** a pass-through on `127.0.0.1:<port>` before `next start`, given to the TV as
  `?api=`. Every request goes on unchanged (method, path, body, headers; only the connection
  headers and `host` are dropped), and its answer comes back as it is, so the TV meets the real
  routes' CORS headers and preflights (the dev app is another origin, like a TV build). It adds the
  test's own `x-forwarded-for`, so each test has its own rate limits; the scripted phone goes
  through it too. `GET /v1/config` goes on to the real route (the committed
  `config/config.signed.json`) unless the test serves its own (`serve(devSignedAnswer(doc(…)))`):
  the route bundles the committed file at build time, so a blocklist or a refusal mode can't come
  from the server itself. The front is test code: the product's servers never relay anything.
- **A served config goes in before the TV's first request:** the real route's answer may be kept
  5 minutes (`cache-control: private, max-age=300`), so a refresh after it reads the browser's copy
  and never reaches the front.
- **The cases:** onboarding by phone with an Xtream login (the phone reads `open`, `received`
  while the mock's API is held, then `ok`); Settings › Sources by phone in Arabic with an M3U link
  and a guide link (`ok`); one screen, a new code each time: a wrong password (`auth_failed`), the
  mock's `expired` account (`expired`), a closed port (`unreachable`); a served blocklist holding
  the mock's host (`blocked`, in Arabic); a served `block-new-sources` (`blocked`); an M3U file of
  three frames in onboarding (step 31d2b2b: the phone's PUT and the TV's GET of the blob through
  the front, the row holding the file's id while the TV's download is held, the blob 404 after
  the status), then a changed file under the same name from Settings replacing the source under
  its id. Each checks the session's row in `lablo_e2e` (the status, no payload or file id left,
  the read time set), the profile the TV kept, and that every preflight got the API's 204.
  Screenshots: `artifacts/screenshots/pair-api-*.png`.
- **Holding a request:** `front.hold({method, prefix, until})` keeps matching requests back until
  `until` settles (`null` stops holding), to look at a state they would end. Keep a hold short: the
  TV gives a file's headers 10 s.
- **Only this spec:** `pnpm build:web`, `pnpm web:db`, then `pnpm e2e:web --project tv` (about
  25 s). `pnpm e2e` doesn't list it (it needs the database).

## The "no plaintext" run (step 31e)

`e2e/no-plaintext.spec.ts`, in the same `tv` project: the proof that the web app never sees a
source in the clear (architecture.md "Built in step 31e").

- **What runs:** as above, plus the real phone page in a browser context of its own at a phone's
  size, opened at `<front>/p`; it types the code the TV shows. Three tests: an Xtream login, an M3U
  link with a guide link (Arabic), an M3U file of three frames.
- **What is searched:** `front.received` (each request's line, headers and whole body: the uploads'
  bodies are the blobs) and every row of every table in `lablo_e2e` (read while the front holds the
  TV's reads, so the payload is still in its row, and at the end), with `leaks` from
  `e2e/no-plaintext.ts`: each secret as text, JSON-escaped, percent-encoded and inside base64.
- **When it fails,** the message names the request (`POST /v1/pair/<code>/payload: its body`) or
  "the rows", and lists the secrets found. Look at what the phone page sends first: the server never
  has a plaintext to write.
- **Only this spec:** `pnpm build:web`, `pnpm web:db`, then
  `pnpm e2e:web --project=tv no-plaintext` (about 15 s).

## The phone remote's "no plaintext" run (step 78i)

`e2e/relay-no-plaintext.spec.ts`, in the `tv` project: the proof that the relay and the web app
never see a phone session in the clear (ADR-017's "What the relay never sees"; architecture.md
"Built in step 78i").

- **What runs:** the TV's dev app with a named Xtream source, the relay (`wrangler dev`, rooms of
  30 s), the real `/r` through the test front, the mock provider. One whole session per language:
  English by the QR, Arabic by the typed code and "Allow". The pad takes the TV to its search field,
  the box types a text, the phone's search lists the TV's channels and a hit's tap plays one, the
  Channels tab reads the source, makes a list and renames a channel, then the phone leaves. The
  session takes about 1.2 s of the room's 30 s.
- **What is searched** (`leaks`, as in step 31e): every frame through the relay both ways, as the
  phone page's socket and the TV's companion worker's sent and got them (Playwright reports a
  dedicated worker's socket on its page), and each socket's address; the relay's record in
  `wrangler dev`'s local observability (`/cdn-cgi/local/explorer/api/local/observability/query`:
  its `logs` and `spans`) and wrangler's log file (`artifacts/relay-e2e-wrangler.log`, from
  `WRANGLER_LOG_PATH`); every row of `lablo_e2e` and every request the web app got; the phone page's
  own requests. The secrets: the source's server, login, links and name, the typed text, the query,
  the channels' and groups' names, the list's name and the new channel name.
- **Its own checks:** each frame one side got is one the other sent (the relay forwards frames as
  they came), so the two recordings are the relay's view; the TV's profile keeps the secrets in the
  clear; the relay's log holds the phone's join (a socket's line is written when it ends).
- **When it fails,** the message names the frame (`a frame the tv sent`), the relay's record, the
  rows or a request. A frame means a body left a device unsealed: look at the sends in
  `phone-relay.ts` and `relay-service.ts`, and at `relay-session.ts`'s `seal`.
- **Only this spec:** `pnpm build:web`, `pnpm web:db`, then
  `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/relay-no-plaintext.spec.ts --workers=1`
  (about 30 s; stop `pnpm relay:dev` first).

## A helper's "no plaintext" run (step 79e2)

`e2e/helper-no-plaintext.spec.ts`, in the `tv-helpers` project (its title has "(step 79"): the same
proof for a family helper's whole life (ADR-017's "Built in step 79e2"; architecture.md "Built in
step 79e2"). Its wire recorder and the relay's record are step 78i's, shared in `e2e/relay-wire.ts`.

- **What runs:** the TV's dev app with a named Xtream source, the relay, the real `/r` and `/h`
  through the test front, and three mock panels (the TV's own; an Xtream panel for the phone's add,
  with the fixture's `special+user@lablo.test` account; a `get.php` link kept a playlist, with the
  `forever` account). Per language (English by the QR, Arabic by the typed code): the phone asks to
  stay with a name and "Allow" keeps it; the app starts again; on `/h` three connects, since a room
  lives 30 s here: the lineup (a new list, a renamed channel) and "Larger text"; an Xtream add and an
  M3U add (each ends `pin`: the first panel's 18+ group is locked and the TV has no PIN); then the TV
  removes the phone from Settings › "Family helpers" while it is connected.
- **What is searched:** step 78i's places, plus `/h`'s own requests to the relay (its room opens and
  knocks) and the TV's requests to the relay. The secrets: the helper's name; the three sources'
  servers, logins, passwords, link and names; the list's name, the new channel name, the channels'
  and groups' names.
- **Its own checks:** the TV asked about the helper by its name and lists it by it; both sides joined
  the same four rooms (the QR's and the three connects'), and the TV's other sockets are its door's;
  each frame the phone got, the TV sent, and each frame the TV got, the phone sent, but for `/r`'s
  last (Playwright drops a frame a page sends as it navigates away: the phone's bye as it goes on to
  `/h`); the TV's profile keeps the secrets in the clear; the relay's log holds the phone's joins of
  the four rooms and its knocks.
- **When it fails:** as step 78i's. A frame the phone sent means a body left `/h` unsealed:
  `phone-relay.ts`'s sends; a frame the TV sent, `relay-service.ts`'s.
- **Only this spec:** `pnpm build:web`, `pnpm web:db`, then
  `pnpm exec playwright test -c playwright.web.config.ts --project=tv-helpers e2e/helper-no-plaintext.spec.ts --workers=1`
  (about 30 s).

## The approval's guards, end to end (step 79e3)

Every guard of a helper's approval and reach fails some `tv-helpers` e2e when broken (ADR-017's
"Built in step 79e3"). The en-only "the approval's PIN (step 79e3)" in
`e2e/phone-remote-api.spec.ts` holds the PIN before "Allow", the pad's BACK and the question's end
(by `page.clock`: main's timers move, the relay worker's don't).

- **When a step-79 e2e fails after a change to `companion.ts`, `helper-listener.ts`,
  `relay-service.ts`'s hello or `trust`, `helper-link.ts`, `helper-requests.ts` or `phone-edits.ts`:**
  the failing assertion names the guard: a `refused` or `missing` that came back as done or
  `trusted`, a knock taken that should be refused, a `bye` that never came.
- **Mutating a guard by hand:** `pnpm web:db`, change the guard (the TV's files need no build:
  Vite serves them), then
  `pnpm exec playwright test -c playwright.web.config.ts --project=tv-helpers --workers=1 --grep-invert=ar-SA`
  (every step-79 e2e in English, about 75 s), and put the file back. The 18 mutants step 79e3 ran
  are listed in ADR-017's "Built in step 79e3".

## The backup (step 32a)

Where a TV keeps its encrypted profile (architecture.md §3.3 B and "Built in step 32a"). The work
is in `apps/web/src/server/backup.ts`; `src/app/v1/backup/[lookupId]/route.ts` is a thin wrapper.

| Call | Needs | Answers |
|---|---|---|
| `PUT /v1/backup/:lookupId` `{v, kdf, nonce, ct}` (at most 512 KB) | `X-Write-Token` | `{state: "stored"}` |
| `GET /v1/backup/:lookupId` | nothing more | the envelope as it was put, or 404 |
| `DELETE /v1/backup/:lookupId` | `X-Write-Token` | `{state: "deleted"}`, or 404 |

- **What the server holds:** the envelope in the blob store at `backup/<lookupId>`, and a `Backup`
  row with the lookup ID, the write token's SHA-256, the size and two dates. It can't open an
  envelope: the key is derived on the TV from its device secret and never leaves it.
- **The write token:** the first put claims the lookup ID for its token; every later put and every
  delete needs the same one (401 otherwise, and the stored envelope stays as it was).
- **Reading** needs only the lookup ID (a 256-bit secret from the TV's master key) and only the
  blob store, so a restore still answers while Postgres is down.
- **The refusals:** 404 a lookup ID that isn't 32 bytes of base64url (and a get or delete of
  nothing); 401 no token, a malformed one or another's; 400 a body that is no envelope; 413 over
  512 KB; 429 past 30 writes or 30 reads in 10 minutes from one address, or past 100 new backups a
  day from one (a put for an ID with a backup doesn't count), with `Retry-After`; 503 when
  the database or the store fails (only the error's kind is logged).
- **Retention:** each put sweeps at most 20 backups nobody updated for 180 days, the oldest first.
  A failed sweep is one log line and never refuses the put.
- **Every answer** carries `access-control-allow-origin: *` and `cache-control: no-store`; the
  preflight allows `content-type, x-write-token`.
- **Tests:** `pnpm test:web` (`apps/web/test/backup.web.test.ts`, 27 tests against Postgres);
  `pnpm e2e:web --project=phone backup` (one test over HTTP against `next start`, about 5 s).
- **By hand** (after `pnpm web:dev`): `curl -i http://localhost:3100/v1/backup/x` answers 404
  `{"error":"not_found"}` with the CORS header.
- **No migration:** the `Backup` table is step 29a's. Nothing here is in production before step 34.

## Sync (step 80b2)

Where a household's seated TVs keep what they share (ADR-018 §C and §D). The work is in
`apps/web/src/server/sync.ts`; `src/app/v1/sync/pull/route.ts` and `/push/route.ts` are thin
wrappers. The wire is `@lablo/protocol/sync`, the caps `@lablo/protocol/sync-limits`.

| Call | Body | Answers |
|---|---|---|
| `POST /v1/sync/pull` | the proof, `have: {slot: rev}` (at most 4 KB) | `{now, slots: {slot: {rev, at, envelope?}}}`: every slot of the household, the envelope only where `rev` isn't the TV's |
| `POST /v1/sync/push` | the proof, `slots: {slot: {base, envelope}}` (1 to 16 slots, at most 1 MB) | `{now, slots: {slot: {state: "stored", rev} \| {state: "conflict", rev}}}` |

- **The proof:** `tvId`, `secret`, `householdId`, `auth`, as the seat list takes them. 401 for a TV
  the server doesn't know, another secret, another `auth`, or a TV with no seat in that household
  (never seated, seated elsewhere, removed); 404 for a household it doesn't know. After all that,
  403 `blocked` for a TV the panel blocked and for each TV of a frozen household (step 98e1). The
  TV takes it as a failed try: it keeps what it has, and syncs on once it is unblocked.
- **What the server holds:** a `SyncSlot` row per slot (the household, the slot's id, its
  revision, the blob's id, the envelope's size, the latest write's date) and the envelope in the
  blob store at `sync/<householdId>/<slot>/<blob>`. No TV, no section name: the server can't open
  an envelope or tell which section a slot holds.
- **A push, slot by slot:** a slot whose revision isn't its `base` is a `conflict` at once (no
  blob written). Otherwise the envelope goes to a blob of a new random id, then, under the
  household row's lock, one statement moves the row from `base` to `base + 1` (`base` 0 makes it);
  the old blob goes. A row moved meanwhile makes it a `conflict` with the revision now (0 when the
  slot is gone) and the new blob goes. So two pushes on one base give one `stored` and one
  `conflict`, and a losing push never touches the winner's blob. (ADR-018 named blobs by
  revision; a losing push would have overwritten the winner's, so they have random ids.)
- **The refusals:** 400 a body the schema refuses (an envelope past 512 KB among them: the schema's
  ciphertext cap); 413 a pull over 4 KB, a push over 1 MB, or a push that would take the household
  past 16 slots or 2 MB together, checked before any write and again under the lock (refused whole);
  429 past 60 pulls or 60 pushes in 10 minutes from one address (`Retry-After`); 503 when the
  database or the store fails (only the call and the error's kind are logged).
- **A pull** that meets a blob a push has just replaced reads the row again (up to 3 times); a slot
  swept meanwhile is left out.
- **Retention:** each push first sweeps at most 20 households with no push for 180 days, the longest
  idle first: under each household's lock its rows (if still idle), then their blobs. A TV back
  after that gets `conflict` with `rev` 0 and pushes on base 0. A blob that fails to go after its
  row stays behind unread (ciphertext under a key the server never had). A failed sweep is one log
  line and never refuses the push.
- **Every answer** carries `access-control-allow-origin: *` and `cache-control: no-store`; the
  preflight allows `content-type`.
- **Tests:** `pnpm test:web` (`apps/web/test/sync.web.test.ts`, 40 tests against Postgres: the
  races hold the household's row from a second connection); `pnpm e2e:web e2e/sync-api.spec.ts`
  (two seated TVs over HTTP with sealed sections, "no plaintext" in what crossed the wire, the rows
  and the blobs; the server's log is the web test's).
- **By hand** (after `pnpm web:dev`): `curl -i -X POST http://localhost:3100/v1/sync/pull` answers
  400 `{"error":"bad_request"}` with the CORS header.
- **The migration** `20261205090000_sync_slot` (the table, its key, its index, the foreign key to
  `Household` and the CHECK `SyncSlot_rev_size`) is applied to the development database only. It
  joins step 34's first `prisma migrate deploy`; nothing here is in production before then.

## Telemetry (step 33a)

Where a TV sends its batches of events (architecture.md §3.4 and "Built in step 33a"). The work
is in `apps/web/src/server/telemetry.ts`; `src/app/v1/telemetry/route.ts` is a thin wrapper.

| Call | Body | Answers |
|---|---|---|
| `POST /v1/telemetry` | `{installId, platform, appVersion, events}`, 1 to 200 events, at most 64 KB | `{state: "stored", stored, dropped}` |

- **What the server keeps:** one `TelemetryEvent` row per event it can read: the install ID, the
  kind, the platform, the app version, the event's other fields (`data`), when it happened (`at`)
  and when it came (`receivedAt`, the server's clock). An event it can't read (a newer app's, or a
  broken one) is dropped and counted; fields it doesn't know are stripped. Nothing else: no
  address, no header, no body.
- **A crash's stack is scrubbed again** (`@lablo/protocol`'s `scrubText`, the rules without the
  user's logins, which only the TV knows): URLs become `[url]` except the app's own frames
  (`main.js:1:2345`, `worker:1:2`), `password=` and the like `[x]`, Xtream paths lose their login,
  e-mails `[email]`, IP addresses `[ip]`, hosts `[host]`.
- **The refusals:** 400 a body that isn't JSON or a batch; 413 over 64 KB; 429 past 60 posts in 10
  minutes from one address, or past what a day keeps (below), with `Retry-After`; 503 when the
  database fails (only the error's kind is logged).
- **What a UTC day keeps** (step 98d2, `day-room.ts`): 40,000 events or 20 MB of all callers, and
  5,000 events or 2 MB of one address, whichever comes first (the bytes are the events' own fields
  as JSON). Past it the answer is 429 until 00:00 UTC, and the TV keeps its events for later. Each
  instance reads the day's total from the table at most once a minute and counts an address in
  memory, so several instances can go a little past. A `capability` keeps its first 16 probes (the
  app sends 4).
- **Retention:** each post first sweeps at most 1,000 events received 90 days ago or more, the
  oldest first. They go before their 90 days once the table holds more than 300 MB with its
  indexes: the daily job deletes its oldest whole hours until the rest fit, at most 50,000 events
  a run (`trimTelemetry`; `telemetryTrimmed` in its counts).
- **Every answer** carries `access-control-allow-origin: *` and `cache-control: no-store`; the
  preflight allows `content-type`.
- **Tests:** `pnpm test:web` (`apps/web/test/telemetry.web.test.ts`, 10 tests against Postgres);
  `pnpm e2e:web --project=phone telemetry` (one test over HTTP against `next start`, under 1 s);
  `pnpm test` runs the scrubber's own tests (`packages/protocol/src/scrub.test.ts`) and its bundle
  in the Chromium 53 stand-in realm (`test/scrub-bundle.test.ts`).
- **Reading it:** saved SQL to start with (§3.4), e.g. `SELECT kind, count(*) FROM "TelemetryEvent"
  WHERE "receivedAt" > now() - interval '1 day' GROUP BY kind`. The one-time tips (step 96i6):
  `SELECT data->>'id' AS tip, data->>'answer' AS answer, count(*) AS cards FROM "TelemetryEvent"
  WHERE kind = 'tip' AND "receivedAt" > now() - interval '30 days' GROUP BY 1, 2 ORDER BY 1, 2`.
- **No migration:** the `TelemetryEvent` table is step 29a's. Nothing here is in production
  before step 34.

### What the TV sends (steps 33b1, 33b2, 33b3, 33c and 63a)

architecture.md §3.4 "Built in step 33b1" has the design; this is how to see it work.

- **When:** only on a TV that said yes to the reports, in setup's "Your choices" or in Settings
  (2026-12-17): from that yes on, 60 s after the first event not yet sent, at most every 15 minutes,
  and once when the app is hidden. So a TV that leaves onboarding after the yes still sends what it
  recorded since. The config's `disable-app` stops it, in onboarding too.
- **What:** `app_start` and `capability` at each start; `capability` goes once per app version,
  model, firmware and probe set. Step 33b2 adds:
  - `ingest_done` after each catalog or guide download (none for a 304 or a failure);
  - `epg_match` after a guide refresh that changed the match;
  - `play_result` once per play (its first frame, or its give-up);
  - `stall` at the end of each "Reconnecting…".

  Step 63a adds `funnel`, `{step}` alone, each step once per install: `install` (the first
  start), `first_source` (the first catalog read with items), `first_play` (the first play to its
  first frame) and `return_d7` (the first send 7 days or more after `install`, by the TV's clock).
  Step 72c adds the licence's: `trial_start` (the first time the licence reads a trial, so only
  where a rule locks the TV) and `locked` (the first time it reads the lock). Neither carries
  more than the step and its time: no `tvId`, secret or household.

  To see them in the dev app: add a playlist with a guide, play a channel, then
  `await window.__LABLO_TEST__.sendTelemetry()`; the stand-in or the network panel shows the
  batch.
- **Crashes (step 33c):** main's uncaught errors and unhandled rejections, and each data worker's
  uncaught error, as `crash` events: at most 3 a session, each once. Main holds the raw text until
  the next send; the telemetry worker scrubs it with the profile's own logins, links and hosts
  before it is queued, so the queue never holds a raw stack. To see one in the dev app:
  `setTimeout(() => { throw new Error('test http://example.com/x?password=secret') })` in the
  console, then `await window.__LABLO_TEST__.sendTelemetry()`: the batch holds
  `Uncaught Error: test [url]` with its frames.
- **Where it waits:** the TV's IndexedDB, store `kv`: `telemetry.id` (the install ID),
  `telemetry.idAt` (when it was made: after 30 days the next send makes a new one),
  `telemetry.queue` (at most 200 events not yet stored), `telemetry.capability` (the last one
  queued), `telemetry.funnel` (each funnel step queued, and its time: step 63a). Without
  this TV's yes (`tv.answers`' `reports`, same store) the next send deletes all five, and nothing is posted.
  While a kids profile is in use, `sendTelemetry()` answers `{state: "kids"}` and changes none. To see the
  day-7 return in the dev app, set `telemetry.funnel`'s `install` 8 days back in the `kv` store,
  then `await window.__LABLO_TEST__.sendTelemetry()`: the batch holds `return_d7`, once.
- **The switch (step 33b3):** Settings' row "Usage and crash reports", off until this TV turns it on: OK switches it in
  place. Off keeps a no and sends once at once, so the five records above are gone
  before the row takes OK again; on again makes a new install ID at the next send.
  Onboarding says nothing of them. To check it by hand in the dev app: switch it on, then off,
  then `await window.__LABLO_TEST__.sendTelemetry()` answers `{state: "off"}` and the `kv` store
  holds no `telemetry.*` key.
- **The dev app** posts as `platform: "browser"`, which this route refuses (400): the TV drops
  such a batch, so dev rows never land in the table. Plain `pnpm e2e` checks the batches against
  the stand-in on the config server (`e2e/telemetry.spec.ts`).
- **By hand in the dev app:** `await window.__LABLO_TEST__.sendTelemetry()` in the console sends
  now and answers `{state: "sent", sent, queued}` (or `failed`, `refused`, `empty`, `off`).
- **The worker:** `telemetry.worker.js`, 76 KB of its 150 KB budget (the scrubber included, step
  33c), started for each send.
  `test/telemetry-worker-bundle.test.ts` runs the bundle in the Chromium 53 stand-in realm and
  reads its post with this route's schema.

### The setup funnel's query (step 63b)

`apps/web/sql/funnel.sql`: the installs whose `install` came in the last 30 days, and how many of
them reached each step. `apps/web/test/funnel.web.test.ts` runs it against Postgres and checks
this copy word for word. Run it with `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.

```sql
-- The setup funnel (RELAY step 63b): the installs whose `install` came in the last 30 days (the
-- server's clock), and how many of them reached each step, each install once. The licence's
-- steps (step 72c) come last: a trial's start and the lock.
WITH cohort AS (
  SELECT DISTINCT "installId" FROM "TelemetryEvent"
  WHERE kind = 'funnel' AND data->>'step' = 'install' AND "receivedAt" >= now() - interval '30 days'
)
SELECT e.data->>'step' AS step, count(DISTINCT e."installId")::int AS installs
FROM "TelemetryEvent" e JOIN cohort c ON c."installId" = e."installId"
WHERE e.kind = 'funnel'
GROUP BY 1
ORDER BY array_position(ARRAY['install', 'first_source', 'first_play', 'return_d7', 'trial_start', 'locked'], e.data->>'step'), 1;
```

- It counts distinct install IDs, so a step sent twice (a post cut off mid-way) counts once.
- A `return_d7` needs 7 days: the last week's installs can't have it yet.
- An install ID lasts 30 days, so a step an install reaches later (a 42-day trial's lock) comes under another ID and isn't in its cohort. The panel's daily counts have it.
- Rows live 90 days. A step the list doesn't name (step 72's) sorts last.

## Diagnostics reports (step 33d1)

Where a TV sends the report the user asks for in Settings ("Send a report to support", step
33d2), and gets the code the user gives to support (architecture.md §3.4 and "Built in step
33d1"). The work is in `apps/web/src/server/diag.ts`; `src/app/v1/diag/route.ts` is a thin wrapper.

| Call | Body | Answers |
|---|---|---|
| `POST /v1/diag` | `{platform, appVersion, report}`, at most 32 KB | 201 `{code}`: 6 characters of Crockford's base32 (no I, L, O, U) |

- **The report** (`@lablo/protocol`'s `diagReportSchema`): the TV's clock and UTC offset, its
  language, the device as telemetry's `capability` names it (tier, model, firmware, Chromium,
  probes), telemetry's switch, where the config came from (`fresh`, `cached`, `none`), up to 10
  sources (type, item bucket, time since checked, a missing login or link), up to 10 guides
  (programme bucket, match share, time since checked, the last failure's code and status) and up
  to 10 of the session's plays, stalls and crashes, as telemetry's events. **No ID at all:** a
  report can't be tied to telemetry rows or to the same TV's other reports.
- **What the server keeps:** one `DiagReport` row: the code, the platform, the app version, the
  report as the schema read it (unknown fields stripped), and `createdAt` (the server's clock;
  against the report's `at`, how far off the TV's clock is). Each crash's stack is scrubbed again,
  as telemetry's. Nothing else: no address, no header.
- **The code:** each of its 6 characters is one random byte's low 5 bits (30 bits). A code another
  report holds is made again, up to 5 tries, then 503.
- **The refusals:** 400 a body that isn't JSON or a report; 413 over 32 KB; 429 past 5 reports an
  hour or 20 a day from one address, or 200 a day of all addresses (`Retry-After`); 503 when the
  database fails or no free code was found (only the error's kind is logged).
- **Retention:** each post first sweeps at most 1,000 reports received 30 days ago or more, the
  oldest first. Support needs a report only while its ticket is open.
- **No route reads a report back,** so a guessed code shows nothing. Support reads it in the
  database: `SELECT "createdAt", platform, "appVersion", report FROM "DiagReport" WHERE code = 'K7M2Q9'`.
- **Every answer** carries `access-control-allow-origin: *` and `cache-control: no-store`; the
  preflight allows `content-type`.
- **Tests:** `pnpm test:web` (`apps/web/test/diag.web.test.ts`, 11 tests against Postgres);
  `pnpm e2e:web --project=phone diag` (one test over HTTP against `next start`); `pnpm test` runs
  the schema's (`packages/protocol/src/diag.test.ts`).
- **The migration** `diag_report_no_install` drops step 29a's `DiagReport.installId`. Nothing
  here is in production before step 34.
- **The TV's side (step 33d2):** Settings' fifth row, "Send a report to support". OK posts through
  a telemetry worker (the profile, the catalogs' and guides' records, the session's last plays,
  stalls and crashes, each crash scrubbed with the user's own logins) and the row shows the code.
  It goes with the usage reports off too. The dev app posts as `platform: "browser"`, which this
  route refuses (400): plain `pnpm e2e` answers it from the stand-in on the config server
  (`e2e/config-server.ts`, code `K7M2Q9`) and reads the post with `diagRequestSchema`.
- **By hand in the dev app** (`pnpm dev`, then `?api=<a local next start>`): the real route
  answers 400 to the dev app's `browser` platform, so the row says "Couldn't send it"; the
  e2e's stand-in is the way to see a code.

## The licence's tables (step 71a)

[ADR-016](../adr/ADR-016-licence-trial-token-household.md) §G lists what the licence service may
store. Step 71a makes the tables; the routes come in step 71b, so nothing writes them yet.

| Table | Holds | Notes |
|---|---|---|
| `Trial` | `tvIdHash`, `secretHash`, `platform`, `firstSeen`, `lockFrom` | One row per TV, kept 24 months after its last check, and longer while a licence, a seat or a block names it (a deleted row would start that TV's trial again; the daily job's end sweeps only count until the owner's yes, `record-ends.ts`). `lockFrom` is the lock-on date, written once. |
| `Household` | `id`, `authHash`, `createdAt` | `id` is the `householdId` the TV sends. |
| `Seat` | `id`, `householdId`, `tvIdHash`, `labelNonce`, `labelCt`, `addedAt`, `seenAt` | A TV sits in one household (`tvIdHash` unique). The label is sealed on the TV. |
| `Licence` | `id`, `householdId` or `tvIdHash`, `kind`, `until`, `store`, `receiptHash`, `voucherHash`, `refundedAt`, `createdAt` | One owner. `(store, receiptHash)` unique. |
| `Voucher` | `codeHash`, `kind`, `maxUses`, `uses`, `createdAt`, `sealedCode`, `sealKeyId` | The code's hash, and since step 94d the code sealed to the admin panel's key (only the panel can open it; null for older codes). |

- **The CHECK constraints** (by hand, at the end of `licence_tables`'s `migration.sql`):
  `Licence_one_owner`, `Licence_until_by_kind`, `Licence_voucher_by_store`,
  `Voucher_uses_within_max`.
- **Deleting:** every foreign key refuses a delete out of order. A household is erased by the
  admin panel's erase (`eraseHouseholdIn`, `apps/web/admin/compliance.ts`), which keeps that
  order and also clears its data, its payment issues' links and its TVs' records; never by hand.
  The admin CLI (`pnpm licence`, step 71d) deletes seats only ([licence.md](licence.md)).
- **The migration** `licence_tables` is applied to the local development database only
  (`prisma migrate deploy`, leg 217). Production is step 34's, with Omar's OK.
- **Tests:** `pnpm test:web` (`apps/web/test/database.web.test.ts`: the nine tables, each licence
  table's columns pinned, each constraint refused by Postgres by name); `pnpm test` runs
  `web-db.test.ts` (the column guards).

### What the admin panel keeps about TVs (step 94c1)

Migration `20261212130000_lablo_admin_tvs` (with a hand-run `reverse.sql`) adds what step 94c
records and the admin panel's block and freeze ([admin-panel.md](../design/admin-panel.md) "### 3.
TVs, countries, blocking and abuse"):

- `Trial`: `blockedAt`, `lastCheckAt`, `lastAppVersion`, `country` and `storeCountry` (CHECKs
  `Trial_country`, `Trial_storeCountry`: two capital letters), `vpnSeenAt`, `failedCodes`,
  `failedTryAt`. `Household`: `frozenAt`, `refusedJoins`, `lastRefusedJoinAt`. `Voucher`:
  `failedTries`.
- `TvCountry`: one row per TV and country (`tvIdHash` + `country`, CHECK `TvCountry_country`),
  with `firstSeen`, `lastSeen` and `checks`; it goes with its `Trial` row (ON DELETE CASCADE).
  An erase (94b4) deletes no `Trial` row, so a TV's countries stay with it; the check deletes
  rows not seen for 365 days (94c2).
- `lablo_admin` may write `Trial.blockedAt` and `Household.frozenAt` and nothing else there
  (`admin-role.web.test.ts` pins both with a pair each).
- **No internet address is stored** here (the countries above come from it, and rate limits keep
  a keyed hash of it elsewhere). `vpnSeenAt` is only a date: `isListedAddress`
  (`apps/web/src/server/ranges.ts`) reads the request's address in memory and answers yes or no.
- **What a check writes (94c2):** `recordCheck` in `licence.ts`, one statement after the TV is
  known: `lastCheckAt` and `lastAppVersion` always; `country` and one more check in `TvCountry`
  only when Vercel's `x-vercel-ip-country` holds two capital letters (never guessed); the
  request's optional `storeCountry`; `vpnSeenAt` when `clientIp` (`x-forwarded-for`, which
  Vercel's edge overwrites) is in the list; and it deletes the TV's countries older than
  `TV_COUNTRY_KEEP_MS` (365 days). It added about 2.5 ms per check on the local Postgres (paired,
  median of 9), so it runs at every check. `licence-household.web.test.ts` "no address stored"
  searches every row for the request's address in 7 forms.

**The VPN and data-centre range list** (`apps/web/src/server/ranges-data.ts`, numbers only, never
dotted addresses):

- **Source:** [rezmoss/cloud-provider-ip-addresses](https://github.com/rezmoss/cloud-provider-ip-addresses),
  its `all_providers` merged IPv4 and IPv6 lists: the cloud and hosting providers' own published
  ranges, a few hosts with no feed (Hetzner, OVH), and some VPN and relay exits.
- **Licence:** CC0 1.0 ([LICENSE](https://github.com/rezmoss/cloud-provider-ip-addresses/blob/main/LICENSE),
  read 2026-12-12): "(iv) for any purpose whatsoever, including without limitation commercial,
  advertising or promotional purposes". No attribution needed. The providers' own files carry
  no licence text (AWS, Azure, Oracle, DigitalOcean, Cloudflare, Linode, checked the same day).
- **What it misses and over-flags:** most commercial VPNs (their exits are on many small hosts),
  and it flags some company networks and services (Zscaler, Meta, Zoom). That is fine for a date
  that only informs the panel; never refuse a request on it.
- **Refresh by hand**, every few months: `pnpm ranges` (tools/ranges) downloads both lists, merges
  them, writes the file and prints the counts and size; commit it. It refuses a file over 300 KB
  or a list under half the last one's ranges. 2026-12-12: 8,188 IPv4 and 4,260 IPv6 ranges,
  104 KB. IPv6 is kept by its first 64 bits.

## The licence routes (steps 71b1, 71b2, 71c1, 71c2 and 76a1)

How a TV learns its state, redeems a voucher and joins its household
([ADR-016](../adr/ADR-016-licence-trial-token-household.md) §A, §B, §D and §F). The work is in
`apps/web/src/server/licence.ts` (the routes and the token) and `licence-setup.ts` (the signing
key, the policy and whether this is production); each `src/app/v1/licence/*/route.ts` is a thin
wrapper.

| Call | Body | Answers |
|---|---|---|
| `POST /v1/licence/check` | `{tvId, secret, platform, appVersion}` (at most 2 KB; `platform` is `tizen`, `webos`, `android`, or the dev app's `browser`; on Vercel only `PRODUCTION_PLATFORMS`, `tizen` and `webos` until Android's sale at RELAY step 104c) | the token `{doc, sig}` |

- **The token's doc** is `{v: 1, tvIdHash, state, seats, serverNow, expiresAt}`, plus `trialEnds`
  for `trial` and `licence` for `licensed`, and `codeLicence` (what the TV's code holds: `home`,
  `one` with how many, or a pass's end) for a TV on a code that holds something. It holds 7 days
  (`LICENCE_TOKEN_LIFE_MS`).
- **The state, in this order:**
  1. a licence that covers this TV (step 90b1, decision 20; not refunded): its own One or Home, a
     pass voucher whose stacked end is after now, or its code's: a Home (or an upgrade beside the
     code's One) covers every TV on the code; each One covers one TV, first the TV its row names
     (`coveredTvIdHash`: the TV that paid, typed the code or started the payment) while that TV is
     on the code and not covered otherwise, else the earliest-added TV no licence covers
     (`codeCover` in `apps/web/src/server/licence.ts`; computed at every token, never stored) →
     `licensed`;
  2. no licence rule matches, or the first that does has the lock off → `exempt`;
  3. before the trial's end → `trial`, after it → `locked`.
- **The rule is today's:** the request's platform and version, and the country from
  `x-vercel-ip-country`. A TV whose trial began is `exempt` where the lock is off now. Its lock-on
  date stays, so the same trial counts on if a lock comes back.
- **What the server keeps:** a `Trial` row with `tokenHash(tvId)`, `tokenHash(secret)`, the first
  check's platform and time, and the lock-on date. The first TV to send a `tvId` claims it. A
  seated TV's check moves its seat's `seenAt`.
- **The lock-on date** is written once, at the first check under a rule that locks: the later of
  the first check and the rule's `from`. The trial ends `trialDays` (today's) after it.
- **The policy** is the `licence` block of the live config ("The live config" below): the newest
  signed release in the database, else `config/config.signed.json`, bundled into the function.
  A config with no `licence` block turns the lock off: every TV reads `exempt` unless it has a licence.
- **The signing key** is `LABLO_LICENCE_KEY`:
  - **Outside Vercel,** unset: the dev key (its seed is SHA-256 of `lablo.licence.dev-key.v1`,
    public on purpose).
  - **On Vercel** an unset key, a malformed one and the dev key are refused.
  - **A key the config's `licence.tokenKeys` don't list is refused everywhere:** every TV would
    drop its token. **The one exception** (step 34): the dev key outside Vercel, since the
    committed config lists only the production key (lablo-licence-1) and the dev and e2e servers
    still sign with the dev key (config.md, "The licence block").
  - A refusal answers 503 on the licence routes only, and the log says why, for example
    `licence: check failed (LicenceSetupError: on Vercel the licence needs LABLO_LICENCE_KEY (RELAY step 34))`.
- **Making the key** (Omar, at step 34; never in the repo or a chat):
  `pnpm sign-config keygen --out <file outside the repo>` writes the seed and prints its public
  key. `LABLO_LICENCE_KEY` in Vercel is the file's line (or the 43 characters after the colon).
  The public key goes into `config/config.json`'s `licence.tokenKeys`, then the config is signed.
  Keep the seed in the password manager and on paper, like the config keys.
- **Rotating it** (ADR-016 §D): add the new public key to `tokenKeys` and sign the config; wait a
  day (TVs refresh the config every 6 h); change `LABLO_LICENCE_KEY` and redeploy; drop the old
  key from `tokenKeys` 70 days later, never sooner: a TV with a licence keeps its last token 60 days
  without our server (longer while we are down), and one whose key is gone counts for nothing.
- **The refusals:** 400 a body the protocol refuses (the dev app's `browser` platform too, on
  Vercel); 413 over 2 KB; 401 another secret for a claimed `tvId`; 429 past 120 checks in 10
  minutes from one address, or past 100 new TVs in a day from one address (`Retry-After`; a TV
  the server knows never meets the second limit); 503 when the database, a service or the setup
  fails.
- **Every answer** carries `access-control-allow-origin: *` and `cache-control: no-store`; the
  preflight allows `content-type`.
- **Tests:** `pnpm test:web` (`apps/web/test/licence.web.test.ts`, 34 tests against Postgres,
  with the no-plaintext search over every table's rows and the log); `pnpm test` runs
  `licence-setup.test.ts` (the key and the policy); `pnpm e2e:web --project=phone licence` (one
  test over HTTP against `next start`).
- **By hand** (after `pnpm web:dev`):
  `curl -s -X POST http://localhost:3100/v1/licence/check -H "content-type: application/json" -d "{\"tvId\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"secret\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"platform\":\"webos\",\"appVersion\":\"1.1.0\"}"`
  answers a token whose doc says `"state":"exempt"`.
- **The licence routes of step 71b2** (ADR-016 §B and §F's "Built in step 71b2"):

  | Call | Body | Answers |
  |---|---|---|
  | `POST /v1/licence/redeem` | `{tvId, secret, platform, appVersion, code}` | the token |
  | `POST /v1/licence/household` | `{tvId, secret, platform, appVersion, householdId, auth, label: {nonce, ct}}` | the token (the household made, the TV seated) |
  | `POST /v1/licence/seat` | the same | the token (the TV joins; at most 5) |
  | `POST /v1/licence/refund-request` | `{tvId, secret, platform, appVersion}` | the token, whose `refund` says `asked`; 409 `none_here`, `too_late`, or `conflict` with no paid licence of this TV's ([licence.md](licence.md), "When a buyer wants the money back") |
  | `POST /v1/licence/seats` | `{tvId, secret, householdId, auth}` | `{seats: [{seat, label, addedAt, seenAt, self}]}` |
  | `POST /v1/licence/seat/remove` | the same, plus `seat` | the seats left |

  - **A voucher** is a `Voucher` row with the SHA-256 of its code (`voucherHash`):
    `pnpm licence voucher --kind one|home|pass|lock --yes` makes them and prints each code once
    ([licence.md](licence.md); a beta tester's is a `home`). One TV uses a `one`, `home` or
    `pass` code once (a `one` covers the TV that typed it); a `lock` code
    (step 71d) gives no licence and ends the TV's trial, using a use at each redeem. A redeem
    answers 404 for an unknown code and 409 once it is used up.
  - **A household** is made by its first TV's create; the first TV to send a `householdId`
    claims it with its `auth`. Another `auth` is refused (401); a sixth seat, or a TV seated in
    another household, gets 409. A TV's own voucher licences move to the household it joins.
  - **The seat list and a removal** need the household's `auth` and a TV the server knows (any
    TV with the code, seated or not). A removed TV keeps its trial; the household its licences.
  - **Their refusals:** 400 a body the protocol refuses (and `browser` on Vercel), 413 over 2 KB,
    401, 404 (an unknown voucher, household or seat), 409, 429 past 10 redeems an hour, 30
    creates, joins and removals in 10 minutes, 60 lists in 10 minutes, or 30 new Lablo codes a day
    (step 98d2; a join, or a create for a code that is there, doesn't count), from one address; 503.
  - **Tests:** `apps/web/test/licence-household.web.test.ts` (42 against Postgres, with the
    no-plaintext search over the labels' text, the Lablo code, the household's key and `auth` and
    the voucher's code); the e2e's second test (a voucher, a household of two, a seat removed).
- **The purchase (step 71c1;** ADR-016 §F's and §G's "Built in step 71c1"):

  | Call | Body | Answers |
  |---|---|---|
  | `POST /v1/licence/purchase` | `{tvId, secret, platform, appVersion, householdId, auth, country, store, product, receipt}` | the token |

  - **`store`** is `samsung`, or `fake` outside Vercel (the desktop dev app and the e2e; refused
    on Vercel with 400). **`country`** is the TV's own, two capital letters ("The country code
    must be retrieved from the TV"). **`receipt`** is Samsung's `InvoiceID` or the fake store's
    receipt; the server keeps only its b64url SHA-256 (`storeRefHash`) in `Licence.receiptHash`.
  - **The licence belongs to the household the request proves** (`householdId` and `auth`). The
    answer is the calling TV's token: a TV not seated there sees the licence once it joins.
  - **Samsung's path** (`apps/web/src/server/stores/samsung-dpi.ts`): `invoice/list` for the
    household (`CustomID` = the household id, the TV's `OrderCustomID` at `buyItem`), `ItemType`
    `"2"`, pages of 100 until `EOF`, keyed by `CheckValue` (Base64 HMAC-SHA256 under the DPI key
    over `AppID + CustomID + CountryCode + ItemType + PageNumber`); the invoice must be there, not
    cancelled, and of the product asked for (`LABLO_ONE`, `LABLO_HOME` or `LABLO_HOME_UPGRADE`);
    then `invoice/verify`, the licence row, and `invoice/apply` when the list says it is unapplied.
  - **No product ends** (`until` null); the row names the buying TV (`coveredTvIdHash`), which a
    One covers first.
  - **Pass vouchers stack** (the pass is a voucher kind only since decision 20): each pass starts
    at the later of its own start and the previous pass's end, so a second pass adds a year; a
    refunded pass takes its year back. A row's `until` is its own end; the token's is the stack's.
  - **A retry** (a lost answer) answers the token and writes nothing more; Samsung's invoice is
    listed and verified again, and applied only if it still isn't.
  - **Its refusals:** 400 a body the protocol refuses (and `fake` or `browser` on Vercel); 413;
    401 another secret or another `auth`; 404 an unknown household, or an invoice the household's
    list doesn't hold; 409 an invoice cancelled, of another product or not ours, or a receipt
    another household holds; 429 past 20 purchases in 10 minutes from one address; 503 when the
    database fails, when Samsung's env is unset or malformed (Samsung purchases only), or when
    Samsung answers anything but success, an HTTP error, a bad answer or nothing within 5 s
    (the log shows only `SAMSUNG_…`, never a key, an invoice or a household). A failed apply
    answers 503 and keeps the licence; the TV's retry applies it.
  - **Tests:** `apps/web/test/licence-purchase.web.test.ts` (against Postgres, Samsung played by
    a fake; the no-plaintext search through the route file with the real DPI client behind a
    scripted `fetch`), `apps/web/test/samsung-dpi.test.ts` (the client and its env, in
    `pnpm test`), the e2e's third test (two passes in the fake store stack; a Samsung purchase
    answers 503 on a server without its env).
  - **By hand** (after `pnpm web:dev`, with a household made as above): the same body with
    `"country":"US","store":"fake","product":"one","receipt":"fake-1"` answers a token whose doc
    says `"state":"licensed"`.
- **Samsung's lists' CheckValues (step 76a1;** ADR-016 §G's "Built in step 76a1"):

  | Call | Body | Answers |
  |---|---|---|
  | `POST /v1/licence/samsung` | `{tvId, secret, country, list: "products", agreed}` (403 `agree_first` without the terms now published, Task 10), or `{tvId, secret, householdId, auth, country, list: "purchases", page}` | `{appId, zone, checkValue}` |

  - **Why:** the TV reads Samsung Checkout's product list and its household's purchase list itself
    (`webapis.billing`, step 76a2), and each needs a `CheckValue` keyed with the DPI key, which
    never ships in the app. The server makes it from `SAMSUNG_DPI_KEY` and calls nobody: the
    product list's over `AppID + CountryCode`, the purchase list's over `AppID + CustomID +
    CountryCode + "2" + PageNumber` (the household id as `CustomID`, as the purchase's own list).
    `appId` and `zone` are `SAMSUNG_APP_ID` and `SAMSUNG_DPI_ZONE`.
  - **Who gets which:** the product list's to any TV the server knows (it checked once); the
    purchase list's to a TV the server knows that proves the household, one page (1 to 20) per
    ask. Nothing is written or registered.
  - **Its refusals:** 400 a body the protocol refuses; 413; 401 a TV the server doesn't know,
    another secret or another `auth`; 404 an unknown household; 429 past 60 asks in 10 minutes
    from one address (its own limit, `licence-store`); 503 while Samsung's env is unset or
    malformed (before the database).
  - **Tests:** `apps/web/test/licence-samsung.web.test.ts` (against Postgres, Samsung played by a
    fake; through the route file with the real client: the values Python's hmac gives, no call
    out, neither the key nor a secret in the answers or the log), `samsung-dpi.test.ts`'s "the
    lists the TV reads itself".
- **Paymentwall's pingback (step 71c2;** ADR-016 §F's and §G's "Built in step 71c2"):

  | Call | From | Answers |
  |---|---|---|
  | `GET /v1/licence/paymentwall?uid=…&goodsid=…&type=…&ref=…&sign_version=3&sig=…` | Paymentwall's server | `OK` (`text/plain`), or `{error}` |

  - **Paymentwall calls it** after a payment in its own TV screens on the LG (its Smart TV SDK,
    steps 75a–75b), and again every 30 minutes until it gets `OK`. **`uid`** names the household:
    the LG sends the id's 32 bytes as 64 lowercase hex characters (Paymentwall's user id is
    alphanumeric; step 75a1), and a 43-character id is taken too. **`goodsid`** is the product
    (`LABLO_ONE`, `LABLO_HOME` or `LABLO_HOME_UPGRADE`), **`ref`** Paymentwall's reference, kept only as its
    b64url SHA-256 in `Licence.receiptHash` (store `paymentwall`). **`REVENUE_PAYMENT`** is what
    the buyer paid in US dollars (a custom pingback parameter, set up as in step 8 above).
  - **The checks, before any database work:** the query (at most 4096 characters; plain names,
    each once; `uid`, `goodsid`, `type`, `ref`, `sig` present; `sign_version` `3`), the source on
    Vercel (`216.127.71.0/24`, Paymentwall's one documented range), the env, then the signature:
    SHA-256 hex over every parameter but `sig`, sorted by name, `name=value` joined with nothing
    between, the secret key appended (`apps/web/src/server/stores/paymentwall.ts`). No rate limit:
    an unsigned request costs no database or Upstash call.
  - **Type 0** gives the household the licence (no end; a One's row names the TV of the
    household's payment start, `POST /v1/licence/payment`, while under 7 days old; that start
    may name its `product`, and answers 409 for `upgrade` on a household holding no One or a
    Home already, step 90c1, writing nothing, and **403 `not_offered`** where Lablo isn't
    offered, by the request's country or the one the TV's store last said, writing nothing,
    and **403 `agree_first`** without `agreed` naming the terms now published (`TERMS_VERSION`:
    the box beside the TV's pay button, legal Task 10), writing nothing;
    the TV opens the form or the QR only after this route's yes); a resent
    `ref` writes nothing. **It must say what was paid** (step 75a1): `REVENUE_PAYMENT` at or above
    the product's floor (step 94e2: the admin panel's `PriceFloor` row, read with the price book
    and kept a minute; while the table has no row for the product, `PAYMENTWALL_FLOOR_USD`: One
    US$3, Home US$5, upgrade US$2), because the Smart TV SDK sends the price from the TV unsigned.
    **And two-thirds of the product's price in its country** (step 98c2, `paymentFloorUsd`; the
    higher of the two counts): the price is the price book's, in US dollars, the lower of the
    website's and LG's there (`leastUsd`: the country's own rows, else the least that channel
    charges anywhere; a price that ended counts 14 days more, since LG's prices are
    set by hand). The country is the household's (its payment start's, else the one of its TV that
    checked last) or the website order's; not known: the least anywhere. With no `web` or `lg`
    row for the product, only the product's floor holds: **put LG's and the website's prices in the
    panel's book before the sale opens.**
    Missing, malformed or under it: 400, no licence, the log says `price`, and (not for an
    `is_test` pingback) a `PaymentIssue` of kind `under_floor` for the panel, once per `ref`. The
    floor unreadable (the database down): 503, nothing written, the log says `floor:
    PriceBookUnavailable`; Paymentwall resends. If the log shows `price` for real buyers, check the
    project's custom pingback parameters first; a real purchase refused so can be applied with
    the admin CLI once checked in Paymentwall's dashboard (one case: Paymentwall took the buyer
    for another country than our server did, and charged that country's price). **Type 2** (a refund, a chargeback, fraud) marks it refunded: the
    TVs lock at their next check. A refund that comes before its purchase writes the licence
    refunded, so the purchase then adds nothing. **Other types** answer `OK` and change nothing.
  - **A test pingback** (`is_test=1`, from the project's Test Pingback Tool or a test payment).
    On Vercel a test purchase gives nothing unless `PAYMENTWALL_TEST_UNTIL` names a day that isn't
    over (step 98c1): `OK`, nothing written, and the log says `test purchases are closed`. While it
    does, and always off Vercel, one for a real household gives a real licence, and one for an order
    pays it (`pnpm licence refund --store paymentwall --ref <ref>` refunds it); for an
    unknown household or product it answers `OK` and writes nothing. A live one for an unknown
    household or product answers 404, so Paymentwall's dashboard shows it. A test refund is always
    taken.
  - **Its refusals** (no CORS header; only Paymentwall calls it): 400 a malformed query or another
    signature version; 413 over 4096 characters; 401 outside Paymentwall's range on Vercel, or a
    wrong signature; 404 as above; 503 when the env is unset or malformed, or the database fails.
    The log gets one line per refusal, by reason only, for example
    `licence: paymentwall refused (signature)` (also `query`, `version`, `size`, `source`,
    `household`, `product`, `price`): never `uid`, `ref`, a key or an address. The 400s include
    `price` (above). If Paymentwall's dashboard
    shows 401s and the log says `source`, Paymentwall has sent from outside its documented
    range: check its pingback page for a new range before widening `RANGE` in `paymentwall.ts`.
  - **Tests:** `apps/web/test/licence-paymentwall.web.test.ts` (against Postgres, with the
    no-plaintext search through the route file over both refs, both keys and the signatures),
    `apps/web/test/paymentwall.test.ts` (the query, the range, the signature against Python's
    hashlib, the env, the hex `uid` and the floor; in `pnpm test`), the e2e's fourth test (a
    pingback signed with the e2e server's made-up keys, from `apps/web/test/web-db.ts`, with the
    hex `uid`: refused under the floor, licensed, then refunded).
  - **By hand** (after `pnpm web:dev` with made-up `PAYMENTWALL_*` values in `apps/web/.env`, and
    a household made as above): sign the query with those values in Node, for example
    `node -e "const q={uid:'<householdId>',goodsid:'LABLO_HOME',slength:'',speriod:'',type:'0',ref:'b1',sign_version:'3',REVENUE_PAYMENT:'24.99'};const b=Object.keys(q).sort().map(k=>k+'='+q[k]).join('');q.sig=require('crypto').createHash('sha256').update(b+'<secret key>').digest('hex');console.log(new URLSearchParams(q).toString())"`,
    then `curl "http://localhost:3100/v1/licence/paymentwall?<that query>"` answers `OK`, and the
    seated TV's check says `"state":"licensed"`.
- **No migration:** the tables are step 71a's. Nothing here is in production before step 34.

## The live config (step 94f1)

What `GET /v1/config` serves and what the licence routes decide by (`apps/web/src/server/live-config.ts`).
Until step 94g's panel uploads one, production has no release and both read the bundled file.

- **What reads it:** `/v1/config` answers its exact `doc` and `sig` text (the TVs verify the
  signature themselves); `licenceDeps()` takes its `licence` block as the policy of every
  `/v1/licence/*` route (`licenceRoute`'s default), the Paymentwall pingback included.
- **Where it comes from:** the `ConfigRelease` table (migration `20261214100000_config_release`):
  the signed doc's text, its signature, its `issuedAt` and `expiresAt` (copied from the doc; unique
  `issuedAt`), the signing public key (`keyId`) and a `note`. The panel's role reads it by default
  privileges; 94g gives it the upload's INSERT.
- **Which row:** the newest of the last 5 by `issuedAt` that passes four checks, each skip logged
  as `live config: release <id> skipped (<check>)`:
  1. `signature`: it verifies with `config/keys.json`'s production keys; outside Vercel (no
     `VERCEL` env) the dev key too, so the dev and e2e servers take a `pnpm sign-config sign --dev` doc.
  2. `doc`, `times`: it parses as a config doc whose `issuedAt` and `expiresAt` are the row's.
  3. `trial-days`: its `licence.trialDays` is `LICENCE_TERMS.trialDays` (the terms and the home
     page quote it).
  4. `token-keys`: its `licence.tokenKeys` lists the server's licence public key, else every TV
     would drop its token. Not applied outside Vercel with the dev licence key, or when the
     licence setup fails (its routes answer 503 then): the TVs still get the release's kill rules.
- **The bundled file wins when it is newer** (by `issuedAt`): a deploy with a newer signed file is
  never shadowed by an older release.
- **Expiry is not a check:** a TV keeps an expired doc in force and refuses an older one, so an
  expired newest release still decides. The daily job's Sunday digest says its days left (step
  94f6b, "The daily job's pushes"), and the panel's home shows them, red under 30.
- **It never fails:** each instance keeps what it read for 60 s (a new release reaches every
  instance within a minute); calls during a read share it; a read is capped at 1 s; any error
  serves the last good value at any age, else the bundled file, and is never kept (the next call
  reads again; the log says `live config: read failed (<kind>)`). With no database at all,
  `/v1/config` still answers the bundled bytes.
- **A licence-key rotation still needs a committed file:** `licenceSetupFrom`'s boot check reads
  the bundled file's `tokenKeys`, so the new key goes into `config/config.json`, signed and
  deployed, as "Rotating it" above says. A release alone can't add it.
- **Tests:** `pnpm test` runs `apps/web/test/live-config.test.ts` (the checks, the cache, the
  fallback) and `config.test.ts` (on Vercel with no key and no database: the bundled bytes);
  `pnpm test:web` runs `live-config.web.test.ts` (the real routes: a release that locks a country
  turns a new TV's `exempt` into `trial` once the kept read is a minute old) and the table's pins
  in `database.web.test.ts`; `pnpm e2e:web live-config` checks the built server: `global-setup.ts`
  seeds a release in the third server's `lablo_e2e_book` (never in the shared `lablo_e2e`).
- **By hand** (after `pnpm web:dev`): sign a doc with `pnpm sign-config sign --dev`, insert its
  text, signature and times into `ConfigRelease`, wait a minute, and `curl -s http://localhost:3100/v1/config`
  answers it.

## The website sale (step 78w2)

ADR-016 §F's and §G's "Built in step 78w2" and §F's "Built in step 78w3";
`apps/web/src/server/sale.ts`; the buy page `apps/web/src/app/buy/page.tsx` and `apps/web/src/buy/`.

| Route | Who calls it | Answer |
|---|---|---|
| `POST /v1/licence/order` with `{"product": "one" \| "home", "lang": "en" \| "ar"}` | our buy page (same origin: no CORS header) | 201 `{order, code, amount, currency, widget}` |
| the same with `"household": "<43 base64url characters>"` (step 78w4a) | our buy page opened from a TV's QR (`/buy?h=`) | 201 `{amount, currency, widget}`: no order, no code |
| `GET /v1/licence/order/<id>` | our buy page, polling | `{state}`: `pending`, `paid` or `refunded` |
| `GET /v1/licence/paymentwall` (the pingback above) with the order id as `uid` | Paymentwall's server | `OK` |

- **The order** makes the order id (`o` and 32 hex characters: Paymentwall's `uid`), a voucher
  code (12 characters, answered once; the `WebOrder` row keeps its hash) and the widget URL,
  signed with `PAYMENTWALL_SECRET_KEY` for the price of the geo header's country. The server
  never calls Paymentwall: the buyer's browser opens the URL. It sends
  nothing about the buyer but the optional `email` a buyer typed (step 87: "A buyer's email"
  below), so Paymentwall mails its own receipt there too.
- **The code is no voucher until the payment:** the type 0 pingback for the order writes its
  `Voucher` row (one use), and a TV then redeems it on the Licence page as any voucher. A type 2
  (refund, chargeback) closes the code and refunds the licence it gave; the TV locks at its next
  check.
- **Where it sells:** only in a country with a price of its own, and only where Lablo is offered
  (the signed config's `offer`: runbook config.md, "Where Lablo is offered"). There is no default
  price: without one, or for a buyer whose country isn't known, `/buy` has no offers and the
  order answers 404; for a country off the list the order answers 403 `not_offered`. **A payment
  already made is never refused for either** (the pingbacks and the redeem don't read the list).
  An old `*` row of the price book stays in it and sells nothing.
- **`LABLO_WEB_PRICES`** (the fallback for one release: read only while the admin panel's price
  book has no website row; admin.md "Prices"): a JSON object whose keys are a country's two
  capital letters (`*` is refused); each value has `currency` (three capital letters), `one` and/or `home`, and
  optionally `upgrade` (each price text, 1 to 6 digits and two decimals, above zero) and a
  country's `lock` (below). `upgrade`
  (a One's upgrade to Home, step 90b4) sells only on a TV's QR (`/buy?h=`) whose household holds
  a One and no Home, not refunded (`upgradable`, step 90c1; a TV's own One doesn't count); a
  website code is never an upgrade (`WEB_PRODUCTS`). A product left out of a country's entry
  isn't sold there. `/buy` shows Home first, then One (the TV's order,
  decision 20's Q4).
- **The QR's upgrade** (step 90c1): for such a household, when its country's entry prices
  `upgrade`, `/buy?h=` shows the upgrade's card ("Upgrade to Home", Home's accent) in Home's place,
  then One: it covers the same TVs for less. Without an `upgrade` price it shows Home and One as
  before. Its Paymentwall product is `LABLO_HOME_UPGRADE`, and the paid upgrade turns the code's
  One into Home on every TV. The order route still sells Home to such a household (only the page
  leaves it out), and answers 409 for an upgrade to a household that may not have one (no One, a
  Home already, the One refunded). The page reads the household's licences; if the database
  fails there it offers Home and One, and logs `sale: the buy page could not read the
  household (<kind>)`.
  **The QR's price is the one of the country its TVs are in** (step 98c2, `householdCountry`: the
  payment start's, else the one of the TV that checked last), on the page and in the order,
  whatever the phone's address. Not known: no price, and the page says to scan a new QR code
  (the TV's next payment start brings its country). Only when the page can't read the
  household (a database failure, or past the caller's limit) does it show the phone's country's
  prices; the order reads it again, and charges the TVs' country's.
  **Keep each price above the pingback's floor** (`REVENUE_PAYMENT` in US dollars: the panel's
  `PriceFloor`, else One $3, Home $5, upgrade $2; and two-thirds of the country's price), or its
  payments are refused with 400 (`price`) and kept as `under_floor` payment issues.
- **Every code is locked to its country** (step 90e; `codeLock` in `sale.ts`): a code bought on
  `/buy` redeems only on a TV in the country whose price was paid, with or without the entry's
  `lock`: the order keeps the country as `WebOrder.lockedTo` when it is made, so a later price change never
  locks or frees a code already sold (one sold at the old default
  price has none, and works anywhere), and a reissue keeps it. `/buy` says so under the promise
  ("Codes bought here work only on TVs in <country>") and under the gift tick. A TV's country is
  the one its licence rules are matched with: its trial's country once its trial began under a
  rule that locks, else the request's geo header (a VPN can pass today; step 94c adds VPN signs).
  The redeem of a locked code on a TV in another country answers **403 `other_country`** before
  any write (the TV says "This code works only on a TV in the country where it was bought"); the
  TV that already holds the code's licence still gets its token. The QR route (`/buy?h=`) sells
  to a household, not a code, and never locks.
- **Egypt sells codes only with `"lock": true`** (decision 20's Q7, steps 90b4 and 90e;
  `HOUSEHOLD_ONLY_COUNTRIES` in `sale.ts`; only `true` or `false`): an `EG` entry with it prices
  `/buy?h=` and codes. Without it the entry prices `/buy?h=` (and its order with
  `household`) and nothing else: `/buy` without `h=` from Egypt says "not sold in your country",
  and an order of a code answers 404. Without an `EG` entry, Egypt is sold nothing.
  For example: `{"US": {"currency": "USD", "one": "12.99", "home": "24.99", "upgrade": "12.00"},
  "EG": {"currency": "EGP", "one": "299.00", "home": "499.00", "upgrade": "200.00", "lock": true}}`.
- **Its refusals:** 404 while the sale is off or the product has no price in the buyer's
  country, or (with `household`) a household the server doesn't know; 403 `not_offered` where
  Lablo isn't offered; 409 an upgrade to a
  household that may not have one; 400 a body other than exactly `product` and `lang`, or those
  and a well-formed `household` (only with `household` may `product` be `upgrade`); 413 over 256 bytes; 429 past 30
  orders an hour, or 120 state reads in 10 minutes, per address; 503 when the prices, the
  Paymentwall keys or the database fail (the log: `sale: order failed (<reason>)`).
- **The log lines** (none holds a code, a `ref` or a key): `licence: paymentwall order paid twice
  (refund the second payment in Paymentwall)` (a second payment of one order: refund it in
  Paymentwall's dashboard; the code stays good), `licence: paymentwall order refund of another
  payment changed nothing`, and `licence: paymentwall refused (order)` or `(product)` (an
  unknown order, or the pingback names another product: 404, Paymentwall's dashboard shows it).
- **Unpaid orders** are deleted 30 days after they were made, by the next order. A payment that
  arrives later is refused (404); refund it in Paymentwall's dashboard.
- **Support:** `pnpm licence lookup --store paymentwall --ref <ref>` shows the order a payment's
  `ref` paid (runbook licence.md).
- **Tests:** `apps/web/test/sale.test.ts` (in `pnpm test`), `sale.web.test.ts` (Postgres, with
  the no-plaintext search through the route files), the e2e's last test in
  `apps/web/e2e/licence.spec.ts` (`E2E_SALE_ENV` in `apps/web/test/web-db.ts` sets made-up prices
  on the e2e server).
- **By hand** (after `pnpm web:dev` with made-up `PAYMENTWALL_*` values and `LABLO_WEB_PRICES` in
  `apps/web/.env`): `curl -X POST http://localhost:3100/v1/licence/order -H "content-type:
  application/json" -H "x-vercel-ip-country: US" -d "{\"product\":\"home\",\"lang\":\"en\"}"` answers 201; sign a type 0
  pingback with that `order` as `uid` (the Node line above, `goodsid` `LABLO_HOME`); then
  `curl http://localhost:3100/v1/licence/order/<order>` says `paid`. Don't open the widget URL
  with made-up keys.
- **The migration** `20261203120000_web_orders` joins step 34's first `prisma migrate deploy`.

### The buy page, `/buy` (steps 78w3, 78w3c, 78w4a)

- **While the sale is off** (`LABLO_WEB_PRICES` unset or empty) `/buy` is a 404, as the order
  route. With malformed prices it shows "try later" and logs `sale: the buy page's prices refused
  (<error>)`, naming the variable only.
- **What the buyer sees:** the offers for the geo header's country (none, or Lablo isn't offered
  there: "not sold in your country"), with the refund of that country under them (`refundLine`,
  `packages/protocol/src/refunds.ts`: the one table the TV's Buy screen, the code mail and the
  terms read too), in English or Arabic (`?lang=`, else the browser's language). Buying keeps the code in
  the browser's `localStorage` (`lablo.buy.<order>`: `{code, product, expires}`, 30 days from the
  order), then opens Paymentwall's widget in the same tab. A browser that won't keep it gets "This
  browser won't keep your code while you pay" and no payment starts. Paymentwall sends the buyer
  back to `/buy?order=<id>&lang=<lang>` (in any tab of that browser), which polls the order every
  3 s (20 tries, then "Check again") and shows the code once `paid`, with "Copy the code" and
  "Email this code to myself" (a `mailto:` with no address: the buyer's own mail app opens with the
  code and the TV's path; nothing reaches our server).
- **"I've saved it"** removes the code from the browser and shows "Your code was removed from this
  browser", with "Show the code again" while the page stays open (a mis-tap's undo: the same entry,
  the same expiry). After a reload the page says "This browser doesn't have the code". Each load
  purges this page's entries past their 30 days (only `lablo.buy.` keys).
- **The success URL's origin** is the browser's `Origin` when its host is the request's `Host`,
  else the request URL's (`sale.ts`'s `pageOrigin`): `next start` writes `request.url` as
  `localhost`, and a buyer sent back to another origin finds no code. Check it once on the first
  deploy (step 34): an order's widget URL holds `success_url`.
- **"This browser doesn't have the code"** (another browser or device, storage cleared, 30 days
  past, or "I've saved it" tapped): a buyer who gave an email has the code mail, and "Lost your
  code?" (`/buy/lost`, step 87e) makes a new code by themselves. Without an email, the buyer
  writes to the contact address with the reference on Paymentwall's receipt. The website keeps the
  code's hash, and a copy sealed to the panel's key that only the panel can show; support replaces the code with `pnpm licence reissue --order <id>` (step 78w3b,
  [licence.md](licence.md) "Reissues"), which closes the lost one. It refuses when a TV used the
  code.
- **By hand** (`pnpm build:web`, then `next start` with made-up `PAYMENTWALL_*` values and
  `LABLO_WEB_PRICES`): open `/buy`, pick an offer; the tab goes to Paymentwall's URL (don't pay with
  made-up keys). Sign a type 0 pingback for the order (above), then open
  `/buy?order=<order>&lang=en` in any tab of that browser: the code shows. To see the purge, set an
  entry's `expires` in the past in the browser's storage and reload.
- **A TV's QR, `/buy?h=<household id>&lang=`** (step 78w4a; the TV's screen is step 78w4b): the
  offers read "Buy a licence for your TV" and "Pay here and your TV unlocks by itself. There's no
  code to type." A buy posts the order with `household` and opens the widget; nothing is kept in
  the browser. Paymentwall's `uid` is the household as 64 hex characters (the LG's form), so the
  pingback's household branch gives the licence: `pnpm licence lookup --store paymentwall --ref
  <ref>` shows the household. Paymentwall sends the buyer back to `/buy?h=<id>&paid=1&lang=`,
  which says "Your TV unlocks by itself, usually within a minute" and, if it hasn't after a few minutes,
  to choose Check now in the TV's Settings › Licence. **This page doesn't confirm the payment**:
  the TV does, at its next check. A malformed `h`, or a household the server doesn't know (404),
  shows "This link from your TV doesn't work" with "Buy a code instead" (the code's sale). A refund (type 2) refunds the household's licence; its TVs lock
  at their next check. By hand: with a local TV on a Lablo code, open `/buy?h=<its household
  id>&lang=en`.
- **Tests:** `apps/web/test/buy.test.ts` and `sale.test.ts` (in `pnpm test`); e2e
  `apps/web/e2e/buy.spec.ts` (phone project, `pnpm e2e:web apps/web/e2e/buy.spec.ts
  --project=phone`), which stands in for Paymentwall's host with `page.route`; screenshots in
  `artifacts/screenshots/buy-*.png`.

## A buyer's email (decision 16, step 87)

[ADR-019](../adr/ADR-019-buyer-email.md) has the design, the files and every number; the privacy
policy's "Emails about your purchase" and "How long we keep an email" say the same to buyers.

| Route | Who calls it | Answer |
|---|---|---|
| `POST /v1/licence/order` with `email` (and `gift`) | the buy page's optional box | 201 as before; the order's `BuyerMail` row and the sealed code in the same statement |
| `GET /v1/cron/daily` | Vercel's cron, 06:00 UTC (`apps/web/vercel.json`), `Authorization: Bearer <CRON_SECRET>` | 200 with the counts (`codeMails`, `mailsToday`, each sweep's, `reminderRows` among them; `stored`: the bytes of the database, its telemetry and the stored files; `env`: which of the "Vercel's environment" names are set, never a value, for the panel's `/settings`, step 94h5a), `no-store`; 401 another header; 503 no `CRON_SECRET` or the job failed |
| `POST /v1/licence/lost` `{email, lang}` | `/buy/lost` | 202 `{}` before any lookup, whoever bought |
| `POST /v1/licence/lost/new?t=` | `/buy/lost/new`'s button | 200 `{code, product}`; 409 used or refunded; 404 a dead link |
| `POST /v1/buyer/stop?t=` | `/remind/stop`'s button, and a mail app's one-click POST (RFC 8058) | `{status: 'stopped'}`: every row of the address and its claimed reminders gone; 404 a bad signature |

- **Resend's free plan** (decision 17) takes 100 mails a UTC day and 3,000 a month. A mail past
  either is refused (`MAIL_QUOTA` in the log, with `429 daily_quota_exceeded`): a code mail is
  tried again by the next day's run, which starts no other mail once it meets the
  quota itself. A mail a page asked for (a lost code, a confirmation) is not retried: a
  confirmation's page answers 503, and the person asks again later.
- **The count and the warnings** (step 88b, `apps/web/src/server/mail-meter.ts`):
  - Resend's day is a **UTC calendar day** (it resets at 00:00 UTC: 02:00 in Cairo, 03:00 in its summer time), and its
    month a UTC calendar month. Each recipient counts, and so does a mail sent from Resend's
    dashboard.
  - The count is Resend's own: the answer to each mail it takes carries the used counts
    (`x-resend-daily-quota`, on the free plan only, and `x-resend-monthly-quota`; digits only are
    read). A count the answer lacks is kept in the services' limiter instead (Upstash on Vercel:
    keys `mail-sent:<UTC date>`, two days, and `mail-sent-month:<UTC month>`).
  - A push to Omar's phone through ntfy (`LABLO_ALERT_NTFY_URL`), **never through the mail
    provider**, once each: at 80 a day (`LABLO_MAIL_WARN_AT`): "Lablo mail: 80 of 100 sent today.
    Plan the switch to ZeptoMail (runbook web.md)."; at the day's cap of 100 (mails fail until
    00:00 UTC; the daily job sends code mails again the next day); at 2,400 of the
    month's 3,000; and at the month's cap. A refusal for a cap warns too. Whichever server instance
    sees a line first warns: the limiter's key `mail-warned:<line>` lets one in.
  - The same words go to the log with "(pushed)", "(no push: …)" or "(the push failed: NTFY_…)".
    Nothing here ever fails or holds back a mail beyond the push's 5 s.
  - The daily job's counts carry `mailsToday`: the day's count as the run last saw it (null when
    it sent no mail).
  - What to do then: "Switching mail provider" below.
- **Until step 34** (no Resend key on Vercel) every buyer-mail route answers
  503 and the buy page hides the box. An order with no `email` works as before, and the cron runs its sweeps and tries no
  mail.
- **`LABLO_MAIL_SECRET` is never rotated** ("Vercel's environment" above). If it ever leaks:
  that is a decision for Omar, since a new one breaks every link already mailed and every code
  still waiting for its mail (those buyers then need "Lost your code?" or support's reissue).
- **The cron** may run late within its hour, twice, or not at all for a day: every part is safe
  to run again, and a missed day is caught up by the next. To run it by hand (locally, or once on
  production after step 34 to check it): `curl -H "Authorization: Bearer <CRON_SECRET>"
  https://<domain>/v1/cron/daily`. Its log names counts and error kinds only, never an address.
- **Locally:** `pnpm web:dev` uses the memory sender; `GET /dev/mail?to=<address>` lists what
  was sent there, and `POST /dev/mail?to=&refuse=1` makes the sender refuse that address (the
  retry tests). Both answer 404 on Vercel and to any name but this machine's own (`localhost`,
  `127.0.0.1`, `[::1]`, in the URL and in the `Host` header; step 98e1), so not from a phone on
  the LAN.
- **Support's side:** "Lost your code?" replaces most reissues; `pnpm licence forget-email`
  deletes an address ([licence.md](licence.md), "A buyer's email").
- **Tests:** unit `buyer-code-mail`, `daily`, `lost-code`, `lost-pages`, `remind-pages`
  (`apps/web/test/*.test.ts`); Postgres `buyer-mail`, `buyer-code-mail`, `buyer-stop`, `daily`,
  `lost-code` (`*.web.test.ts`); e2e `apps/web/e2e/buy.spec.ts` (the box, the code mail, a gift),
  `remind.spec.ts` (the stop page, the cron's code mail), `lost-code.spec.ts`. (The pass
  reminders and the household's address went with Q6, step 90b4b.)
- **The migration** `20261208120000_buyer_mail` joins step 34's first `prisma migrate deploy`.

## The sale, refund and issue pushes (step 94f6a)

`apps/web/src/server/payment-alerts.ts`; the calls are `alertLater` in `src/server/licence.ts`.
One plain line to Omar's phone through the same ntfy topic as the mail warnings.

- **What is pushed, once each:**
  - a sale: a website order paid (channel `web`), a Paymentwall licence (`web` when a payment
    start priced it, else `lg`), a Samsung purchase (`samsung`, its country the Samsung store's
    that sold it, step 98c2);
  - a refund: Paymentwall's refund pingback (a licence or a website order) and a refund at the
    admin panel's desk (pushed by the panel, below);
  - a new payment issue (`PaymentIssue`: `blocked`, `under_floor`, `paid_twice`, `unknown_order`,
    `paid_late`, `refund_asked`) with its store, and `upgrade_alone` when Paymentwall's refund of a
    One leaves a paid upgrade with none (the panel finds it from the licences; it is no row).
  - The words: "Lablo sale: home, web, SA, 99.99 SAR", "Lablo refund: one, lg, AE, US$12.99",
    "Lablo payment issue: paid_twice (paymentwall). Refund or apply it from the panel's home."
    Paymentwall's test pingbacks say "Lablo test sale". The product, channel, country and
    amount only: never an email, a code, a household or a TV id. The amount is the price in the
    buyer's currency when known, else the US dollars the store reported, else "amount not known".
  - Never twice: a resent pingback, a retried or restored Samsung purchase, a second refund of the
    same payment and a repeated issue push nothing (each is told by what its write changed).
- **When:** after the answer, through `after()` (the Paymentwall pingback and the TV's purchase
  route set `later`), so no answer waits on ntfy. A failed push is logged by its error's kind and
  never retried; the sale or refund is on the panel either way.
- **At most 50 a Cairo day** (`EVENT_PUSHES_A_DAY`), counted in the services' limiter (Upstash on
  Vercel, key `alert-events:<Cairo day>`, every instance together). The 51st is one push "Lablo: 50
  sale, refund and issue pushes today. The rest are on the panel only until tomorrow (Cairo)."; then
  nothing until Cairo's midnight. With the limiter down, each event is pushed anyway and the log
  says "the day's count failed": a lost sale push is worse than an extra one.
- **Turned on by `LABLO_ALERT_NTFY_URL`** on the site's Vercel project ("Vercel's environment").
  Unset (development, the tests) nothing is pushed or queued. The panel's desk refund
  uses the panel's own `LABLO_ALERT_NTFY_URL` ([admin.md](admin.md)): "Lablo refund: one, web, AE,
  12.99 USD (the desk)", one line per licence, five at most, then "and N more"; a website order's
  licence takes the order's price and channel `web`.
- **Tests:** unit `payment-alerts`, `purchase-price`; Postgres "the pushes" in
  `licence-paymentwall`, the last describe in `licence-purchase` and `buyer-code-mail`; the panel's
  "the desk refund's push" in `desk-writes.admin.test.ts`.

### The daily job's pushes (step 94f6b)

`apps/web/src/server/daily-pushes.ts`, run by the daily job after the daily totals (only within
their 50 s, `DAILY_LIMITS.statsMs`), through the same topic:

- **What is stored** (step 98d2, `stored.ts`), when the database or the stored files pass 50% or
  80% of their plan: "Near a plan's limit" below.
- **The watch flags new since the last run**, in one push counted by kind: "Lablo watch: 2 new
  flags (refused-joins 1, failed-codes 1). Look at the panel's watch page." The flags are the
  panel's watch page's (`apps/web/admin/watch.ts`); one whose household is frozen or TV blocked
  already is not pushed. A flag that goes away and comes back is pushed again.
- **The past week's digest**, Sunday to Saturday in Cairo, once: by Sunday's run (06:00 UTC), or by
  the next run when Sunday's was missed. The first run after a deploy sends the past week's at once.
  Eight lines: the week; sales by channel and their US dollars; refunds, their share of the sales
  and their dollars; trials and how many of the week's new TVs have bought; crashes; active TVs now
  and the top version; the config's days left (or "expired N days ago"); the red-list items new that
  week (what the panel closed counts too: the site can't see the panel's database).
- **What it remembers:** `JobRun('daily').state`, `{watch, digest, stored}`: 16 hex characters of a
  hash of each flag's kind and subject (never the subject), the Sunday of the last digest pushed,
  and the share each store was at (0, 50 or 80). A second run on the same day pushes nothing again. A push that fails, or no push set up, is logged
  ("daily: the digest push failed (NTFY_…)", "daily: the watch was not pushed (…)") and not
  retried: the state moves on. A failure reading them logs "daily: the pushes failed (…)", leaves
  the state, and the run still ends well; the next run tries again.
- **Tests:** unit `daily-pushes.test.ts`; Postgres `daily-pushes.web.test.ts`.

### Samsung's cancellations (steps 94f6c and 98c3)

Samsung tells nobody when it cancels (refunds) a sale, so the daily job reads the invoices again
(`apps/web/src/server/samsung-recheck.ts`), after the sweeps and before the daily totals:

- **Which:** the Samsung licences bought in the last 120 days, not refunded, and not found cancelled
  before; at most 200 a run (`DAILY_LIMITS.samsung`), in an order that changes each
  Cairo day, so past 200 every one is still read on some days. Each household's list is read once
  for all its licences (`allInvoices`: every page, `POST /openapi/invoice/list`), in the store
  country it was bought in (`Licence.country`, step 98c2; a licence without one takes the country
  its TV last sent, `Trial.storeCountry`). The licence keeps only the invoice id's hash, so one
  with neither country, or an invoice the list doesn't hold, counts as `missing` in the run's counts (`samsung: {read, cancelled, missing, left}`).
- **A cancelled one ends its licence** (Omar, 2026-12-16), as a refund at LG or the website does:
  `refundedAt` is set, and the TV locks at its next check. In the same statement the payment is kept
  as a `PaymentIssue` of kind `samsung_cancelled` (store `samsung`, the household and the TV that
  paid), which the household's and the TV's pages show. Nothing is left to press: the panel's home
  doesn't list it, nor an older issue of the same payment. A licence that moved to another household
  and isn't in that one's list is looked for in those of the households that moved to it. A run that ends any pushes one line: "Lablo: 2 sales refunded at Samsung. Their
  licences have ended." (counted apart from the 50 event pushes a day: one a run at most; a run a
  failure cuts short says what it ended first).
- **Samsung marked a sale by mistake:** make one code of the same product in the panel (`/batches`,
  one code, one use; a Home code for a refunded upgrade) and send it to the buyer, who redeems it on
  their TV. For many at once, give the licences back with SQL, which needs Omar's word (show him the
  count first). The job never ends a licence again once its payment has a `samsung_cancelled` issue:

  ```sql
  UPDATE "Licence" AS l SET "refundedAt" = NULL
  FROM "PaymentIssue" AS i
  WHERE i."kind" = 'samsung_cancelled' AND i."store" = 'samsung' AND i."at" >= '<the run, UTC>'
    AND l."store" = 'samsung' AND l."receiptHash" = i."refHash" AND l."refundedAt" = i."at";
  ```
- **Limits:** no list is read past `budgetMs` (40 s; the rest count as `left`). Any failure
  (Samsung's answer, its timeout, Samsung's env unset while a licence waits) ends only the re-read:
  "daily: the Samsung sweep failed (SAMSUNG_HTTP_500)", `samsung: null` in the counts, the licences
  already ended stay so and the next run reads the rest. With no licence to read Samsung is not asked.
- **Tests:** unit `samsung-dpi.test.ts` ("gives every invoice of every page"); Postgres
  `samsung-recheck.web.test.ts` (Samsung faked at its exact list address, any other request
  counted) and "Samsung's cancellations" in `daily.web.test.ts`.

## Near a plan's limit

The pushes that come before a free plan ends (step 98d2), through the same topic as the mail
warnings (`LABLO_ALERT_NTFY_URL`). Each comes once, over all instances, and the same words go to the
log. Every number is a constant in the file named.

| The push | It means | Past the limit |
|---|---|---|
| "Lablo site: 50,000 calls today (UTC). …", and again at 200,000 (`call-meter.ts`) | Vercel's free month is 1,000,000 function runs, so an even day has 33,000. The count is of the calls that ask for a limit, low on a quiet day (an instance adds 200 at a time). | Vercel stops the functions for up to 30 days; a paused site answers 503 `DEPLOYMENT_PAUSED` until Omar resumes it. |
| "Lablo site: 50% of Upstash's 500,000 commands this month are used …", and again at 80% (`call-meter.ts`) | Counted as 3 commands a question, the most it can be, so the real number is lower. | The limits go on in each instance's memory. What every caller shares (the day's email sign-ups) answers 503. |
| "Lablo storage …: the database (telemetry 280 MB): 520 MB, over 50% of the plan's 1.0 GB", and again at 80% (`stored.ts`, read by the daily job) | The whole database of Neon's free project. Telemetry is held at 300 MB, so anything above that is licences, pairings, reports and totals. | Neon takes no new row: no new TV, code or sale. |
| "Lablo storage …: the backups and sync: 5.1 GB, over 50% of the plan's 10.0 GB", and again at 80% (`stored.ts`) | The backups and the sync slots by their rows. A phone's files are not in it (they live a day at most). | Nothing stops: R2 bills each GB a month. |

A store that falls under its share and passes it again is pushed again. The mails have their own
warnings ("A buyer's email"). Neon's compute hours are measured by nothing here: look at them in
Neon's console, in the project's usage.

**What to do:**

1. **Is it growth or one caller?** The panel shows the new TVs (trials, `/sales`) and the active
   ones (`/app-health`). If they grew with the number, it is growth: move that plan up before its month ends (Vercel Pro, Neon
   Launch, Upstash pay-as-you-go). Omar decides, since each costs money.
2. **Calls or commands with no growth:** Vercel › the website's project › Firewall shows the traffic
   by address and path. One address: the same page's IP Blocking. Many addresses on one path: a
   firewall rule on that path.
3. **The database with no growth:** the daily job's counts name the telemetry's part (`stored` in
   `SELECT counts FROM "JobRun" WHERE name = 'daily'`). For the rest, the tables by size:

   ```sql
   SELECT relname AS "table", pg_size_pretty(pg_total_relation_size(relid)) AS "size"
   FROM pg_catalog.pg_statio_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 10;
   ```

   Deleting rows by hand is a production write: it needs Omar's word. The space of deleted rows is
   used again, not given back, so the number doesn't fall at once.
4. **The stored files with no growth:** how many backups a day:
   `SELECT date_trunc('day', "createdAt") AS "day", count(*) AS "backups", sum("size") AS "bytes" FROM "Backup" GROUP BY 1 ORDER BY 1 DESC LIMIT 14`.

**The daily job's numbers** (`DAILY_LIMITS` in `daily.ts`), a run: 200 code mails, none started after
40 s; 1,000 rows a sweep; 50 backups, 50 idle households' sync slots and 200 pairings with their files;
telemetry down to 300 MB; 200 Samsung licences; no day's totals started after 50 s. The route may run
60 s. A day's totals keep the 200 largest keys of each telemetry metric (`STAT_KEYS_MAX`), and the
sales are written first and apart, so a telemetry day that fails (`failed` in `stats`) is tried again
by the next run and takes no sale with it.

## Switching mail provider (decision 17)

Omar moves the mail from Resend to **Zoho ZeptoMail** by hand when the days near Resend's 100 (the
80-a-day push above). There is no automatic fallback, by his choice (2026-12-09). In order:

1. **Start ZeptoMail's account early:** its review takes about 2 working days and asks for
   business details (the company's registration). Until it passes, ZeptoMail also allows about 100
   mails a day. ZeptoMail sends transactional mail only, which is all Lablo sends (codes,
   confirmations, lost-code links). Its prices come from its own page on the day (read
   2026-12-09: credits of 10,000 mails for $2.50, each valid 6 months; the first one free for a
   month).
2. **Add `mail.lablo.net` there** and create the records its setup page gives in Cloudflare
   (DKIM, and its bounce domain). Keep **one `v=spf1` record per name**: Resend's SPF is on
   `send.mail.lablo.net`, so if ZeptoMail asks for an SPF TXT on a name that already has one,
   merge the two into one record instead of adding a second.
3. **The code:** a `ZeptoMailSender` is not built yet (Omar's choice): it becomes a short relay
   leg when he switches. What that leg needs, read 2026-12-09: `POST https://cpaas.zoho.com/v1.1/email`
   with `Authorization: Zoho-enczapikey <key>`, the custom headers (List-Unsubscribe) in
   `mime_headers`; the file joins `FETCH_ALLOWED_RULES` like resend-sender.ts; `createMailSetup`
   chooses it by its env; its own counts and the warnings above are checked against its docs on
   the day.
4. **Then:** its key into Vercel, a deploy, one test mail scored on mail-tester, and Resend's key
   kept for a while as the way back.

## The wipe restored from the real API (step 32d1)

`e2e/backup-api.spec.ts`, in the `tv` project: step 32's "Done when" against `next start`
(architecture.md §3.3 B "Built in step 32d1").

- **What runs:** the TV's dev app with a test device ID (`?device=e2e-api-32d1-<en|ar>`) and the
  test front as its `?api=`, the mock provider. Two tests: English (an Xtream login, then two
  favourites, a movie's place and a show's episode written into the stored profile from the gallery
  page) and Arabic (an M3U link, its guide link and an Arabic name).
- **What it checks:** the look-up's `GET 404`; the upload's `GET 404, PUT 200` (and a preflight);
  the envelope opened in Node (`deriveBackupMaster(<device>, 'browser', <the webOS app id>)`) equal
  to the stored document, its ciphertext no gzip stream, another device's key refused; the `Backup`
  row (`writeTokenHash`, `size`) and the blob (read straight from the API, as a caller of its own,
  so the front's log holds only the TV's requests); `leaks` over every request, row and the blob;
  then the wipe, "Welcome back" with the document back as the envelope held it, the live screen
  with no key, and `GET 200`.
- **Screenshots:** `artifacts/screenshots/backup-api-{welcome,live}-{en,ar}.png`.
- **Only this spec:** `pnpm build:web`, `pnpm web:db`, then
  `pnpm e2e:web --project=tv backup-api` (about 20 s).

## The site's look, "Afterglow" (step 89)

The spec is [docs/design/site-redesign.md](../design/site-redesign.md); the design notes are in
architecture.md's "Built in step 89".

- **A page in the look:** its root is `<div class="site <page>" lang dir>`, then `SiteHeader`,
  `<main>` and `SiteFooter`. The footer's words come from `@lablo/protocol/legal`, so it renders
  only in a server component: a `'use client'` page takes it as a `footer` prop. Every word, `alt`
  and `aria-label` goes through `t()` in the four languages.
- **Colours** only as `var(--color-…)` from `ui/tokens.css`. `test/site.test.ts` refuses a custom
  property with a colour of its own in any other stylesheet. A value code needs (an icon, the share
  image) also goes in `ui/theme.ts`, and the test keeps the two equal.
- **CSS order:** base.css and a page's stylesheet load in no fixed order. A rule that must beat
  base.css' `.site …` needs two classes (`.site.phone`, `.landing .home__back`).
- **Hover** only under `@media (hover: hover)`, the focus ring from base.css (`.site
  :focus-visible`), transitions on named properties, and nothing that moves under
  `prefers-reduced-motion` (base.css).
- **The checks:** `e2e/site.spec.ts` (the fonts from this origin, the fit); `e2e/link-pages.ts`'
  `siteChrome` (the footer ends the page) and `fits` (no sideways scroll, 48 px taps,
  `sharedLines`); the per-page specs' screenshots in `artifacts/screenshots/`. Look at the shots at
  412 and 320 px in English and Arabic. A desktop shot comes from a temporary spec copied into
  `apps/web/e2e/` and deleted after the run: never commit it.
- **Weight:** measure against `next start` (`pnpm build:web`, then `pnpm --dir apps/web start`,
  port 3100) by following the page's `<link>`s, `<script>`s, `<img>`s and its CSS's `url()`s. The
  spec's aims: the hero picture under 300 KB, each font file under 60 KB, no new script. The
  numbers of 2026-12-10 are in architecture.md.

## CI

The `web` job runs when a pull request changes `apps/web/`, `packages/protocol/`,
`packages/crypto/`, `config/` (the signed config is bundled into `/v1/config`),
`vitest.web.config.ts`, `playwright.web.config.ts`, or a shared file (`package.json`, the
lockfile, the workspace file, the workflows); since step 31c3 also the TV app, the packages'
sources, the mock provider, and the TV pairing spec's own files (`e2e/pairing-api.spec.ts` and
the helpers it imports, `tools/engines/src/pair-phone.ts` and the harness's config). It starts a
`postgres:17-alpine` service on port 54329 and the stand-ins (`pnpm web:stand-ins`, with
`LABLO_STAND_INS=1`: step 65a), runs `pnpm test:web` and `pnpm build:web` (with every production
env name set to made-up values, step 65b; the phone and legal specs then expect R2's origin in the
pages' policy, from `LABLO_E2E_R2_ACCOUNT_ID`), installs
Chromium and runs `pnpm e2e:web` (the phone page and the TV's pairing), and when it fails uploads both
projects' screenshots (`phone-screenshots`: `phone-*.png`, `pair-api-*.png`, `remote-*.png`; kept 3 days since 2026-12-06). Since step 77d2 it also
runs for `apps/relay/` and the remote page's spec, whose fourth web server is the relay under `wrangler dev`
(`WRANGLER_SEND_METRICS=false`); the build names the relay's dev origin (`LABLO_RELAY_ORIGIN`). Lint, typecheck and
the unit tests run in `verify`.

Since step 78ci, `verify`'s TV e2e parts (since step 95a `e2e 1/4` to `e2e 4/4`, `text-fit 1/2` and `2/2`, from `.github/scripts/e2e-parts.mjs`; and `e2e throttled`) have nothing to do
when a pull request changes only what the TV e2e never loads: the backend, the relay, e2e:web's own
specs and helpers, unit tests, and the web and relay test configs (`changes.mjs`'s `NOT_TV`). They
still report: each passes in seconds with a "skipped" notice, so a web-only pull request waits on
`web` alone (its two parts since step 95a), and every part still reports its check. A change to a file the TV side loads (`packages/`, `apps/tv/`,
the mock, a shared e2e helper, the workflow) runs them as before (architecture.md, "Built in step
78ci").

## Gotchas

- **`next build` stops once when an AI agent runs it** (Next 16's upgrade nudge) while the installed
  Next.js has a known advisory, and asks to run `next upgrade`. Running the same command again
  within 5 minutes continues. It never stops in CI (no agent, no terminal). Step 29a pinned
  `next@16.4.4`, whose advisory (GHSA-mfr8-8qww-v76h, moderate: `'use cache'` through
  `unstable_cache()`) didn't touch this app. **Step 29b2b moved to `next@16.4.5`** (published
  2026-11-03 18:01 UTC, bumped once two weeks old): npm's bulk advisory API lists nothing for it,
  so the nudge no longer fires (checked 2026-11-17: `build:web` went through on the first run),
  and its native SWC binding (`@next/swc-win32-x64-msvc@16.4.5`) loads under Smart App Control.
  **Before the next bump,** ask the advisory API yourself: POST
  `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` with `{"next":["<version>"]}`
  (`{}` means none), and read the version's date from `https://registry.npmjs.org/next` (`time`).
  16.4.6 (2026-11-09 20:33 UTC) is two weeks old from 2026-11-23 20:33 UTC.
- **Vitest loads a global setup's bare imports from the workspace root**, which doesn't have
  `apps/web`'s dependencies: `global-setup.web.ts` loads `pg` with `createRequire` from
  `apps/web/package.json`. Test files resolve normally.
- **Next's telemetry:** CI sets `NEXT_TELEMETRY_DISABLED=1`. Locally, `pnpm --filter @lablo/web exec next telemetry disable` once.
- `next build` writes `apps/web/next-env.d.ts` and `.next/` (both gitignored, and ignored by lint).
- **`next build` type-checks every file `apps/web/tsconfig.json` includes, the e2e specs too:** a
  type error in `apps/web/e2e/` fails the build.
- **A running `next start` locks `.next` on Windows:** `next build` then fails with `EBUSY ...
  rmdir .next/static/chunks`. Stop the server first (and don't leave a shell's working directory
  inside `.next`).
- **`page.goto('/p#…')` from `/p` only changes the fragment** (no new load). The page reloads itself
  on `hashchange` so a second QR link in the same tab still starts over; the specs open a QR link
  after `about:blank` (`openQr`).
- **Next adds its own `role="alert"`** (the route announcer): look for the page's messages inside
  `[data-testid=phone]`.
- **Stopping a background `pnpm --filter @lablo/web start` (TaskStop) leaves `next start` running**
  on Windows (leg 83): port 3100 still answers. Find it (`netstat -ano | grep ":3100 "`, then the
  process's command line) and stop that pid.
