-- Written by hand (RELAY step 94b, docs/design/admin-panel.md "### 2. Find and support desk"): the
-- writes the admin panel's desk makes as `lablo_admin`, and nothing more. Each grant names the
-- columns an action changes, so a write next to them is refused (42501). Prisma's drift check
-- doesn't see grants: apps/web/test/admin-role.web.test.ts holds them against Postgres.
--
-- 94b2, the licence actions (apps/web/admin/licence-admin.ts, the CLI's functions):
--   refund: Licence's "refundedAt", and the buyer rows of the orders whose codes gave the licences;
--   take a voucher back: Voucher's "uses" too;
--   remove seats: Seat's rows, under the household's lock (SELECT ... FOR UPDATE needs an UPDATE
--   grant on the row's table, and "seatRemovals" is the one column the panel changes there);
--   reset removals: Household's "seatRemovals".
-- 94b3, reissue and the code mail (src/server/reissue.ts, src/server/buyer-mail.ts):
--   reissue: the order's row locked and pointed at its new code (WebOrder's "codeHash"), the new
--   code's voucher written (those five columns only), and the buyer row's seal and link cleared;
--   resend: the code mail's delivery claims the buyer row ("mailedAt"), erases its seal once sent,
--   and adds to "mailTries" on a failure.
-- 94b4, erase a household and forget an email (apps/web/admin/compliance.ts):
--   erase: under the household's lock (the seatRemovals grant above), its SyncSlot, BuyerMail,
--   BuyerReminder, PaymentStart, Licence, Seat and Household rows, deleted whole;
--   forget: an address's BuyerMail and BuyerReminder rows, and its Subscriber row.
GRANT UPDATE ("refundedAt") ON "Licence" TO lablo_admin;
GRANT UPDATE ("uses") ON "Voucher" TO lablo_admin;
GRANT UPDATE ("seatRemovals") ON "Household" TO lablo_admin;
GRANT DELETE ON "Seat" TO lablo_admin;
GRANT DELETE ON "BuyerMail" TO lablo_admin;
GRANT INSERT ("codeHash", "kind", "maxUses", "uses", "createdAt") ON "Voucher" TO lablo_admin;
GRANT UPDATE ("codeHash") ON "WebOrder" TO lablo_admin;
GRANT UPDATE ("sealedCode", "lostTokenHash", "lostLinkAt", "mailedAt", "mailTries") ON "BuyerMail" TO lablo_admin;
GRANT DELETE ON "SyncSlot" TO lablo_admin;
GRANT DELETE ON "BuyerReminder" TO lablo_admin;
GRANT DELETE ON "PaymentStart" TO lablo_admin;
GRANT DELETE ON "Licence" TO lablo_admin;
GRANT DELETE ON "Household" TO lablo_admin;
GRANT DELETE ON "Subscriber" TO lablo_admin;
