# ADR-019: A buyer's optional email: one table apart from the licence, mails about a purchase only, and a stop link that deletes it

- **Status:** Accepted (RELAY step 87h, leg 418). Omar's decision 16 (2026-12-08). Calls the relay made are reversible until step 34; what counsel must see is in Lablo-docs/omar-checklist.md §3 ("A buyer's optional email").
- **Date:** 2026-12-09
- **Amended 2026-12-11** (Omar's decision 20, Q6; RELAY step 90b4b): the pass reminders go, with everything that served only them: `reminders.ts`, the household's address from the TV (`household-mail.ts`, `/remind`, `/remind/confirm`, `POST /v1/licence/mail-link`, the TV's "Get reminders by email", the buy QR's `&m=`) and the buy page's reminders box. The code mail, "Lost your code?", the stop link and `forget-email` stay. `BuyerReminder` and `BuyerMail`'s household columns stay, swept empty daily, until 90e's migration drops them. The sections below describe step 87 as built.
- **Source:** RELAY step 87 ("A buyer's email, optional (decision 16)") and its "Design"; docs/PLAN-2.md §2 decision 7, as amended.
- **Amends:** [ADR-016](ADR-016-licence-trial-token-household.md):
  - its Context's decision 7 ("a Lablo code, with no email");
  - step 78w2's "No `email`, and nothing else about the buyer" (the widget URL);
  - step 78w3c's "stores no address: decision 7 (no email) stands";
  - "What crosses the server": "Never … an email";
  - "Options not taken": "Accounts with an email".
  
  The Lablo code is still the household's only identity, and there is still no account: an email is a way to reach a buyer, never a way to sign in.
- **Implemented in:**
  - `apps/web/prisma/schema.prisma` and the migration `20261208120000_buyer_mail` (step 87a1): `BuyerMail` and `BuyerReminder`; `apps/web/src/server/seal.ts` (the sealed code) and `mail-token.ts` (signed ids by purpose); `ownerLicence` in `licence.ts`.
  - `apps/web/src/server/buyer-mail.ts` (steps 87a2 and 87b1): the stop (`POST /v1/buyer/stop`, the page `/remind/stop`), the order's email and the code mail (`deliverCodeMail`), the sweep (`sweepBuyerMails`).
  - `apps/web/src/buy/` (step 87b2): the buy page's optional box and its gift tick.
  - `apps/web/src/server/daily.ts` and `apps/web/vercel.json` (step 87c): `GET /v1/cron/daily`.
  - `apps/web/src/server/reminders.ts` (step 87d): the reminders.
  - `apps/web/src/server/lost-code.ts` and `reissue.ts` (step 87e1), `apps/web/src/lost/` and `/buy/lost` (step 87e2): "Lost your code?"; `pnpm licence forget-email`.
  - `apps/web/src/server/household-mail.ts` (step 87f1), `/remind` and `/remind/confirm` (step 87f2): a household's address, from the TV.
  - `packages/data/src/licence-service.ts`'s `mailLink` (step 87g1), `apps/tv/src/licence/screens/mail.ts` (step 87g2): the TV's "Get reminders by email" and the buy QR's `&m=`.
  - `packages/protocol/src/legal-*.ts` (step 87h): the privacy text's two sections and `LEGAL_FACTS.buyerMail`.

## Context
- **Decision 7 (2026-11-28):** "These TVs are mine" is a Lablo code, with no email; we hold nothing that identifies the user.
- **What it cost:**
  - A website buyer whose browser lost the code had only support, with Paymentwall's reference (step 78w3b's reissue). Step 78w3c kept the code in `localStorage` for 30 days and added "Email this code to myself", a `mailto:` link that sends nothing to us.
  - Nothing renews by itself (decision 2), so a pass ended with no warning but the TV's countdown.
  - A TV-store buyer had no way to be told either.
