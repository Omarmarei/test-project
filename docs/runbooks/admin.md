# Runbook: the admin panel (`apps/admin`)

Omar's support and operations panel at `https://joudy.lablo.net` (decision 21, RELAY step 94). It is a Next 16 app in its own Vercel project, with its own Neon database, behind three login layers: Cloudflare Access for his address only, then a passkey (or an authenticator app code or a recovery code), then a step-up within the last 5 minutes for every write. The design and its reasons are in [docs/design/admin-panel.md](../design/admin-panel.md); the overview is [architecture.md §3.6](../architecture.md). Step 94a built the sign-in, the security page and the audit log. The desk and the rest come in 94b onward.

## Commands

| Command | What it does |
|---|---|
| `pnpm test:admin` | The database tests (`apps/admin/test/*.admin.test.ts`) on a fresh `lablo_admin_test` database (`LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_<x>` gives a second run its own), on the `ADMIN_MIGRATE_URL` server: `pnpm web:db` locally, with `apps/admin/.env` copied from `.env.example`. Since step 94b1 it also makes `lablo_admin_test_main` (the same name and `_main`) from apps/web's migrations: the main database the desk reads. The tests read it as `lablo_admin` through the owner's login with `options=-c role=lablo_admin` (`asRole`, `apps/admin/test/admin-db.ts`), so the role never gets a login and `pnpm test:web`'s role test on the same server is not upset. The unit tests run in `pnpm test`. |
| `pnpm build:admin` | Both Prisma clients, then `next build` in `apps/admin`. |
| `pnpm e2e:admin` | The walk in Chromium (`playwright.admin.config.ts`, `apps/admin/e2e/`), against `next start` from the last `build:admin`. About 10 s locally. See "The e2e" below. |
| `pnpm verify:admin` | The three, in that order (CI's `admin` job). |
| `pnpm admin:setup` | Prints a one-time setup token for `/setup` (an hour; a new run replaces it). It needs the admin database owner's URL in `ADMIN_MIGRATE_URL`, else it reads `apps/admin/.env` (the local test server's). For production, load the URL from Omar's secrets file instead ("Omar's setup" step 5). On Omar's PC only. |

## The e2e

`pnpm e2e:admin` runs the built panel the way production runs it, with test stand-ins at its edges:

- **A stand-in Access team** (`apps/admin/e2e/access-stand-in.ts`): an RS256 key pair made at start, its public key at `/cdn-cgi/access/certs` (the panel fetches it, as from Cloudflare), and `/__token`, an application token for the test address. The specs send it in every request's `Cf-Access-Jwt-Assertion` header. `LABLO_ACCESS_TEAM` may be a loopback `http://` origin off Vercel only.
- **The panel** on `127.0.0.1:3201`, opened as `http://localhost:3201`: that is `LABLO_ADMIN_ORIGIN`, the Origin the wrapper compares, and WebAuthn's RP ID `localhost` (never `127.0.0.1`). Its env is `apps/admin/e2e/admin-e2e.ts`'s `panelEnv()`. `ADMIN_MIGRATE_URL` is set to empty there, because `next start` would otherwise load the owner's URL from `apps/admin/.env`, which the panel refuses (503).
- **The database:** the global setup drops, creates and migrates `lablo_admin_e2e` (`LABLO_ADMIN_E2E_DATABASE=lablo_admin_e2e_<x>` for a second run). Since step 94b1 it does the same for `lablo_admin_e2e_main` (the same name and `_main`) with apps/web's migrations, and seeds the desk walk's rows (`apps/admin/e2e/desk-seed.ts`); the panel's `DATABASE_URL` logs in to it as `lablo_admin`, as in production. Then it lets `lablo_admin_app` and `lablo_admin` log in, and takes that back at the end. A role belongs to the whole server, so while a run is on, `pnpm test:admin`'s role checks and `pnpm test:web`'s (`apps/web/test/admin-role.web.test.ts` asserts `lablo_admin` has no login) fail on the same server: run them one after the other. If a run is killed before its teardown, `ALTER ROLE lablo_admin_app NOLOGIN; ALTER ROLE lablo_admin NOLOGIN;` puts them back.
- **The desk walk** (step 94b1): it signs in with the setup's second recovery code, searches an email, a website order's code, a Lablo code and a TV ID, and opens the order, household and TV pages. It fails if a typed query shows up in any request's URL, or the Lablo code in any request at all: the browser sends only the household's id it works out.
- **The desk's writes** (step 94b2): each is a preview, then the write. The button shows what would change, counted; the write takes your reason (kept in the audit, so no email addresses or codes in it) and those counts back, and needs a step-up from the last 5 minutes (the Security page). If the rows changed after the preview, nothing is written: preview again. On a household's page: remove a TV or every TV, refund a licence, reset the removals; on a website order's page: refund its code's licences and close the code. The panel writes the main database as `lablo_admin`, which may change only those columns and tables (apps/web's migration `20261212120000_lablo_admin_desk`). The CLI (`pnpm licence`) runs the same functions. The walk resets a household's removals through the page.
- **The walk** (`walk.spec.ts`):
  1. every page answers 403 without a token, or with a token for another address;
  2. `pnpm admin:setup` itself prints the token, and `/setup` enrols the authenticator app (its code comes from the page's key), a passkey from Chromium's virtual authenticator, and the 10 recovery codes;
  3. sign out, then a passkey login. Home shows who Access let in;
  4. a step-up with a code. With the step-up aged past 5 minutes in the database, "Add the passkey" is refused with "Step up first", and a passkey tap steps up;
  5. a second passkey on a second authenticator, which then logs in;
  6. a recovery code logs in once (9 left), then "Sign out everywhere".
  Any Content-Security-Policy violation or uncaught page error fails it. At the end the spec checks the watcher itself, with a seeded image the policy refuses.
- **Activation codes** (steps 94d2-94d3): the 7th walk signs in with recovery code 6, steps up, makes a batch on `/batches`, shows code #2 and checks the batch's CSV and its Arabic cards. The panel's `ADMIN_SEAL_KEYS` there is the dev key pair (`panelEnv()`), as the site seals with the dev key off Vercel. The CSV is fetched through the page's request context, not a download click: Chromium sends no extra headers on a download, so the stand-in Access header would be missing (Cloudflare's edge adds it to every request, downloads too).
- **A batch's CSV and cards** (`/batch/<id>/csv`, `/batch/<id>/cards`, `?lang=ar` for Arabic): route handlers with the `write` policy, so each needs a step-up from the last 5 minutes and writes `batch.csv` or `batch.cards` to the audit with how many codes it showed (`after.codes`) and how many it couldn't (`after.unreadable`), never a code. The CSV has every code of the batch (`index,code,kind,uses,max_uses,redeem_by,state,unreadable`; `redeem_by` is the day Omar chose); the cards only the codes that still redeem, two to a row on A4 (Ctrl+P). A code made before sealing, or whose key the panel no longer holds, has an empty code and says why. Without `ADMIN_SEAL_KEYS` both answer 409. The batch page links them with plain `<a>` links, so nothing prefetches them; the session cookie is `SameSite=Strict`, so another site's link to them sends no session.
- **Ports:** `LABLO_ADMIN_E2E_PORT` (3201) and `LABLO_ADMIN_E2E_ISSUER_PORT` (3202). The run refuses a port in use. The screenshots of each step are in `artifacts/playwright-admin-results/`.

**CI** (the `admin` job, `.github/workflows/ci.yml`): a Postgres 17 service, then `test:admin`, `build:admin` and `e2e:admin`, one after the other. It runs when `.github/scripts/changes.mjs` says `admin`: `apps/admin`, what it imports from `apps/web` (`admin/`, `src/`, `prisma/`, `package.json`), `packages/protocol` and `crypto`, `config/`, its two configs, and the shared files. `gate` waits for it.

## Omar's setup, in order

Nothing here goes into the chat or the repo: each secret goes straight into Vercel's env, his password manager, or a gitignored `.env` on his PC.

1. **The admin database:** a new Neon project, `lablo-admin`, in Frankfurt (AWS `eu-central-1`, like the site's), Postgres 17. Its database is `neondb`; its owner is `neondb_owner`.
   - Put the owner's **direct** URL (without `-pooler`) into `D:\My Secrets\Lablo\production.env` as one line, `ADMIN_MIGRATE_URL=…`. It stays there: never in Vercel, and **never in `apps/admin/.env`**, which `pnpm test:admin` and `pnpm e2e:admin` read to make and drop their test databases on that server.
   - Tell Claude "admin database ready". Claude then runs the panel's migrations (`pnpm --filter @lablo/admin exec prisma migrate deploy`) and checks the tables and the `lablo_admin_app` role with a query.
   - Give the panel's role its password and login (see "Passwords on Neon" below): in psql, `psql "<the owner's direct URL>"`, run `ALTER ROLE lablo_admin_app WITH PASSWORD 'throwaway-<anything>';`. Then in Neon's Console → Roles → `lablo_admin_app` → Reset password: the Console makes the real one and shows it once. Then in psql, `ALTER ROLE lablo_admin_app LOGIN;`.
   - `ADMIN_DATABASE_URL` = `postgresql://lablo_admin_app:<password>@<endpoint>-pooler.<region>.aws.neon.tech/neondb?sslmode=require`: the pooled address (`-pooler`), as the site uses.
2. **The main database's role:** the same three moves for `lablo_admin` in the site's Neon project, as `neondb_owner` on `neondb` (its direct URL is `DATABASE_URL_DIRECT` in his `production.env`): the throwaway password in psql, Reset password in the Console, then `ALTER ROLE lablo_admin LOGIN;`. The role exists already (migration `20261211130000_lablo_admin_role`, applied 2026-12-12): it reads every table and writes nothing yet. Tell Claude: it checks both roles by query (login on, still no other power or membership).
   - `DATABASE_URL` = `postgresql://lablo_admin:<password>@<the site's endpoint>-pooler.<region>.aws.neon.tech/neondb?sslmode=require`.
3. **The Vercel project:** "Add New → Project" on this repository, **Root Directory `apps/admin`**, framework Next.js, the build and install commands left as they are (pnpm finds the workspace); `apps/admin/vercel.json` lets only `main` deploy (web.md, "Vercel's environment"). Settings → Functions → region Frankfurt (`fra1`). The production env, every one set for **Production** only, so a preview deployment has none and answers 503:

   | Name | Value |
   |---|---|
   | `LABLO_ACCESS_TEAM` | `https://<team>.cloudflareaccess.com` (Zero Trust → Settings → Custom pages shows the team domain) |
   | `LABLO_ACCESS_AUD` | the Access application's "Application Audience (AUD) Tag" (step 4) |
   | `LABLO_ADMIN_EMAIL` | the address Access lets in (his) |
   | `DATABASE_URL` | step 2's |
   | `ADMIN_DATABASE_URL` | step 1's |
   | `LABLO_ADMIN_ORIGIN` | `https://joudy.lablo.net` |
   | `LABLO_ADMIN_TOTP_KEY` | 64 hex characters: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Kept in the password manager too: without it the authenticator app can't be read, and the passkey or a recovery code is the way in. |
   | `LABLO_ALERT_NTFY_URL` | the same `https://ntfy.sh/<topic>` as the site's: setup, new factors, logins, the code lock and a refund at the desk (step 94f6a) alert his phone |
   | `ADMIN_SEAL_KEYS` | optional: the seal key's secret, so the panel can show a code again (see "The seal key" below) |

   Never in this project: `LABLO_LICENCE_KEY`, Paymentwall's keys, the config signing seed, `ADMIN_MIGRATE_URL` (the panel refuses to start with any of them). Then Settings → Domains → add `joudy.lablo.net`.
4. **DNS and Cloudflare Access:**
   - **DNS** (Cloudflare, `lablo.net`): the `CNAME` record Vercel shows for `joudy`, **proxied** (orange cloud): Access works only on proxied records. Vercel would rather have DNS only, but takes a proxy if its certificate checks get through (see "Vercel behind Access" below).
   - **Access:** Zero Trust → Access → Applications → Add an application → Self-hosted. Domain `joudy.lablo.net` (the whole host, no path), session duration 24 hours. One policy: Allow, Include → Emails → his address alone. The login method: the one-time PIN by email, or Google.
   - **The certificate's path:** in the same application, a public path for `joudy.lablo.net/.well-known/acme-challenge/*` (Cloudflare's "public path override", or a second application on that path with a Bypass policy). Without it Vercel's certificate check meets Access's login page and the certificate can't be issued or renewed. The panel itself still answers 403 there to anyone without Access's token.
   - Copy the application's **AUD tag** into Vercel's `LABLO_ACCESS_AUD`, then redeploy the project (Deployments → … → Redeploy) so it reads the env.
5. **The setup token:** on his PC, in a checkout that has `apps/admin` (with `pnpm install` done), with step 1's file loaded: `pnpm exec tsx --env-file="D:\My Secrets\Lablo\production.env" apps/admin/scripts/setup.ts`. It prints a token that works for an hour. (`pnpm admin:setup` alone reads `apps/admin/.env`, the local test server's.)
6. **Enrolling:** open `https://joudy.lablo.net/setup` and pass Access. Paste the token. Scan the QR code with the authenticator app and type its code. "Create the passkey and finish": the browser offers his phone (a QR code to scan with it) or this PC; choose the phone. Then on `/security`: step up, then "Add a passkey" with a spare security key or a second phone, named so he can tell them apart.
7. **The recovery codes:** the setup shows them once. Print them, or write them down, and keep them away from the PC. Each one signs in once.

Then tell Claude "admin set up", and it checks the panel live:
- `https://joudy.lablo.net` without Access: Cloudflare's login page, not the panel;
- the project's own `https://<project>.vercel.app`: 403 (the panel's Access check);
- with Access, in his browser: the login page, then home after a passkey;
- the certificate Vercel issued for `joudy.lablo.net`, and `/.well-known/acme-challenge/x` reaching Vercel without Access's login.

