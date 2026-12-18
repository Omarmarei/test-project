-- "Your data" (legal run, Task 11): the admin panel's household erase now clears the records of the
-- household's TVs as a TV's own erase does (`src/server/erase.ts`, `clearTvRecordsIn`). As
-- `lablo_admin` (the rules of 20261212120000_lablo_admin_desk: each grant names the columns an
-- action changes, and admin-role.web.test.ts holds them):
--   a TV's countries: deleting its "TvCountry" rows;
--   its row's latest and store countries, its app version and latest check, the VPN date and the
--   failed code tries: Trial's "country", "storeCountry", "lastAppVersion", "lastCheckAt",
--   "vpnSeenAt", "failedCodes" and "failedTryAt". What keeps a trial from starting again stays
--   out of reach.
-- Grants only: no table or column changes.
GRANT DELETE ON "TvCountry" TO lablo_admin;
GRANT UPDATE ("country", "storeCountry", "lastAppVersion", "lastCheckAt", "vpnSeenAt", "failedCodes", "failedTryAt") ON "Trial" TO lablo_admin;
