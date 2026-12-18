# Runbook: the licence's admin CLI (`pnpm licence`)

The support path of [ADR-016](../adr/ADR-016-licence-trial-token-household.md): vouchers, refunds,
a website buyer's lost code, seat resets and lookups, run by hand against the licence tables (RELAY
steps 71d and 78w3b). The code is in
`apps/web/admin/` (`licence.ts` the entry, `licence-cli.ts` the commands, `licence-admin.ts` the
database work); the routes the TVs call are in [web.md](web.md) "The licence routes".

## Before you run it
- **The database** is `DATABASE_URL` from the environment, or else `apps/web/.env`'s (as for the
  Prisma CLI and `pnpm test:web`). Locally: `pnpm web:db`, then the `.env` from `.env.example`.
- **Every run's first line names it:** `database: <host>:<port>/<name>`, never the user or the
  password, with `(not local)` for any host but `localhost`, `127.0.0.1` or `[::1]`. Read it
  before anything else.
- **Writes are dry runs until `--yes`.** `voucher`, `refund`, `reissue`, `seat-remove`, `removals-reset` and `forget-email` print what they
  would change, with counts, and write nothing. `lookup` only reads.
- **A production write is Omar's word, each time** (global CLAUDE.md). Run the dry run, show him
  its output, and rerun with `--yes` only after his yes. Nothing is in production before step 34.
- **Against production** (after step 34): put the production `DATABASE_URL` in the shell for one
  command and take it out after, never in a file in the repo. In PowerShell:
  `$env:DATABASE_URL = '<from Vercel>'; pnpm licence lookup --voucher <code>; Remove-Item Env:DATABASE_URL`.
- **Exit codes:** 0 done (a dry run too); 1 nothing found, a refusal or an error (the message
  says which); 2 bad arguments (the usage follows, and nothing was opened).
- **No log file:** the output goes to the terminal only. A voucher's code is printed once, when
  it is made. The Lablo code is never printed.