## Passwords on Neon

Read 2026-12-12 in Neon's ["Manage roles"](https://neon.com/docs/manage/roles) ("Manage roles with SQL", "Set a first password on a role created with SQL"):
- "A password must have a minimum entropy of 60 bits", at least 12 characters. The Console's reset makes one that passes.
- psql's `\password` fails: "A SCRAM or MD5 hash, including the one psql's `\password` command computes on your machine, fails with `Neon only supports being given plaintext passwords`."
- A password typed in SQL is kept in `pg_stat_statements` and in the SQL Editor's history. So the one typed is a throwaway, and the Console's reset replaces it.
- "A role created with SQL without a password ... has no password, and the Console, CLI, and API can't reset it": hence the throwaway first. Both roles are made by migrations with no password and no login. (Their comments still say `\password`: they were written before this was read, and a migration file stays as it is once made, since Prisma checks its checksum.)
- Roles created in the Console join `neon_superuser`, which is why the migrations make these two. That a Console reset leaves a SQL role out of it is our reading; Claude's role query after setup checks it.
- The pooled address: PgBouncer "creates a separate pool for each combination of database user and database name", and the pooled string is the direct one "with `-pooler` added to the endpoint ID" ([connection pooling](https://neon.com/docs/connect/connection-pooling)). Nothing there limits roles made with SQL; the live check after setup confirms it. Pooled connections are in transaction mode: no session `SET`, temporary tables or SQL `PREPARE` (the panel uses none).

## The seal key (steps 94d1-94d3)

**What it is.** The site seals each new code (a batch's codes, a website order's code, a reissued one) to the panel's public key, the `production` entry with `current: true` in `config/admin-seal.json`. Only the panel holds the secret half (`ADMIN_SEAL_KEYS`), so only the panel can show a code again; nothing under `apps/web` opens a seal (`admin-seal.web.test.ts` greps for it). The database keeps a code's hash and its seal (`s1.<key id>.…`), never the code. Off Vercel with a local database the site seals with the dev key (its secret half is in the tests only); production never stores a dev seal. A code made while production listed no key, or before 94d, is hash-only: it redeems, and the panel shows "made before sealing".

**Making a key** (on Omar's PC; Claude runs it before 94d's PR, and again for a rotation):
1. `pnpm admin:seal-key --out "D:/My Secrets/Lablo/admin-seal-key-<date>.json"` writes the secret half to that file, never over an existing one, and prints the key's id, its public half and the config entry. The secret is never printed.
2. The printed entry goes into `config/admin-seal.json`'s `production` list with `current: true` (the old current key's `current` becomes `false`, and its entry stays: the panel checks `ADMIN_SEAL_KEYS` against the list). Committed and merged like any change; the merge deploys the site and the panel.
3. **Omar sets `ADMIN_SEAL_KEYS`** on the panel's Vercel project (Production): a JSON list of `{ id, secretKey }`, the file's list (with two keys, both files' entries in one list). It is optional: without it the panel runs, codes are still sealed, and a reveal, the CSV and the cards say the key isn't set. With it, each id must be in the config and each secret must give its listed public key, or every request answers 503. Redeploy the panel after changing it.

**Showing a code** (`/batch/<id>` → a code's "Show", the CSV, the cards): a step-up from the last 5 minutes, then the code's seal is opened with `ADMIN_SEAL_KEYS` and its hash checked against the row. The audit (`voucher.reveal`, `batch.csv`, `batch.cards`) names the batch and the code's number or count, never a code. Why a code can't be shown: "made before sealing", the keys aren't set, its key is gone (not in `ADMIN_SEAL_KEYS`), or the seal doesn't open to this row's code.

**A rotation** (a new key, because the old secret may have leaked or as routine):
1. Make the new key (above, steps 1-2) and merge it. Wait until both the site's and the panel's deployments of that merge are live (Vercel's status on the merge commit).
2. Set `ADMIN_SEAL_KEYS` to **both** keys (the new one and the old one) and redeploy the panel.
3. `/batches` → "Seal key" → "Re-seal the codes on older keys with the current key": the preview counts the codes that still redeem on an older key the panel holds (batch codes with uses left; website orders unpaid, or paid with their code unused, not refunded) and warns of any on a key the panel doesn't hold. "Do it" with a reason re-seals them with the current key (audited as `seal.rotate`, target `seal key <id>`). Used-up, closed and refunded codes keep their old seal: they no longer redeem.
4. Run it again: it should find nothing. A code the old site deployment sealed with the old key between the merge and its replacement moves then too; a re-seal never writes over a newer seal (each row is written only while its seal is still the one it opened), and each row is its own write, so a run cut short keeps what it did.
5. Remove the old key from `ADMIN_SEAL_KEYS` and redeploy the panel. The old codes that no longer redeem can't be shown any more ("its key is gone"); they still count everywhere by their hash. Delete the old secret file once the old key is out of `ADMIN_SEAL_KEYS`.

**A lost secret:** codes sealed with it still redeem (by their hash) but can't be shown again: their reveal says the key is gone, and the rotation's preview counts them as on a key the panel doesn't hold. Make a new key (above) so new codes are sealed with one the panel has; a lost code is replaced by a reissue (an order) or a new batch.

## Prices (steps 94e1-94e4)

**The book.** Every price of every channel lives in the main database's `PriceBook`: the website's (`web`), LG's through Paymentwall (`lg`) and Samsung's (`samsung`), each for `*` (every country without its own) or one country, with its currency, amount, US dollars (typed once, by Omar) and period. The live price of a product, channel and country is the row live now for that country, else the `*` row. A row is never edited: a new price closes the one live at its start, and two rows of one key never overlap (the database's `PriceBook_no_overlap` refuses it). The panel takes and shows every time in Cairo time.

**The website reads it** once it holds any `web` row (live, scheduled or ended): from then `LABLO_WEB_PRICES` is ignored, never merged. While the book has no `web` row the site still reads `LABLO_WEB_PRICES`; that fallback lasts one release (web.md, "The website sale"). The sale is on while a `web` row is live; the first one opens it on lablo.net (`/buy` and the home page's prices), and ending the last one stops it. Pages may show a price up to 60 s old; an order and a TV's QR charge the book's current row.

**The page** (`/prices`, from the home page): per country and product, the Website, LG and Samsung prices side by side with each row's End button, the countries' rules, the Paymentwall floors, and the forms. Each change is a desk write: a preview with its counts and warnings, then "Do it" with a reason, a step-up from the last 5 minutes, and an audit row with before and after.
- **A new price** (`price.change`): from now or a Cairo time, open or until a Cairo time. A price for a period inside a longer one (a price test) closes the longer one at its start and adds its copy from its end, so it returns by itself. Refused: a start that has passed; a scheduled price of the same key inside the period (cancel it first); another product's price in another currency on that channel and country (one currency per country); a website Upgrade with no live One or Home in its country; a website or LG price its floor doesn't fit (below). The preview warns when it is the book's first website price and when it opens the website's sale.
- **End** (`price.end`): a live price ends now, a scheduled one is cancelled (its end becomes its start). It warns when it is the last live website price (the sale stops), and when its store portal task is ticked (the portal still holds it: change it there too). A One or Home can't end while a live website Upgrade would be left alone in its country.
- **A country's rules** (`price.country`): `lock`, the website's codes work only in that country (step 90e); `qrOnly`, only a TV's QR sells there (Egypt, from the migration). They hold with or without the country's own prices.
- **The floors** (`price.floor`): the least a Paymentwall purchase may pay, per product, in US dollars; the pingbacks read it with the book, and while a product has no row its built-in floor holds (One US$3.00, Home US$5.00, Upgrade US$2.00). The rule from both sides: a floor is at least US$0.30 and at most two-thirds of the lowest live or scheduled website or LG `usd` of its product (room for a currency to fall by a third, since `usd` is typed once); and a new website or LG price is refused while its floor is above two-thirds of its `usd` (with the built-in floors a One needs at least US$4.50, a Home US$7.50, an Upgrade US$3.00). Raising a floor needs a live LG price of the product first. Samsung prices have no floor. A pingback under the floor is refused and kept as an `under_floor` payment issue.
- **Copy from `LABLO_WEB_PRICES`** (`price.copy`), offered only while the book has no website price: paste the env's value and a rate per non-USD currency (`SAR=0.2667`, US dollars per unit); its prices go live now, its countries' rules are set, and the book takes over. Then unset `LABLO_WEB_PRICES` in Vercel at leisure.

**The store portals** (`/portal`, from the home page and the prices page; step 94e3): LG's and Samsung's prices are set by hand in Paymentwall's merchant area and Samsung's DPI portal; the panel can't set them. Each LG or Samsung row a new price adds (a price test's return too) makes a task with the steps in words and the portal's link. Set it there, then tick it ("Done", `portal.done`, audited). A task whose price ended or was cancelled before its tick leaves the list. "Ticked lately" lists the last 20, with a Samsung price's next allowed change.
- **Samsung's three months** (the pricing study: Samsung holds a price for three months and buyers must be told): a new Samsung price that starts before three calendar months (in Cairo days) after its country and product's last ticked task shows the first allowed day; a Samsung price for the US says it needs Samsung's OK first. Both only warn: Omar decides.
- The links are the merchant areas' front doors (`WORDS.portal.links` in `apps/admin/src/ui/words.ts`); change them there if a portal moves.

**What was paid** (step 94e4): the order page's facts and every licence table add "Price paid" and "Country". A website order keeps the price its widget signed and the buyer's geo country, and its pingback adds the US dollars; a Paymentwall licence keeps the dollars, the country of its TV's payment start (the phone's for a QR) and the local price only from a QR's signed price or Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` (web.md, "Paymentwall"); a Samsung licence keeps its list's `Price` before promotions in `OrderCurrencyID` and the TV's geo country, no dollars. A code's licence shows none (its order has them); a dash is "not told", never "free". Purchases made before 94e4's deploy have none.

## Daily totals and the daily job's record (step 94f2)

**The totals** (`DailyStat`, written by the site's daily job after its deletions, `apps/web/src/server/daily-stats.ts`): per Cairo day, metric and key, a count and, for money, a sum. Trials (new TVs by platform and country), sales and refunds (by channel, product, country and currency, and in US dollars), and the telemetry of the TVs that send it (installs by version, the setup funnel, play outcomes, stalls, crashes by version and signature, capabilities, guide matches). Snapshots for the run's day: active TVs (a check within 14 days), blocked TVs, frozen households. A key names no TV, install, household, person, code or address, so the totals stay after the reports go (90 days) and after an erase; the privacy text says so ("Daily totals").
- **One count per sale:** a website order at its payment (never again as its code's licences), a Paymentwall or Samsung licence at its creation; batch codes and the fake store never. One refund per sale, on the refund's day: an order's own refund date, else the first desk refund of a licence its code gave. A Paymentwall licence's channel is `web` when its TV's payment start carried the QR's signed price, else `lg` (`Licence.channel`, from 94f2's deploy; one without it counts as `lg`).
- **Which days a run writes:** yesterday and the day before every run, and any day up to 7 back with no `day.done` marker. **An erase inside those two days can lower that day's totals** (a buyer erased within two days of buying); after that a day is final, and nothing rewrites it. A run stops starting days after 50 s (`DAILY_LIMITS.statsMs`); the days it didn't reach are written by the next run.
- **`JobRun('daily')`**: each run marks itself started, then ended with its counts (`ok` true) or its error's kind (`ok` false). One that Vercel stopped at 60 s stays started (`ok` null): the home shows it red (step 94f3). Its `state` is what the job's pushes remember between runs (step 94f6b: hashes of the watch flags it saw, the last digest's week; web.md "The daily job's pushes"); the panel never reads it.
- **Its deletions**, the blob sweeps included (backups, sync and pairings since 94f5), and what each one noted: "The retention proof" below.

## The home (step 94f3)

The home reads the main database as `lablo_admin` (`homeFacts`, `apps/web/admin/home.ts`) and writes nothing there:

- **Health:** "Main database: no answer" when the read fails. The daily job's last run is red when it didn't end well, never ended, or started over 26 hours ago (a missed day). The panel has no limiter or blob store credentials, so the job notes their status at its start, plus the mails Resend counted on its UTC day (Resend's caps reset at 00:00 UTC) and the live config the site served. "Not known" means the job's process sent no mail that day.
- **Countdown:** the live config's expiry from that note (red under 30 days), where it came from (a release or the bundled file), its issue date and its licence token keys. It is as fresh as the last run.
- **Today and yesterday:** live counts on Cairo days, with the daily totals' rules (one count per sale; a voucher's licence is never a sale).
- **The red list:** code mails that failed and are still unsent; second payments of a paid order (`PaymentIssue` kind `paid_twice`, written by the pingback once per payment); Samsung licences refunded on the desk (also cancel them in Samsung's portal); sales Samsung cancelled (kind `samsung_cancelled`, written by the daily job from step 94f6); upgrades with no One left (`upgradesAlone`'s rule over every licence); payments not applied (`blocked`, `under_floor`). Close takes a reason (kept in the audit, `red.close`) and a step-up; a closed item goes into the panel's `WatchClosed` (kind `red-*`, evidence 0) and stays closed. At most 200 of each kind are read.

## Sales and trials (step 94f4)

`/sales` (`salesFacts`, `apps/web/admin/sales.ts`) reads the main database as `lablo_admin` and writes nothing. Pick a period: a Cairo day, a Sunday-to-Saturday week (the default), a month, or from one day to another (at most 366 days; a wrong or reversed one falls back to this week).

- **Where the numbers come from:** a past day marked `day.done` comes from the daily totals. Today, and a day of the last 7 that the job hasn't written yet (yesterday before its morning run), are read live with the job's own SQL (`liveRows` = `writeDay`'s `liveMetricSql`), so a day reads the same before and after the job. An older day with no totals is listed as **missing** (before the totals began, or a run missed it); a future day is never read. A row of a day without the marker is ignored: the job rewrites it.
- **Sales** by channel, product and country (count and US dollars) and each currency's amount, with the refunds on their own days. **The refund rate** is refunds over sales in the period, red above 6%. It counts chargebacks too: no store tells a refund's reason, so they can't be shown apart.
- **Trials** are the TVs first seen. With no rule that locks a TV, every TV is exempt, so a trial here is a new TV. **Trial to purchase:** of the TVs first seen in the period, those holding a paid licence **now** (their own, or their code's): Samsung, Paymentwall, or a code a paid website order made, never refunded, never a batch code. **Orders and gifts:** website orders paid (metric `orders`, key `gift` or `self` from the buyer's mail; an order with no mail is the buyer's own). **TVs per code:** the codes holding a paid licence now, by their TV count. These two are always read live.
- **The `orders` metric** is new in 94f4, in migration `20261215100000_daily_stat`'s CHECK; days before its deploy have none.

## Licences (step 94f4)

`/licences` (`apps/web/admin/licences.ts`) reads as `lablo_admin` and writes nothing.

- **The list**, newest first, 100 a page, filtered by store, kind, platform (of the TV that bought or redeemed it, else the one it covers), country (the sale's) and state: active, ended (a pass at or past its end) or refunded. Each row shows its household's TVs seen in the last 14 days.
- **The totals:** active licences, frozen households, and every TV's state, worked out with the licence check's own function (`licenceStateAt`, `trialStateAt`, `lockFromAt` and `tvRuleOf` in `apps/web/src/server/licence.ts`; the check's `tokenFor` goes through the same ones). Blocked (the TV, or its household frozen) wins over a licence; then a licence; then no locking rule means exempt; else the trial decides. Each TV is judged on its last check (platform, version, country) and its written lock-on date, or the one its next check would write. Without a rule that locks, the page says so and counts no trial or lock.
- **The policy** is the live config's: the newest release that passes, else the bundled file. The panel holds no licence key, so the release check that needs it (check 4) is skipped here. A release the site refuses only for that reason would still be read by the panel.
- **Scale:** the totals read every `Trial`, `Seat` and unrefunded `Licence` on each page view. That's fine at today's scale; with many more TVs it will need paging or a snapshot (94h or later).

## App health (step 94f5)

`/app-health` (`appHealthFacts`, `apps/web/admin/app-health.ts`) reads as `lablo_admin`, totals only.

- **Active TVs now**, every TV whatever its report setting: a licence check in the last 14 days, by platform and version, with each version's share of its platform. It is the daily job's `tvs.active` snapshot SQL (`activeTvsSql`), run at the page's time.
- **The reports**, from the TVs whose owners agreed, over a period picked like the sales page's. Only days marked `day.done` are read, and never today: telemetry isn't read live, so a day appears after the next morning's run. Days without totals are counted. **TV counts** (TVs sending reports, by version; capabilities) are the period's last day with totals, because a sum over days would count a TV once a day. **Events** are summed over the period: the setup funnel (TVs reaching each step), plays by mode and engine with the failed share and why they failed, stalls (recovered or lost), crashes by signature (the 20 most frequent), guide matching by bucket.
- **Pairing outcomes: not recorded.** No report carries them, and a server-side count would include TVs whose owners turned reports off (94f review line 13, which overrides the step's "else a `pair` counter").

## The retention proof (step 94f5)

`/retention` (`retentionFacts`, `apps/web/admin/retention.ts`) reads as `lablo_admin` and writes nothing. Print it to keep it with its date ("As of", UTC).

- **One line per time limit the privacy text promises** (`RETENTION_RULES`, 11): the table and the column that ages a row, how many rows the rule covers now, the oldest one's age, and **Past**: rows older than the limit plus 26 hours (`RETENTION_SLACK_MS`, the same as the home's "missed day"). The daily job deletes what is past each limit, and most routes do too as they go, so a row may outlive its limit until the next run; Past is 0 when all is well, and its line is red otherwise. **A red line means the daily job missed a run or a sweep failed:** check the home's job line and the site's logs (`daily: the <name> sweep failed (<kind>)`).
- **"Last run deleted"** is what the last daily run noted for that rule (`JobRun.counts`); "-" when it noted no number: no run yet, a failed sweep, or a run past its 40 s budget.
- **Sync copies** age by their household's latest push: a household's slots go together, 180 days after it.
- **Kept elsewhere:** the phone's file (the blob store's own 24-hour rule, which the panel can't read; its pairing row is a rule above), "Lost your code?" links (checked when used; a dead link's hash stays until the next link or a reissue, and never works), the remote's sessions (relay memory only), and payment starts (one a household, kept with the licence record and erased with it; Omar's question on sweeping unpaid ones is in his checklist).
- **The daily job's blob sweeps** (since 94f5): besides its own deletions it runs the routes' sweeps that hold blobs (backups, sync, pairings), at most 50 backups and 50 households a run, oldest first, started only within its 40 s budget. A failing blob store ends only that sweep (noted null, its kind logged) and the daily totals still run. A sync sweep deletes its rows before their blobs, so a failing store can leave blobs behind with no rows.

## The VAT export (step 94f5)

`/vat` (`vatFacts`, `apps/web/admin/vat.ts`) reads the daily totals only, as `lablo_admin`: no personal data, and they outlive an erase. Pick a month or the quarter that holds it (Cairo days; the default is the last whole month).

- **Only finished days count** (`day.done`). Today is never read (its totals come with the next morning's run); a past day without totals is listed as missing and left out, and the page says how many days are still to come. Export a period after the morning run of the day after it ends.
- **One line per country, channel, product and currency:** sales and their gross, refunds (on the refund's own day, so a refund of an earlier period's sale lowers this period, and a net can be negative) and what they gave back, the net, and the same in US dollars. Each currency has its own decimals: three for KWD, BHD and OMR (`DailyStat.sum` keeps three since step 94f6), two for the others and for US dollars.
- **The US dollars** are kept by country, channel and product, not by currency. When those three sold in one currency in the period, the dollars go on its line. When they sold in more than one, their lines leave the dollar columns empty and one more line, currency `(all)`, carries only the dollars.
- **The CSV** (`/vat/csv?period=month|quarter&month=YYYY-MM`, columns `period,country,channel,product,currency,sales,gross,refunds,refunded,net,usd_gross,usd_refunded,usd_net`) needs a step-up within 5 minutes and is audited (`vat.csv`, target `vat <period>`, with its line count, the days with totals and the days missing). Which columns the accountant needs is Omar's accountant's call; they are easy to change in `vatCsv` (`apps/admin/src/server/vat-export.ts`).

## The control room's draft (step 94g2)

`/control` shows the live config as the panel reads it (`panelLiveConfig`: the newest release that verifies, else the bundled file) and the draft of the next one, kept in the panel's own `ConfigDraft`. A draft changes nothing until it is signed on Omar's PC and uploaded (step 94g3).

- **One draft at a time.** Start makes it from the live config, without its dates (`draftOf`); Start is refused while one exists. Discard deletes it. The draft says which config it started from (`baseId`: a release id or `bundled`).
- **A form per change:** an announcement or one of the three switches, the forced update, block and unblock hosts, the grace, a lock rule, a website QR rule, a tuning value, an event kind's sampling. An announcement needs English and Arabic; French and Spanish are optional (a TV in a language the message lacks shows the English; apps before 1.1 always do), and its row names the languages it has. A rule's row has Remove. The trial's length is shown, never changed (it is set with the site's licence terms, and a release with another would be skipped). Each save runs the signer's own checks (`applyEdit`, `draftProblems` in `apps/admin/src/server/control-draft.ts`), so a saved draft signs.
- **The first match decides** in the lock and website QR lists: a new rule goes first or last, and a rule after one that matches every TV is refused (it would never apply).
- **Revisions.** Each save names the revision its page showed. A page older than the last save (another tab, another device) is refused as stale: reload it and make the change again.
- **About N TVs** (`activeTvGroups`, `tvsMatching`, `tvsBelow` in `apps/web/admin/control.ts`): the TVs whose licence check came in the last 14 days (the app health's own count), by platform, version and the country of their last check. The lock goes by the country the trial began in, so a lock rule's count is "about". A TV that never sent its version is in no version range and is never asked to update.
- **Audited, after a step-up:** `control.start`, `control.save` (the edit's kind and the new revision; never the hosts a block names, which the config keeps only as salted hashes) and `control.discard`, each refusal with its reason.

## Publishing a config (step 94g3)

The only write in the control room that reaches the TVs is the upload. In order:

1. **Read the diff** under "Sign and upload" (`configDiff` in `apps/admin/src/server/control-diff.ts`): field by field against the live config. A rule list is matched by the rules' names (added, removed, each changed field, and "Order changed" when the rules both keep moved: the first match decides). A list of strings (the blocklist's hashes, the token keys, a rule's countries) shows what was added and removed, counted. Key order is no change.
2. **Download the draft** (`/control/draft?id=…&revision=…`, `lablo-draft-<revision>.json`; a session is enough). The link carries the revision the page showed: if the draft was saved since (another tab or device), it answers 409 and the page must be reloaded, so what is signed is what the diff showed.
3. **Sign it on the PC:** `pnpm sign-config sign --in lablo-draft-<revision>.json --days 365` in the Lablo folder. It writes `lablo-draft-<revision>.signed.json` beside it, with the production key (the dev key is refused).
4. **Upload the signed file** (`uploadRelease`, audited `control.upload`, a step-up). `checkUpload` refuses it, with the reason on the page, when: it isn't a signed file; it is signed with the dev key or no production key; the doc isn't a valid config; it changes the trial's days; it drops one of the bundled file's licence token keys (every TV would lose its licence); it has expired; it isn't newer than the live config and the bundled file; it is signed more than a day ahead of the server's clock. Otherwise the panel inserts the `ConfigRelease` as `lablo_admin` (the GRANT of migration `20261217100000_config_release_upload`), Omar's phone gets a push, and the site serves it within a minute (`LIVE_CONFIG_TTL_MS`). The audit keeps the release's times and key, never its text. A draft that says what the release says is deleted (done); any other draft stays.

- **Rollback.** A TV refuses a config older than the one it holds, so a rollback is a new draft with an older config's content: "Earlier configs" lists the newest 20 releases that pass the live config's checks (and how many don't), plus the bundled file while a release is live, each with its number of changes from the live config. "Draft from this" (audited `control.rollback`, refused while a draft exists) makes the draft; sign and upload it as above.
- **Expiry.** Under 30 days before the live config expires (the home's red countdown, `CONFIG_RED_DAYS`), `/control` says so in red. An expired config stays in force on the TVs, but sign and upload a new one.
- **The upload's size:** `serverActions.bodySizeLimit` is 5 MB (`apps/admin/next.config.ts`), enough for any file `checkUpload` could take (a doc of at most 1 MiB of characters).

## The takedown register (step 94g4)

`/takedowns` (linked from `/control`) records each takedown notice in the main database's `Takedown` (migration `20261219100000_takedown`; `apps/admin/src/server/takedowns.ts`). It is an operator record: the host the notice names, who sent it, their reference, the day it is dated, what was done (`blocklist`, `kill` or `none`) and, for a kill rule, its id.

1. **Act first.** Block the host, or add a kill rule, in the control room's draft (then sign and upload it as above, now or later).
2. **Record the notice.** A `blocklist` entry is refused (`not-linked`) unless the host, or a parent of it, is blocked in the draft or the live config; a `kill` entry unless the draft or the live config holds that rule. `none` records a notice that needed nothing. The host is stored as the blocklist reads it (lower case, no trailing dot): the name or address only, never a URL. The day may be at most one day after the server's (a notice's time zone may be ahead). A record needs a step-up and is audited `takedown.add` with its id, action, rule id and day, never its host or its sender.
3. **The page's "Now" column** says where each entry's rule is today: live, in the draft only (not signed yet), or not in the config any more (removed later, or the draft was discarded).

Entries can't be changed or deleted (`lablo_admin` holds INSERT only); a later action on the same host is a new entry. `Takedown.host` is the one column in the main database that names a host: `database.web.test.ts`'s column-name scan allows it by name, with the reason (only the panel reads it; the config keeps salted hashes only). Dropping the table (`reverse.sql`) is a destructive DB action (Omar's word).

## The release tracker (step 94h2)

`/releases` (linked from the home) lists each platform's app versions, newest first: every version an active TV runs now (a licence check in the last 14 days, app health's own SQL) or a store submission names. Each row has its active TVs and their share of the platform, its crash rate and its store status, beside the live config's minimum version (older versions are marked "below the minimum").

- **Crash rate:** over the 7 Cairo days before today that have totals (`releaseFacts`, `apps/web/admin/releases.ts`): a version's crashes per 100 TV-days that sent reports (`telemetry.tvs` summed over the days). A crash report has no platform, so the rate counts both platforms together; only TVs whose owners agreed to send reports are in it.
- **Store status:** set by hand with the page's form as LG's or Samsung's portal moves a submission on (`submitted`, `review`, `rejected`, `approved`, `live`, `withdrawn`), with an optional note of at most 500 characters. Stored in the admin database's `StoreSubmission` (migration `20261220100000_store_submission`; one row per platform and version, moved on by each change; the runtime role holds SELECT, INSERT and UPDATE, never DELETE). A change needs a step-up and is audited `release.status` with the platform and version as the target and the statuses before and after, never the note.
- **Set as minimum:** opens `/control?minPlatform=…&minVersion=…` with the forced-update form filled in; saving it there puts it into the draft (start one first), then sign and upload as usual.

## The website notice (step 94h3)

`/notice` (linked from the home) sets the line shown at the top of the website's home, buy, legal, lost-code, reminder and email-update pages (not `/p`, `/r`, `/h`). It lives in the main database's `SiteNotice` (migration `20261221100000_site_notice`; `apps/admin/src/server/site-notice.ts`, the site's reader `apps/web/src/server/site-notice.ts`).

- **Texts:** English required, Arabic, French and Spanish optional, each 1 to 300 characters on one line. A page shows its own language's text, else the English (with the English's `lang` and `dir`).
- **Window:** from (blank or past: now) until (blank: until ended), Cairo times. Windows never overlap (EXCLUDE `SiteNotice_no_overlap`): a new notice ends the one showing at its start, and is refused (`overlap`) over a notice scheduled inside its window. **End** sets the end to now, or cancels a scheduled one (end = start). Rows are never deleted (`lablo_admin` holds INSERT and UPDATE of `endsAt` only).
- **The site** reads the live notice once a minute per process (keeps the last good read when the database fails, else shows none), so a change shows within a minute; an end passes on time.
- Each set or end needs a step-up and is audited `notice.set` / `notice.end` with the id, the window and the languages, never the text.

## Sessions, sign-in history and links (step 94h4)

- **`/security`** also lists the newest 50 sessions (how each signed in, when, its last request and step-up, and whether it is open, idle 30 minutes, over 8 hours or signed out; yours says "This session") and the newest 50 rows of the sign-in history: sign-ins, step-ups, setups, sign-outs and passkeys added, the refused ones too, with the reason (`apps/admin/src/server/security-log.ts`). A session is named by a 6-character tag, the start of its token's hash, on both lists, so a sign-in you don't recognise points at its session; then "Sign out everywhere". The page never shows the whole hash, and the cookie's token is never stored.
- **`/links`** (linked from the home): each service's console at its sign-in page (`apps/admin/src/ui/links.ts`). No address carries a key, a token, a query or the alerts' ntfy topic (`security-links.test.ts`); a link opens in a new tab, and the panel's `Referrer-Policy: no-referrer` keeps its address from the service.

## Settings (steps 94h5a, 94h5b)

`/settings` (linked from the home) shows names, never a value or any part of one, and changes only the reports' time zone and week start (`apps/admin/src/server/settings.ts`):
- **This panel's env:** each name the panel reads (the sign-in's, the alert topic, `ADMIN_SEAL_KEYS`, the desk's mail names and the R2 names), set or not; and the names it never holds (`FORBIDDEN_ENV`, or a config signing seed: it refuses to start with any of them).
- **The website's env:** the site is another Vercel project, so the panel can't read its env. Its daily job notes which of the names in web.md's "Vercel's environment" table are set (`apps/web/src/server/site-env.ts`, `JobRun('daily').counts.env`), and the page shows them as of the last good run; until one has run with this release, or after a failed run, it says "Not noted yet". A name added to that table goes into `SITE_ENV` too (`apps/web/test/site-env.test.ts` holds the two together).
- **Switches:** the website's sale (the price book decides once it has a website price; before that, whether `LABLO_WEB_PRICES` is set) and the store links (`LABLO_STORE_TIZEN`, `LABLO_STORE_WEBOS`). To change one, change the site's env in Vercel (a new deploy reads it), or the book on `/prices`.
- **Time zone and week (step 94h5b):** Cairo and Sunday until changed. The form takes a zone as Intl names it (`Asia/Dubai`, `Europe/London`, `UTC`; any case, stored as Intl's own name, which may be an older one such as `America/Buenos_Aires`) and the weekday a week starts on. It is one row in the panel's own database (`AdminSetting`, id `reports`; migration `20261222100000_admin_setting`), needs a step-up, and is audited `settings.reports` with both values before and after. What follows it: the home's "Today and yesterday" (read live, so any zone works) and where the sales and app health pages' weeks start. What doesn't: the daily totals (`DailyStat`) are written by the website's daily job by Cairo day, so the sales, app health, release and VAT reports count Cairo days whatever the zone; prices' and notices' times are typed in Cairo time; the site's weekly digest runs Sunday to Saturday. A stored zone that Intl no longer knows reads as Cairo and Sunday. To go back, set `Africa/Cairo` and Sunday (the panel never deletes the row; `reverse.sql` drops the table).

## Vercel behind Access

Read 2026-12-12: Vercel's ["Using Cloudflare with Vercel"](https://vercel.com/guides/using-cloudflare-with-vercel): "We recommend connecting directly where possible, but you can place a proxy in front of Vercel", and "Allow HTTP-01 validation on port 80. Exclude these requests from proxy-enforced HTTP-to-HTTPS redirects and WAF or bot challenges that would block validation." It also says "Direct deployment URLs remain accessible": the `*.vercel.app` addresses skip Cloudflare, which is why the panel checks Access's token itself (Cloudflare: "To secure your origin, you must validate the application token issued by Cloudflare Access"). Cloudflare's [public path override](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) opens one path of an Access application. Neither vendor names Access and the certificate check together: that Access's login would block the check is our reading, so the live check after setup looks at the certificate too.

## When something is wrong

- **Every page answers 503:** the env is incomplete or holds something it must not. The server log (Vercel → Logs) names the problem, never a value: `admin env: … is missing` and the like.
- **Every page answers 403 behind Access:** the token's AUD, team or address doesn't match the env (log: `admin gate 403 aud`, `iss` or `email`). After Access rotates its keys (every 6 weeks), the panel fetches them again by itself.
- **A lost phone:** sign in with the spare key or a recovery code, then "Sign out everywhere" on `/security`. Removing a factor comes in a later step; until then a new setup token adds factors and removes none.
- **Every factor lost:** run `pnpm admin:setup` again on his PC; the token enrols new ones.