- **Decision 16 (2026-12-08):** a buyer may give an optional email, used for the code after paying, reminders before a pass ends and a "Lost your code?" page; TV-store buyers can add one from the TV. The plan was made by a design agent and checked by the plan-reviewer agent (RELAY step 87).

## Decision

### A. One table, apart from the licence's
- **`BuyerMail`:** `id` (`b` + 32 hex), `email` (a CHECK keeps it lower-case), `lang`, exactly one owner (`orderId`, cascading with its `WebOrder`, or `householdId`, which refuses a delete), `gift`, `sealedCode`, `confirmTokenHash`, `confirmedAt`, `createdAt`, `mailedAt`, `mailTries`, `lostTokenHash`, `lostLinkAt`; six CHECKs (one owner, a lower-case address, the four languages, tries, and each owner's own fields).
- **`BuyerReminder`:** a reminder is claimed there before it is sent, keyed on (owner, the address's keyed hash, end, stage), with a CHECK on the stage (30 or 7), so two rows about one owner send one mail.
- **`WebOrder` keeps its seven columns** and no buyer field. The guard test allows exactly `Subscriber.email` and `BuyerMail.email`, and names `BuyerMail.sealedCode` beside `DiagReport.code` as the decryptable codes.
- **No index on `Licence.until`:** stacked passes end later than their own `until`, so the reminders follow `ownerLicence`'s stacked end.

### B. Mails about a purchase, and nothing else
- **The code mail** after the paid pingback.
- **The reminders** 30 and 7 days before a 1-year pass ends (`REMINDER_STAGES`), for a pass bought for oneself or a household's confirmed address. Never for a gift, a lifetime licence, a refunded licence or an unused code. A renewal moves the end and re-arms both; a missed day catches up.
- **"Lost your code?"** (below), and **the confirm mail** of a household's address.
- Each is plain text in en, ar, fr or es, says "not yours? delete it", and carries the stop link with RFC 8058's one-click `List-Unsubscribe-Post`. None carries marketing: whether that makes them transactional without a consent box is counsel's question (checklist §3).

### C. The code mail
- **The code is sealed at the order** (`sealedCode`: AES-256-GCM, its key by HKDF-SHA256 over `LABLO_MAIL_SECRET` with its own label, the row id as AAD).
- **After the paid pingback**, `deps.later` (`after()` in production) runs `deliverCodeMail`: it claims the row (`mailedAt`, a conditional UPDATE, so a resent pingback mails once), sends, then erases the sealed code. A refused send releases the claim with `mailTries + 1`. The pingback always answers `OK` and never waits on mail.
- **The daily job retries for 7 days** (`CODE_MAIL_RETRY_MS`), then erases the code unsent. A refund and a reissue (the CLI's or a lost code's, inside its transaction) erase it too, so a replaced code is never mailed.
- "Email this code to myself" stays for buyers who gave no address.

### D. The daily job
`apps/web/vercel.json` runs `GET /v1/cron/daily` at 06:00 UTC with `Authorization: Bearer <CRON_SECRET>` (503 unset, 401 wrong, compared in constant time). `dailyJob` sends due code mails and reminders, and sweeps `BuyerMail` beside the existing database-only sweeps, each capped.

### E. "Lost your code?"
- `POST /v1/licence/lost {email, lang}` answers 202 before it looks anything up, so neither the answer nor its time tells who bought. One mail then tells about each of the newest paid, unrefunded orders with that address (at most 5):
  - an unused code gets a one-time link `/buy/lost/new?t=` (32 random bytes, kept as their SHA-256, 24 hours: as long as the window the 3 mails a day are counted in, so while an ask mails nothing more the newest link still works, step 98c1);
  - a used one gets the day a TV used it and where that TV shows the licence;
  - a closed one says it was replaced or refunded.
- The page's button (`POST /v1/licence/lost/new?t=`, never on load: mail scanners open links) spends the link inside the reissue's transaction, so a double press makes one code. The old code is closed; the new one is shown once and mailed.
- Limits: 10 asks an hour per caller address, 3 mails a day per email address, 30 presses an hour.

### F. TV-store buyers: a household's address
- A TV with the Lablo code asks `POST /v1/licence/mail-link` (the household's `auth` checked as the seat list does) for a signed 2-hour link. "Get reminders by email" (Settings › Licence, on a TV with a pass on a code) shows it as a QR to `/remind`; the TV's buy QR adds it as `&m=`, and `/buy?h=` shows the email box only with it.
- The phone page posts `{email, lang, t}`: an unconfirmed household row and a confirm mail (double opt-in, a button on `/remind/confirm`). Unconfirmed, the row goes after 48 hours (`EMAIL_CONFIRM_HOURS`, the email updates' own). The TV never sees the address.

### G. Paymentwall
An order's address goes into the signed widget URL (`email`; Paymentwall's docs mark it required), so Paymentwall sends its own receipt there too. An order with no address sends none.

### H. How long an address is kept, and how it goes
- **Unpaid order:** with the order (the 30-day unpaid sweep).
- **Unused code:** at most 365 days after payment (`BUYER_UNUSED_KEPT_MS`); then "Lost your code?" ends for it, and support's reissue still works.
- ~~**A used pass bought for oneself, and a confirmed household address:** until 30 days after the owner's stacked end (`BUYER_ENDED_KEPT_MS`); at once when the owner has a lifetime licence or none left. Never while its code mail is still due.~~ Gone with the passes (the amendment of 2026-12-11 above).
- **A used code or a gift:** once the code is used and its mail went (or its 7 days ended).
- **A refund:** deleted in the refund's transaction (the pingback's type 2 and the CLI's).
- **The stop link:** every purchase row with that address, at once. The email updates are a list of their own (`Subscriber`), with their own stop link.
- **Support:** `pnpm licence forget-email` deletes an address's purchase rows (a data-deletion request); the address is typed at a prompt and never printed. The panel's "Forget this address" also deletes its email-updates row.
- The privacy text quotes these numbers from `LEGAL_FACTS.buyerMail`, pinned to the constants above (apps/web/test/legal-page.test.ts).

### I. No mail provider until step 34
On Vercel `mailSetup()` throws until step 34 sets the provider, `LABLO_MAIL_SECRET` and `LABLO_SITE_ORIGIN`. Every buyer-mail route and `mail-link` answers 503, the buy page hides the box, and the TV's row says the reminders aren't available.

## Options not taken
- **An account with an email or a sign-in.** The code is all the identity a licence needs; an address only reaches a buyer.
- **The address on `WebOrder` or `Household`.** A separate table keeps the licence's tables free of personal data, lets a stop or a deletion take every row of one address, and lets the guard test name the only two email columns.
- **The code kept in plain text until mailed.** It is sealed, and erased as soon as it is mailed, refunded or replaced.
- **A confirm or lost-code link that acts when opened.** Mail scanners open links, so a page button does it.
- **Reminders for a gift.** The buyer isn't the one watching; the gift's code mail says to pass the code on.
- **A consent box at the order.** The mails are about the purchase only. Counsel decides (checklist §3).

## Consequences
- The server now holds an email for buyers who give one: the privacy text says what, why, for how long, and how it goes (two sections since step 87h). Counsel reviews it with the rest.
- **`LABLO_MAIL_SECRET` must never be rotated:** it signs every stop link and confirm link already mailed, and seals the codes waiting for their mail. A new secret breaks those links and makes those codes unreadable (docs/runbooks/web.md).
- Step 34 gains: a mail provider, `LABLO_MAIL_SECRET`, `LABLO_SITE_ORIGIN`, `CRON_SECRET`, a Vercel plan that runs the cron, an API base of 51 characters or fewer (the buy QR's `&m=` must fit), and the `buyer_mail` migration with its CHECKs (checklist §6).
- Support needs fewer reissues ("Lost your code?" does it for buyers with an address) and gains `forget-email` (docs/runbooks/licence.md).