## The commands
| Command | Does | Writes |
|---|---|---|
| `pnpm licence voucher --kind one\|home\|pass\|lock [--uses N] [--count M] [--yes]` | makes M codes (1–500, default 1) of N uses each (1–1000, default 1) | with `--yes` |
| `pnpm licence refund --store samsung\|paymentwall\|fake --ref <ref> [--yes]` | refunds the licence of that purchase | with `--yes` |
| `pnpm licence refund --licence <number> [--yes]` | refunds that licence | with `--yes` |
| `pnpm licence refund --voucher <code> [--yes]` | refunds every licence the voucher gave and closes it | with `--yes` |
| `pnpm licence reissue --order <id> [--yes]` | replaces a website buyer's lost code (a paid order's, no TV used it): the old code closes, the new one is printed once | with `--yes` |
| `pnpm licence seat-remove (--code \| --household <id>) (--seat <id> \| --all) [--yes]` | frees a seat of the household, or all of them (support's removals don't count against the TVs') | with `--yes` |
| `pnpm licence removals-reset (--code \| --household <id>) [--yes]` | forgets the household's removals: its TVs may remove 5 TVs again in the next 30 days (step 78x4) | with `--yes` |
| `pnpm licence lookup --voucher <code>` | the voucher: kind, uses, made, its licences | no |
| `pnpm licence lookup --store … --ref …` or `--licence <number>` | the licence, and its household's seat count | no |
| `pnpm licence lookup --code` or `--household <id>` | the household: its seats, its licences, and what counts now | no |
| `pnpm licence forget-email [--yes]` | deletes every buyer row with an email address (asked for at a prompt, never printed) and the reminders claimed for it (step 87e1) | with `--yes` |

`pnpm licence` alone (or `--help`) prints the usage.

### Vouchers
- **The kinds:**

  | Kind | A redeem gives | For |
  |---|---|---|
  | `home` | a Home licence, for up to 5 TVs (to the TV's household if it has a seat, else to the TV; it follows the TV into a household later) | beta testers, a reviewer's full app, support's replacement, a website order's code |
  | `one` | a One licence, for 1 TV: the TV that types it (on a Lablo code, `codeCover` decides which TV it covers) | a website order's code, support's replacement for a One |
  | `pass` | a pass of a year from the redeem (passes stack) | support's replacement for a pass |
  | `lock` | no licence: the TV's trial ends at once (its lock-on date moves 365 days back) | a reviewer, or a beta tester, who must see the lock |

- **A code** is 12 characters of Crockford's alphabet (0–9 and A–Z without I, L, O and U), about
  60 random bits. The CLI prints each once. The server keeps its SHA-256, which is all a redeem
  reads, and (since step 94d) the code sealed to the admin panel's key: only the panel can show it
  again, with a step-up ([admin.md](admin.md) "The seal key"). A code made before 94d, or while
  production listed no seal key, is kept by its hash only, so if lost it is gone: make another
  and close the old one (`refund --voucher`). A website order's lost code has its own command,
  `reissue` (below). The CLI reads a typed code as the TV does: spaces and dashes dropped, lower
  case as upper, I and L as 1, O as 0.
- **Batches** (step 94d): every code is made in a batch, a row with its kind, count, uses, name
  and an optional redeem-by day. The CLI's `voucher` makes one named "Made with the CLI"; the
  panel's `/batches` makes named ones, prints their cards, gives their CSV, and closes a batch or
  one code. A website order's code has no batch. **Redeem-by:** a batch's codes redeem until the
  end of that day anywhere on earth (UTC−12); after it a TV gets `expired` (410), except a TV
  that redeemed a `home`, `one` or `pass` code already, which gets its licence again (`given`).
- **Uses:** one TV uses a `home`, `one` or `pass` code once (the same TV again gets its token and
  uses nothing more). A `lock` code uses a use at every redeem, the same TV's too, because it
  writes no licence to find again.
- **A `lock` code shows the lock only where the config locks:** the TV's licence rule still
  decides. Where the signed config keeps the lock off for that store and country, the TV stays
  `exempt`; a licence still wins (`licensed`). A TV whose trial a `lock` code ended stays past its
  trial: if the lock comes on there later, it is locked at once. Redeem it before a full-app code.
- **Beta testers:** one `home` code each, one use (step 90's Q3): `pnpm licence voucher --kind home --count 20 --yes`.
  The licence goes to the tester's household, so their other TVs share it.
- **Store reviewers** (the tickets promise "a voucher code that unlocks the full app, and another
  that shows the locked state"): for each submission, a `lock` code and a `home` code, a few
  uses each (`--uses 5`). The form's "Voucher Code" field says which is which, and that the lock
  code goes first. If a code leaks, take it back with `refund --voucher`. In the admin panel
  (step 94d3), `/batches` › "Store reviewer kit" makes each as its own batch (one code, 5 uses),
  shown once; reveal it again later on the batch's page, and close the batch when the review is over.
- **Where a TV takes a code** (step 74a3): Settings › Licence › "Buy a licence" › "I have a
  voucher", or the lock card's Buy › "I have a voucher". On a TV with no store yet (Tizen and
  webOS until steps 76a and 75a) the Buy screen says so and still takes codes. A `home`, `one` or
  `pass` code thanks ("Thank you. Your licence is on."). A `lock` code doesn't (step 74b): the page
  says Lablo is locked, Settings stays open, and Back out of Settings shows the lock card, where
  the reviewer then types the `home` code. The redeem route by hand still works ([web.md](web.md)
  "The licence routes").

### Refunds
- **What a refund does:** the licence's `refundedAt` is set to now, and it no longer counts. Each
  TV in the household reads `locked` (or `trial` or `exempt`, by its rule) at its next check, every
  12 hours; a TV that stays offline keeps a licence at most 60 days after its last check, or the config's
  `graceDays` plus 7 when that is longer. Past that it locks only while it has no internet: one that
  reaches the internet and not our server keeps it.
  A licence refunded already keeps its first date.
- **Samsung:** refunds come through a Samsung ticket (no API, no notice). For a sale of the last 120
  days the daily job finds it and ends the licence by itself (step 98c3; web.md, "Samsung's
  cancellations"). By hand only for an older one, or to end it the same day: take the `InvoiceID`
  from the ticket, then `pnpm licence refund --store samsung --ref <InvoiceID>`.
- **Paymentwall:** refunds, chargebacks and fraud arrive as type 2 pingbacks and need nothing by
  hand. By hand only for a test pingback's licence, or a refund whose pingback never came:
  `pnpm licence refund --store paymentwall --ref <ref>`.
- **A voucher's licences:** `--licence <number>` for one TV's (`lookup --voucher` lists them), or
  `--voucher <code>` for all of them, which also closes the voucher (`uses` set to `maxUses`): no
  TV can redeem it after. A refunded TV can't redeem the same voucher again.
- **An upgrade left alone (decision 20):** an upgrade counts only beside a One of the same owner
  (the household, or a TV's own). When a refund takes the owner's last One, the dry run and the
  refund add one line per upgrade it leaves: `licence <n>: upgrade (<store>) would be left` (`is
  left` after `--yes`) `with no One, so it counts for nothing: pnpm licence refund --licence <n>`.
  The TVs are right either way (the code reads as if the upgrade weren't there); refund the
  upgrade too when the buyer paid for it. A Paymentwall pingback that refunds a One names no upgrade:
  `lookup --household <id>` shows what is left.
- **A website buyer's address (decision 16, step 87b1):** a refund of a website order's code (its
  type 2 pingback, `--voucher`, or `--licence` for a licence that code gave) also deletes the
  address the buyer gave with the order, and any code still waiting for its mail, in the same
  transaction.

### Reissues (a website buyer's lost code, step 78w3b)
- **Who it's for:** a buyer on the website (`/buy`) who paid but no longer has the code (another
  browser or device, storage cleared, 30 days past, "I've saved it" tapped), and no TV has used
  it. The server keeps the code's hash, and the code sealed to the panel's key (`sealedCode`, since
  step 94d): only the panel can show it again; the website and this CLI can't, so they replace it.
- **A buyer who gave an email does it alone** (decision 16, steps 87e1 and 87e2): the code mail
  holds the code, and "Lost your code?" (`/buy/lost`, linked from the buy page) mails a one-time
  link, good for 24 hours, whose page button makes the same reissue (below) and shows and mails
  the new code. It works for 365 days after the payment, while the address is kept
  ([ADR-019](../adr/ADR-019-buyer-email.md) §E and §H). Support's reissue is for the rest: no
  address, the address deleted, or past those days.
- **Find the order:** the buyer writes with the reference on Paymentwall's receipt (`ref`), or the
  order id in the page's address (`/buy?order=o…`). `pnpm licence lookup --store paymentwall --ref
  <ref>` prints `website order <id>: …`.
- **`pnpm licence reissue --order <id>`** prints the order (as `lookup` does), then a dry run.
  With `--yes`, one transaction:
  1. locks the order's row and checks again that it is paid and not refunded;
  2. closes its code's voucher (`uses` set to `maxUses`), only while no TV has used it;
  3. writes a new code's voucher of the order's kind (`one` or `home`; an older order's `pass`), one use;
  4. points the order at the new code;
  5. erases the old code if it was still waiting for its code mail (step 87b1), so the replaced code
     is never mailed.

  The new code is printed once (`The new code, shown this once:`). Send it to the buyer; it
  redeems on a TV like any voucher. Lablo doesn't mail it.
- **Refused (exit 1, nothing written), with why:**
  - `No such order.`: the id is wrong (an unpaid order is swept after 30 days, too).
  - `no payment for this order has reached Lablo`: unpaid. Check Paymentwall's dashboard: a late
    or lost pingback is resent from there.
  - `the order was refunded, so its code stays closed`: refunded or charged back.
  - `its code was used`: a TV redeemed it, so it isn't lost. The licence above is that TV's, with
    its household if it has one (`lookup --household <id>`). The buyer's other TVs join that
    household with its Lablo code. A code support closed by hand (`refund --voucher`) is refused
    the same way.
- **Races:** a redeem of the old code that is committing first wins (the reissue then refuses);
  a refund's pingback that arrives during a reissue waits for it, then closes the new code.
- **After a reissue:**
  - the old code answers "used up" on every TV;
  - a later refund or chargeback closes the new code and refunds what it gave;
  - `lookup` shows `its code’s voucher: …, reissued <date>`.
  A second loss is reissued the same way: only the newest code works.

### A buyer's email (decision 16, step 87e1)
- **What the server keeps:** an address a buyer typed on the buy page (with its order), or one a
  household confirmed from its TV's QR before the pass reminders were dropped (step 87g2's "Get
  reminders by email"; no TV offers it now), in `BuyerMail`, apart from the licence's tables. How long: [ADR-019](../adr/ADR-019-buyer-email.md)
  §H (the privacy policy quotes the same numbers).
- **Every mail about a purchase carries a stop link** that deletes its address from every purchase
  at once. Email updates are a list of their own, with their own stop link; the panel's "Forget
  this address" clears both. Point a buyer there first.
- **`pnpm licence forget-email`** is for a deletion request that comes to support:
  1. It asks `Email address: ` (never on the command line, so the shell's history doesn't keep
     it) and prints how many buyer rows have it, never the address. `No buyer rows with this
     address.` (exit 1): nothing to delete; a typo, or the address already went.
  2. The dry run says what `--yes` would delete. With `--yes`, one transaction deletes those rows
     and the reminders claimed for the address: `Deleted <n> buyer rows and the reminders claimed
     for this address.`
  3. `--yes` needs the site's `LABLO_MAIL_SECRET` (32 characters or more), from the environment
     or `apps/web/.env`, since a reminder's claim keeps only the address's keyed hash. Without it:
     `Refused: forget-email --yes needs the site’s LABLO_MAIL_SECRET …` and nothing is written.
  - After it, that address's links stop working and "Lost your code?" ends for it; its codes and
    licences are untouched.

### Seat resets
- **The household is named by its Lablo code** (`--code`): the user reads it off any of their TVs
  (Settings, step 73a). The CLI asks for it (`Lablo code: `); never put it on the command line,
  where the shell's history would keep it. The CLI derives the household's id and label key on
  this machine; only the id reaches the database.
- **With the code the seats show their labels** (the names the user gave the TVs, opened here),
  their added date and their last check, so the dead TV is the one not seen for weeks. A label that
  doesn't open says so (a TV sealed it under another key).
- **Without the code,** `--household <id>` (from a receipt's lookup) shows the labels sealed: tell
  the TVs apart by "last seen".
- **What stays:** the removed TV keeps its trial; the household keeps its licences; an empty
  household stays for the code to join again. A removed TV that checks again reads its own state
  (its trial, or its own licences).
- **Support's removals don't count** against the household's cap (step 78x4): `seat-remove`
  frees a seat even when the TVs can't.

### The household's removals (step 78x4)
- **The cap:** a household's TVs may remove 5 TVs in any 30 days (each removal frees a slot 30
  days after it was made). Every removal from a TV counts, its own seat's too; joins don't. Past
  it, the TV says "Lablo allows 5 removals from a Lablo code in 30 days. You can remove a TV again
  on <date>, or write to us with this TV's number, shown in Settings." (A support report alone
  names no TV, so the line asks for the TV's number.)
- **Every household block** (`lookup`, `seat-remove`, `removals-reset`) ends with
  `removals in the last 30 days: <n> of 5`, and `, one more from <date>` once all 5 are used.
- **`removals-reset`** forgets them all: the dry run prints `Dry run: would forget <n> removals.`;
  with `--yes`, `Forgot <n> removals. Its TVs may remove 5 in the next 30 days.` Name the household
  by its code (`--code`, asked for) or its id, as for seat resets.

### Lookups
- **`lookup --voucher <code>`:** `voucher: <kind>, uses <n> of <max>, made <date>`, then its
  licences. A closed voucher reads `uses <max> of <max>`.
- **`lookup --store … --ref …` / `--licence <number>`:** the licence (kind, store, given, until,
  refunded, owner), then `household <id>: <n> of 5 seats`.
- **`lookup --store paymentwall --ref <ref>`** also finds a **website order** (step 78w2) when no
  licence has that `ref`: `website order <id>: <kind>, made <date>, paid <date>` (or `not paid`),
  `, refunded <date>` once refunded; then `its code’s voucher: uses <n> of <max>` (`, reissued
  <date>` after a reissue; `, closed by the refund`; `none (no payment came)` when a refund came
  first), then the licences its code gave. The code itself is never shown here (the CLI has only its hash; the panel can show a sealed one). Neither found: `No licence
  or website order found.`
- **`lookup --code` / `--household <id>`:** the household, its seats, its licences and
  `counts now:` (`home`, `one`, `a pass until <date>` with the passes stacked, or `nothing`), as
  the token would say for the code itself (which TVs a One covers is the token's work, `codeCover`).
- **A One's line** (decision 20, Q1) adds `covers seat <id> first` when the TV that paid for it or
  typed its code is one of the household's seats (`lookup --code`/`--household`), else `covers TV
  <tvIdHash> first` (another lookup, or that TV left the code). While that TV is on the code the One
  covers it; when it leaves, the earliest-added TV no licence covers takes the One. No such part:
  the server never learnt the TV (the One goes to the earliest-added uncovered TV).
- **An upgrade's line** (step 90c1, in each of the three lookups: `--household`, `--licence`, the
  receipt's) ends `no One beside it, so it counts for nothing: pnpm licence refund --licence <n>`
  when its owner (the household, or the TV that bought it alone) has no One left unrefunded: it
  was paid with no One to upgrade (Samsung keeps such a purchase rather than refuse it, since its
  restore would post it again), or its One was refunded. Refund it, or wait: a One bought later
  turns it into Home. A refunded upgrade has no such end.
- **Dates** are UTC (`2026-12-01T09:00:00.000Z`). A licence's number is its row's `id`.

## When a payment goes wrong

Somebody opens the panel's home **every working day** (Sunday to Thursday) and empties its red list;
each new issue also comes as a push. A payment that gave no licence and a double payment go back
**without being asked for**, the same day where it can be.

| On the list | What happened | What to do |
|---|---|---|
| Money asked back on a TV (`refund_asked`) | The buyer pressed "Ask for your money back" on the Licence page, in their country's days (`REFUND_RULES`). Nothing has ended yet | Order the refund within 2 working days in the store it was paid in (Samsung: a ticket; Paymentwall: its dashboard). Paymentwall's refund ends the licence by itself and takes the line off the list; for Samsung the daily job does, or refund the licence on the desk |
| Upgrades with no One left | Its One was refunded, so the upgrade counts for nothing | Pay its price back too, then refund it here. The line has the amount when the store said it |
| Payments for something we don't have (`unknown_order`) | Paid, but the household, the order (swept after 30 days) or the product isn't here. Paymentwall gets 404 and tells it again | Pay it back in Paymentwall |
| Orders paid twice (`paid_twice`) | A second payment of one website order | Pay the second one back in Paymentwall |
| Orders paid late (`paid_late`) | Paid over 7 days after the order, with no code left to mail: the buyer may never have seen it | Open the order's page, show the code and send it to the buyer, who is in Paymentwall's dashboard |
| Payments not applied (`blocked`, `under_floor`) | A blocked TV or a frozen household; or too little paid | Apply it or pay it back |

An issue leaves the list once its licence is refunded or Samsung took the payment back; Close takes off
the rest, with a reason.

## When a buyer wants the money back

- **The days** are the country's of the purchase (`packages/protocol/src/refunds.ts`), never the TV's
  today. The day of the purchase isn't counted.
- **The TV offers it** only while they run and only on the TV that bought it (any TV of the code when the
  payment named none): its token says `refund: {state: 'open', until}`. `POST /v1/licence/refund-request`
  keeps one `refund_asked` issue a payment; the token then says `asked`.
- **"Used" (Qatar)**: a website code is used once it was typed on a TV. A licence bought on a TV is used once
  that TV played something after its trial was over (`usedFrom` in the token; only the TV knows, so it
  stops offering it). Where we can't know, it counts as not used: somebody who writes to us and says so
  is paid back.
- **A fault is another matter:** the warranty of the law stands in every country, with no such days.

## A lost TV, or a Lablo code that others know

Our server never has a Lablo code: the household's number is made from it on the TV. So a new code is a
new household, and support moves the licences to it. In this order:

1. **On one TV, the buyer makes a new code** (Settings › Licence › "Make a new code"). The TV leaves the
   old code and shows the new one.
2. **The buyer gives us the new code and the proof of purchase** (the store's invoice). In the panel, open the
   old household's page, or the page of a TV that held its licence without a code, and use "Move its
   licences to a new Lablo code": type the new code (it stays in the browser), read the counts, write the
   reason, Do it (a step-up, as every write).
3. **The buyer types the new code once on each of the other TVs.**

What the move does (`apps/web/admin/moving.ts`): every licence of the old household goes to the new one,
the refunded ones too; its TVs lose their seats; its code joins no more (410 `replaced`), and its synced
data can't be read with it. The old household keeps its row and points to the new one (`movedTo`), so a
payment on its way lands in the new one, and a refund told later ends the right licence: Paymentwall's
by the payment's reference, Samsung's by reading the old household's list too. Moving is refused while
one of the two is frozen or blocked.

## What a TV agreed to
Each TV says "I agree" to the terms of use at its setup, before anything is sent for it. The TV keeps
what it agreed to (`kv`'s `tv.answers`), and its next licence check brings it, again until an answer says
that it came. The server writes it once, in the table `TermsAgreement` (`apps/web/src/server/agreements.ts`):
the TV's number, which text (`terms`, or `abroad` for data kept in another country), its version, the
language it was read in, the time by the TV's clock and by ours, the country of the request and the
country of the TV's store.
- **Where to see it:** the panel, a TV's page, "What it agreed to". Nobody can change it there.
- **The first one stays.** The same version sent again (after a reinstall, say) changes nothing.
- **Only published versions are kept** (`AGREEMENT_VERSIONS`, `packages/protocol/src/legal-version.ts`). A check
  that names another version is answered as always, and the version is left out.
- **A "no" is never sent:** "Keep the old terms" and "Not now" stay on the TV.
- **A TV that no rule locks doesn't check,** so what it agreed to stays on it. A country opens with a rule.
- **It goes with the TV's `Trial` row** (a delete of the one deletes the other).

By hand (read only): `SELECT * FROM "TermsAgreement" WHERE "tvIdHash" = '<hash>' ORDER BY "receivedAt";`

## When the terms change
A corrected word needs only the day (`LEGAL_UPDATED`, `packages/protocol/src/legal-common.ts`). A change that
needs a new "I agree":
1. **Write it in the four languages** (`legal-<language>.ts`, and the key points in `legal-key-<language>.ts` if
   one changed). Keep the old text as `before`, so "Read the old terms" can show it, and say what changed
   and why in the key points' `changed.terms`: the TV shows it above the ten points.
2. **The version** (`packages/protocol/src/legal-version.ts`): set `TERMS_VERSION` to the day, and add that day to
   `AGREEMENT_VERSIONS.terms`. Never take an old one out of that list.
3. **Look at the screen** in the four languages with "Larger text" on. French is the longest, and a fourth
   button ("Read the old terms") comes with the old text: `e2e/agreement.spec.ts` checks that nothing covers
   anything.
4. **The website first, then the TVs:** the server must know the version before a TV sends it, or it leaves the
   answer out and the TV never sends it again.

What each TV does at its next start: one with a licence may press "Keep the old terms" and isn't asked
again about that version; one without may press "Not now", and after 30 days (`TERMS_NOTICE_DAYS`) has only "I
agree", "Read everything" and "Exit". A TV whose licence can't be read in time counts as one with a licence.

**The privacy policy** asks for no yes: set `POLICY_VERSION` and write `changed.policy`; each TV shows the notice
once. **The question about data abroad:** `ABROAD_VERSION` with `AGREEMENT_VERSIONS.abroad`, and its countries in
`ABROAD_COUNTRIES`.

## What support does
1. **"I want a refund" (Samsung):** Samsung's ticket decides Samsung's refund. Our terms also
   promise the refund of the buyer's country (`REFUND_RULES`, terms "Refunds"), asked of the store
   or of us: if Samsung refuses one that our terms give, it goes to Omar (no command pays it back
   yet), never a plain "ask Samsung". Once Samsung has refunded, the
   daily job ends the licence by itself (a sale of the last 120 days), and the TVs lock at their next
   check. An older one: `pnpm licence refund --store samsung --ref <InvoiceID>` (the dry run first),
   then `--yes` with Omar's word.
2. **"I lost my Lablo code":** any TV still in the household shows it in Settings (step 73a). If
   every TV is gone, the code can't be found again (the server never had it). With the panel: find the
   purchase by its receipt's reference, then "A lost TV, or a Lablo code that others know" above. With the
   CLI alone:
   1. find the purchase: `pnpm licence lookup --store <store> --ref <the receipt's reference>`
      (for Paymentwall, which field of its receipt holds `ref` is step 75's first test purchase to
      check);
   2. make a voucher of the same kind, one use, and send it to the user: they make a new household
      on a TV and redeem it there (a `pass` voucher gives a full year from its redeem);
   3. refund the old licence (`--licence <number>`) so the purchase counts once.
3. **"A dead TV holds a seat":** remove it from any TV in the household (Settings › Licence, step
   73), or from a new TV that has the code when all five seats are taken. If that fails:
   `pnpm licence seat-remove --code --seat <id>` with the user's code, choosing the seat by its
   label or its last check.
   **"It says I can't remove a TV until <date>"** (step 78x4): the household used its 5 removals in
   30 days. Look it up (`lookup --code`): many removals with seats that keep changing look like a
   code shared online; tell the user to keep the code to their own TVs, and leave the cap. A real
   household (a move, new TVs): free the seat with `seat-remove` (it doesn't count), or, with
   Omar's word in production, `removals-reset --code` (the dry run first, then `--yes`).
4. **"My voucher doesn't work":** `pnpm licence lookup --voucher <code>`. `No such voucher.`: a
   typo (the CLI reads it as the TV does), or a code never made. `uses <max> of <max>`: used up or
   closed; make another if it should work.
5. **A website buyer (step 78w2):** find the order by the payment's `ref` (`lookup --store
   paymentwall --ref <ref>`). A refund or a chargeback goes through Paymentwall's dashboard: its
   type 2 pingback closes the code and refunds its licence by itself. The log's `order paid twice`
   means one order was paid twice: refund the second payment in Paymentwall's dashboard (the
   code stays good). **"I lost my code"** before redeeming it: if the buyer gave an email, point
   them to the code mail or "Lost your code?" (`/buy/lost`), which makes a new code by itself;
   otherwise `pnpm licence reissue --order <id>` (the dry run first, then `--yes`; "Reissues"
   above), and send the buyer the new code. After the redeem, the licence is on the TV (and its
   household): nothing to re-send, and `reissue` refuses.
6. **A voucher code leaked:** `pnpm licence refund --voucher <code>`, then `--yes`.
7. **"I moved country and my TV still counts down (or is locked)"** (step 78x3): by design. Once a
   TV's trial began under a rule that locks, the rules are matched with the country it began in
   (`Trial.lockCountry`), so a VPN can't end the lock; a real move can't either. A licence works
   in any country, except a website code, which works only in the country it was bought in (see
   below): the user buys one (in the store or on the website). Support changes no row: there is
   no command to move a trial's country, and a hand edit would open the loophole for that TV.
8. **A request to delete a household's data:** the panel's erase does it (the household's page,
   `apps/web/admin/compliance.ts`; `docs/design/admin-panel.md`): its licences, seats and data
   (sync copies, the payment start) go, its payment issues lose their household and TV, and its
   TVs' records are cleared as a TV's own erase does ("Your data", legal run Task 11). A frozen
   household is refused. Its email goes with the panel's "Forget this address". Nothing by hand. A TV's `Trial` row stays,
   emptied of its countries, version and the like (`TV_RECORD_CLEARED`, `apps/web/src/server/erase.ts`),
   so that a second free trial can't start; the privacy policy says so.
9. **"Delete my email"** (decision 16): the stop link in a mail about a purchase deletes it from
   every purchase at once, and an email update's stop link from that list; the panel's "Forget
   this address" does both. If the
   buyer can't use it: `pnpm licence forget-email` (the dry run first, then `--yes`; "A buyer's
   email" above). It deletes the address only; the codes and licences stay.
10. **"My TV offers an upgrade"** (step 90c2): by design. Every TV of a code that holds a One and
    no Home sees "Upgrade to Home" in Settings › Licence, the TV the One covers too; on an uncovered
    TV the Buy screen lists the upgrade beside a One. Paymentwall's start names `upgrade`; a Samsung
    purchase is item `LABLO_HOME_UPGRADE`. Once it is paid, every TV of the code is covered (Home).
    **"It said my licence changed"**: the start answered 409, because the code no longer held a One
    with no Home (another TV bought Home, or the One was refunded). Nothing was charged; the TV
    checked again and shows what the code holds now. Look it up with `lookup --code`.
11. **"My code says it works only in the country it was bought in"** (step 90e): the redeem
    answered 403 `other_country`. Every code bought on our website works only on TVs in the
    country it was bought in, and the TV's country differs: its trial's country once its
    trial began under a rule that locks, else the country the request came from. `lookup --store
    paymentwall --ref <ref>` prints `its code works only on TVs in <CC>`.
    By design: there is no command to unlock a code, and a hand edit of `WebOrder.lockedTo`
    would sell the country's price everywhere. A buyer who moved country, or bought for a TV
    abroad, gets a refund in Paymentwall's dashboard (its pingback closes the code) and buys in
    the TV's country.
    **"It says Lablo isn't offered in my country"** (403 `not_offered`): the TV's store, or the
    address the request came from, is in a country off the signed config's `offer` list (runbook
    config.md, "Where Lablo is offered"). Nothing was paid. A licence bought before goes on.
    **"Lablo's terms of use have changed: update Lablo"** on the Buy screen (403 `agree_first`):
    the app showed older terms in the box beside the pay button than the server now publishes
    (legal Task 10). Nothing was paid; the store's update brings the new terms. On a Samsung TV
    the same refusal of the product list shows as no offers: that TV agreed at setup to terms
    older than today's, and has not agreed again yet.
    **"Lablo's server didn't answer"** on the Buy screen: the payment start got no yes from our
    server, so Paymentwall's form or the QR didn't open. Nothing was paid; try again later.
12. **"Somebody else has my Lablo code"** (step 98c1): a code can't be changed, and a TV that kept it
    can join again after it is removed. Find the household in the admin panel and go through its TVs
    with the owner (label, when added, last check).
    - **A few TVs that aren't theirs:** Block each one on its page in the panel, then remove its
      seat (`seat-remove`). A blocked TV can't join again.
    - **Too many:** a voucher of the same kind, one use. The owner reinstalls the app on one of
      their TVs, makes a new household there, redeems the voucher and adds the other TVs the same
      way. Then refund the old licence (`--licence <number>`): the TVs left on the old code lock at
      their next check.

## By hand (locally)
1. `pnpm web:db`, then `pnpm web:dev`.
2. `pnpm licence voucher --kind home --yes`: note the code.
3. Redeem it: `curl -s -X POST http://localhost:3100/v1/licence/redeem -H "content-type: application/json" -d "{\"tvId\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"secret\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"platform\":\"webos\",\"appVersion\":\"1.1.0\",\"code\":\"<code>\"}"`:
   the token's doc says `"state":"licensed"`.
4. `pnpm licence lookup --voucher <code>`: `uses 1 of 1`, one licence, `a TV with no household`.
5. `pnpm licence refund --voucher <code>` (a dry run), then with `--yes`: the same TV's check
   ([web.md](web.md)'s `curl`) says `"state":"exempt"`.
6. A `lock` code redeemed on the dev server answers `exempt`: the bundled config has no licence
   policy until step 72, so no rule locks. Its use shows in `lookup --voucher`.

## Tests
- `pnpm test`: `apps/web/test/licence-cli.test.ts` (the arguments, the codes, the database line,
  the run's exit codes, the voucher kinds, `removals-reset`'s arguments).
- `pnpm test:web`: `apps/web/test/licence-admin.web.test.ts` against Postgres (each command
  through `runLicenceCli` with the test's client: vouchers made and redeemed, dry runs that write
  nothing, refunds the token sees, the `lock` kind under a locking rule and an open one, seats
  removed, the household's removals forgotten and counted (step 78x4), the lookups, and the
  no-plaintext search over the output and every table);
  `apps/web/test/licence-reissue.web.test.ts` (step 78w3b: a reissue through the CLI and its
  transaction, the old code used up and the new one licensing a TV, a pass order's kind kept, a
  refund after a reissue, each refusal writing nothing even with `--yes`, a failed write rolled
  back, and three races held from a second connection: a redeem, a refund, and a refund during a
  reissue);
  `apps/web/test/lost-code.web.test.ts` (step 87e1: "Lost your code?" end to end against
  Postgres, and `forget-email` through the CLI: the dry run, every row and claim of the address
  and nobody else's, `--yes` without the mail secret, an address that isn't one or has no rows).
