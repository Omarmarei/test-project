# ADR-018: Sync across TVs: seven sealed sections per household, a revision check on the server, and a merge on each TV

- **Status:** Accepted (RELAY step 80a, leg 318). Calls the relay made, reversible until step 34; the ones a user would notice are in docs/omar-checklist.md §2 for Omar.
- **Date:** 2026-12-05
- **Source:** docs/PLAN-2.md §6.2 ("Sync"), RELAY step 80 and its "Refined in leg 318".
- **Builds on:** [ADR-016](ADR-016-licence-trial-token-household.md) §B (the household key, its seats and its `auth`), [ADR-006](ADR-006-e2e-pairing-backup-crypto.md) and [ADR-013](ADR-013-logins-on-the-tv-unsealed.md) (everything that leaves the TV is sealed), [ADR-005](ADR-005-servers-never-touch-provider-urls.md) (our servers never see a provider's links, logins or channel names).
- **Implemented in:** nothing yet. Steps 80b1 to 80h build it; each adds its "Built in step 80x" here.

## Context
Phase 2 promises one Lablo code that says "these TVs are mine" (decision 7). Step 73 built the code, its key and its five seats; the licence follows the household. PLAN-2 §6.2 adds the second half: favourites, lists, channel edits, progress and settings the same on every TV of the household.

What exists already, and what this ADR builds on:
- **The household key** (`packages/crypto/src/household.ts`): 32 bytes from the Lablo code through scrypt. `kv` keeps the code and the key (`licence.household`, `household-record.ts`); a restore brings back only the code, and the licence worker derives the key again.
- **The server's household:** the `Household` row (its id and the hash of its `auth`) and up to five `Seat` rows, one per TV (`tvIdHash` unique: a TV sits in one household at most). The seat list and the removal already prove a caller by `tvId`, `secret`, `householdId` and `auth`.
- **The backup** (`backup-service.ts`, `apps/web/src/server/backup.ts`): the whole profile, gzipped and sealed on the TV, one envelope per TV in the blob store, a row per lookup ID in Postgres, 512 KB a body (`backup-limits.ts`), swept after 180 days. "Include logins and links" (`backupLogins: false`) leaves the logins and links out (`withoutLogins`).
- **The profile** (`packages/data/src/profile.ts`, version 9): one document. Its parts carry no common item time: favourites have `added`, progress and shows `updated`, recents `started`; most settings have none. Deletes leave nothing behind.
- **Ids that are this TV's own:** a source is `s1`, `s2`… (`nextSourceId`), and every content key carries it (`x:s1:live:123`, ADR-009: frozen). A list's id is picked by the TV. Two TVs that add the same provider give it different ids, and two TVs can each make a list `l1`.

So sync needs three things the backup doesn't: a way to say "the same source" on two TVs, a merge that keeps both TVs' edits, and a server that refuses a write made on an old copy.

## Decision

### A. What syncs: seven sections
| Section | What it holds (profile fields) | Merged as |
|---|---|---|
| `fav` | the favourites pool (`favourites`) and the lists (`favouriteLists`: name, members, order) | items by key; lists by sync id, each list's name and order as registers |
| `lineup` | `channelEdits` (hide, rename, renumber, lock), `hiddenGroups`, `groupOrder`, `cleanNames`, `epgOverrides` | items by key; hidden groups as a set; the order and `cleanNames` as registers |
| `watch` | `progress` and `shows` | items by key |
| `recent` | `channels` (played last): key, number, category, list and time, never the catalog item or its link | items by key; the newest `MAX_CHANNELS` kept |
| `settings` | `follows` ("My teams"), `prayer`, `hijri`, `prayerOff` | follows as a set; the rest as registers |
| `parental` | `parental` (the PIN's salt and hash, "Lock adult groups", the groups locked or opened) | one register (step 80d2a: the PIN and the switch as registers, each group's choice an item; §G) |
| `sources` | `sources`, `guides` and `epgOffsets`; each TV's logins and links only while its "Include logins and links" is on (§F) | items by sync id (step 80d2b: a source, a guide and each guide's time offset; §G) |

**Stays on each TV** (never in a section): the onboarding answers and the app's language, `telemetry`, `backupLogins` (the switch is each TV's own), `noticesShown`, what the player keeps (`player`: the last channel, track choices, containers, picture, caption and audio choices), `reminders` and `reminderSkips` (an alert belongs to the TV it was asked on), the backup code, the helpers (ADR-017: a helper is trusted by one TV), and the Lablo code itself. Step 81 decides which of the player's choices become a viewer's.

### B. Keys (step 80b1 builds them, with shared vectors)
```
hk          the household key (ADR-016 §B)
slot(s)     = b64url(HMAC-SHA256(hk, "sync.slot." + s))       where section s lives on the server
key(s)      = HKDF-SHA256(hk, info "sync." + s)               seals section s
idKey       = HKDF-SHA256(hk, info "sync.id")
sid(source) = b64url(HMAC-SHA256(idKey, "source\n" + identity))[0..22]   22 characters, a valid source id
sid(guide)  = b64url(HMAC-SHA256(idKey, "guide\n" + link))[0..22]
lid(list)   = 16 random bytes, base64url (22 characters), made by the TV that first sends the list
envelope    = {v: 1, nonce, ct: secretbox(gzip(JSON(document)), nonce, key(s))}
```
- **A key per section,** so a section's ciphertext put in another section's slot doesn't open.
- **Opaque slots:** the server never learns which section is which, so it can't tell that a household uses parental control or prayer times. Every syncing TV writes all seven at its first sync, so their being there says nothing either.
- **A source's identity:** an Xtream source's server (`base`, lower-cased scheme and host, its port and path as given) and user name; an M3U link's whole link; a file sent from the phone, `file\n` and its name. Two TVs that add the same account or link get the same `sid`. A password changed on one TV keeps it.
- **No new derivation from the code:** `kv` keeps `hk` (`licence.household`). A TV whose restore brought only the code waits for the licence worker to derive the key again.

### C. Who may sync: a seated TV
- Each call carries `tvId`, `secret`, `householdId` and `auth`, as the seat list does. The server answers only a TV it knows, seated in that household, with that household's `auth`. Anything else is 401 (an unknown household 404).
- **A removed TV stops syncing** at its next call: it keeps what it has and forgets its sync state. A stranger with a leaked code needs a seat as well (five, with step 78x4's cap on removals).
- **Nothing is sent outside a seat:** a TV with no Lablo code, or one only typed to see its TVs, never syncs.

### D. The server (step 80b2 builds it)
- **The row:** `SyncSlot` (`householdId`, `slot`, `rev`, `size`, `updatedAt`), the key `(householdId, slot)`. At most 16 slots a household (seven now, room for step 81).
- **The ciphertext** is in the blob store at `sync/<householdId>/<slot>/<rev>`.
- **`POST /v1/sync/pull`:** `{tvId, secret, householdId, auth, have: {slot: rev}}` answers `{now, slots: {slot: {rev, at, envelope?}}}`, an envelope only for a slot whose `rev` differs from `have`.
- **`POST /v1/sync/push`:** `{…the proof, slots: {slot: {base, envelope}}}` answers `{now, slots: {slot: {state: 'stored', rev} | {state: 'conflict', rev}}}`. Each slot is checked and written on its own:
  1. the blob is written under `base + 1`;
  2. one statement moves the row from `base` to `base + 1` (`base` 0: the row is made; an existing row refuses);
  3. it took: the blob of `base` is deleted; it didn't: the new blob is deleted and the answer is `conflict` with the row's `rev`.

  So a reader never meets a row whose blob is missing, and two pushes on the same `base` give one `stored` and one `conflict`.

  **Amended in step 80b2 (2026-12-05):** blobs are named by a random id the row keeps (`blob`), not by revision: two pushes on one `base` both wrote `<base + 1>`, so the loser overwrote the winner's blob and then deleted it. The row moves under the household row's lock, so the caps (below) hold whatever the timing of a household's pushes. Runbook web.md "Sync (step 80b2)".
- **Limits:** an envelope at most 512 KB (the backup's `BACKUP_BODY_MAX_BYTES`), a push body at most 1 MB, a household's slots at most 2 MB together (413 past any of them). In a schema-free `@lablo/protocol/sync-limits`, as the backup's are, so the sync worker reads them without zod.
- **Rate limits per caller address** (through `rateKey`, never the address): 60 pulls and 60 pushes in 10 minutes. A TV pulls at most every 5 minutes and pushes at most once a minute (§G), so five TVs behind one address stay far below.
- **Retention:** a household's slots with no push for 180 days are deleted at a later push (the backup's sweep and number).

  **Amended in step 80e3 (2026-12-05): a sweep raises the household's floor.** The household row keeps `syncFloor` (0 until a sweep), and a sweep sets it to the highest revision it deletes, under the household's lock. So revisions keep rising across a sweep:
  - a slot the pull doesn't list is at the floor: the push that makes it again is on `base` = the floor and stores it at floor + 1 (a household never swept has floor 0, so this is the old `base` 0);
  - a `conflict` on a slot that is gone answers the floor;
  - the pull answer carries it: `{now, floor, slots}`.

  A `have` never names a revision from before the sweep, and a TV can tell that its base predates the sweep (its revision is at most the floor): it then merges that section as a first sync (§G "Settled in step 80e3"). One migration, local until step 34 (omar-checklist §6).
- **What crosses the server:** ciphertext, its sizes, revisions and dates, and the proof the seat list already sends. The server can't open a slot, name its section, or tell one TV's write from another's (the row keeps no TV).

### E. The documents
```
{v: 1, section, rev, pruned, items: {id: {t, gone?, …the item's fields}}, registers: {name: {t, value}}}
```
- `section` and `rev` are sealed in the document: a TV opening a slot checks both against the slot it asked for and the row's `rev`. A slot that doesn't open, or names another section or revision, is ignored and written over at this TV's next push, and a revision lower than one seen before (a server sending an old copy) is ignored (amended in step 80e3: it merges as a first sync, §G).
- **Every item and register has `t`**, the household time it last changed (§G). **A delete is a tombstone:** the item's id, `t` and `gone: true`, kept 180 days and then dropped by the TV that writes the section (`pruned` says up to when).
- **`v` is the section's format.** A TV that meets a higher `v` neither applies nor pushes that section, keeps its own changes, and says "Update Lablo to keep this TV in sync".
- **Ids in a document are the household's:** every content key and group carries the source's `sid` in place of the TV's `s1`, a list its `lid`, a guide its `sid`.

### F. The same source, list and guide on every TV
- **The sync state maps ids:** this TV's `s1` to its `sid`, its `l1` to its `lid`, its `g1` to its guide's `sid`. Before sealing, keys are rewritten to the household's ids; after opening, back to this TV's. The profile keeps its own ids, so no content key changes (ADR-009 stays frozen).
- **A source without its login** (a restore without logins) can't compute its `sid`: it matches a document's entry of the same type, server and name.
- **An item for a source this TV doesn't have** waits in the sync state, and is applied when a source with that `sid` arrives (added here or by sync).
- **What a source's entry carries:** its type, name and server, and, from a TV whose "Include logins and links" is on, its login or link. A TV with it off sends its entries as its backup does (`withoutLogins`), so its removals still reach the other TVs, and no login of its leaves it.
- **A source arriving with its login** on a TV that lacks it is added under the next local id and loaded in the background, as a helper's add is (step 79d). **One without its login is not added** anywhere it isn't already; its items wait. A file source is never added on another TV (its bytes stay on the TV that has them).
- **A removed source** (a tombstone) is removed on every TV that has that `sid`, with its catalog, as Settings › Sources removes one.

### G. On the TV: a base and its changes, not a new profile version
PLAN-2 §6.2 put item times and tombstones in the profile (version 10). The TV keeps them beside it instead:
- **The sync state** (`kv`, one record per section, plus one for the ids and the clock): the last document pulled or pushed (the **base**, with its `rev`), and the **changes** since the last push: each changed item's id and household time, and the ids removed.
- **Changes are recorded where the profile is written:** each profile write diffs the sections it touched against their base and stamps what differs, in the same transaction. So the edit's own time is kept, whatever the path (the TV's screens, the phone's lineup editor, a helper).
- **Household time** is the TV's clock moved by the offset learned from the server's `now` (the latest answer, its request's midpoint). A stamp ahead of household time at a push is set to it, so a TV with its clock set a year ahead can't win every merge.
- **The merge (step 80c, pure and in core):** the remote document is the truth for everything this TV hasn't changed; a changed item meets the remote one by `t`. So:
  - items, sets and registers: the later `t` wins; at equal `t`, a tombstone wins, then the greater value (its JSON), so every TV picks the same;
  - an unchanged item missing from the remote document is gone (removed elsewhere, or past a cap elsewhere);
  - an order (a list's, the groups') is a register of ids: shown in that order, then members it doesn't name by their time;
  - caps apply after the merge by recency, the same on every TV (`MAX_FAVOURITES`, `MAX_PROGRESS`, `MAX_SHOWS`, `MAX_CHANNELS`, the lists' and groups' limits).
  - **Settled in step 80c** (`packages/core/src/sync-merge.ts`, `@lablo/core/sync-merge`; the caps and the lists' kinds are the caller's layout, since core imports nothing):
    - "unchanged" means equal to the base (by canonical JSON) or absent here, so a removal must be a tombstone;
    - a change the household lacks stays, unless the base had the item live and the change is no later than the household's `pruned` (its removal's tombstone was dropped; the removal may be the later). `pruned` is the latest `t` a dropped tombstone had;
    - an item past a cap takes the household's tombstone for it, if there is one (otherwise a second merge brings that tombstone back);
    - a list that is gone takes its members and its registers with it, after the caps;
    - an edit is stamped `stampAfter(now, the entry it replaces)`, so it beats the version it was made on; the clamp before a push never sets a change to its base's `t` or below;
    - no household document (an empty or swept slot) keeps this TV's whole, at rev 0;
    - a first sync's lists join by name only where the household doesn't know the list's id, into its least id of that name; the merge returns the ids it joined (`joined`) for the sync state's map.
- **A first sync** (no base: a TV that just joined, was restored, or rejoined) is a union, and the household's settings stand:
  - every local item counts as a change with its own time where the profile has one (`added`, `updated`, `started`), else 0, so a household's edit wins over the joining TV's on the same item;
  - a register at its default (no PIN, no city chosen) is no change; another value is stamped 0, so it fills only what the household lacks. A TV joining with a PIN of its own takes the household's, if the household has one;
  - lists of the same name (ignoring case) become one, members joined;
  - the household's tombstones still remove.
- **Settled in step 80d1** (`packages/data/src/sync-sections.ts`: `sectionValues`, `applySection`, `representable`, `SECTION_LAYOUTS`):
  - a section's **values** are its items' fields and registers' values in household ids, without `t`; 80d3 diffs them against the sync state;
  - **pending** items (a source or list this TV doesn't map) stay out of the profile and in the base. This TV never tombstones them (`representable`). Its own items without a `sid` stay in the profile, each in its place;
  - **what a TV keeps to itself** isn't sent, and an apply keeps this TV's copy: a favourite's `missingSince` and `src`, a recent channel's catalog `item` (found through the apply's `itemOf`; a channel it can't find waits);
  - fav's ids: `f:<key>`, lists `l:<lid>` with `ln:<lid>` (name) and `lo:<lid>` (its keys), members `m:<lid>:<key>`, `lists` (their order). watch: `p:<key>`, `s:<key>`. recent: `c:<key>`, which never tombstones (channels leave by the cap);
  - a list from another TV comes in under its `lid` as its local id, and the apply returns the ids with it. After an apply, the pool is what the lists hold (the profile's rule);
  - an apply of a profile's own values changes nothing, and an apply is idempotent (fast-check).
- **Settled in step 80d2a** (`lineup`, `settings`, `parental` in `sync-sections.ts`):
  - lineup's ids: `e:<key>` a changed channel (its `missingSince` and `src` kept on the TV), `h:<sid>:<name>` a hidden group, `o:<key>` an EPG pin with its guide in household ids (`u~<guide sid>`, `<sid>:xmltv`, `<sid>:tvg<n>`, `''` for none); the registers `groupOrder` (`<sid>:<name>` in order) and `cleanNames`;
  - a channel number two edits hold after a merge stays with the edit changed last (at an equal `t`, the lesser household id), the same on every TV; this TV's edits it can't send yield theirs. A household pin this TV can apply wins over its own pin it can't send;
  - settings' ids: `w:<text in lower case>` a followed text, and the registers `prayer`, `hijri`, `prayerOff`. "Remind me of all" stays on each TV (an alert belongs to the TV it was asked on), so a follow from another TV arrives with it off;
  - **parental is items, not one register:** the registers `pin` (salt and hash) and `adult`, and each group's choice the item `g:<sid>:<kind>:<name>`. One register would lose a lock for a source this TV lacks at its first edit (it can't hold it, so its value leaves it out), and two TVs' locks made at once would keep only one;
  - **an order register keeps what this TV can't place:** `sectionValues` with the base puts the base's entries this TV can't map (a group or key of a source it lacks, a list it skipped) back in its value, each after the entry it followed, for `groupOrder`, fav's `lists` and `lo:<lid>`. Otherwise an apply that dropped them would read as an edit, and the next push would take them from every TV;
  - `representable` takes the item's fields: a pin whose guide this TV lacks, and a show whose episode it can't map, are pending too;
  - a third property: after an apply, the values (with the document as base) are the document's own wherever this TV can hold them, with two TVs' id maps (fast-check).
- **Settled in step 80d2b** (`packages/data/src/sync-sources.ts`: `sourceIdentity`, `syncIds` and the `sources` section; `sync-refs.ts` holds the id map's helpers both modules share; `sync-sections.ts` re-exports them all):
  - sources' ids: `s:<sid>` a source (`type`, `name`, `server`: an Xtream source's `base`, an M3U link's origin; with its login, `user` and `password`, or its link, `url`; a file sent from the phone, its type and name), `u:<guide sid>` a guide (its link's `origin`, its `url`, `offsetMinutes`), `z:<guide ref>` a guide's time offset (`minutes`, the ref in household ids). When a source was added stays on each TV. No registers and no caps;
  - **logins both ways:** a TV with "Include logins and links" off sends a source or guide it has the login of as the base has it (its server alone when the base lacks it), so no login of its leaves it and it never erases the household's; an apply keeps its own and gives it the household's only where it has none. A TV with it on takes the household's (a password changed elsewhere) and fills in its own where the household's entry has none: the one apply that reads as an edit, and it only adds. A source or guide with neither login keeps the household's server or origin;
  - **an apply removes** a source or guide this TV maps that the household no longer has, as Settings does (`removeSourceFromProfile`, the guide list's `remove`: everything that names it goes); its catalog is 80f's, as is adding the household's other sources and guides. The ids an apply returns name only what the profile has, so the sections applied after it hold a removed source's items as pending: **apply `sources` first**, then `fav`;
  - **`syncIds`** keeps the id each source, guide and list had (a link or login changed later keeps it); a new source gets its identity's `sid`, a new guide its link's, and one without its login or link the id of the one household entry of the same type, server and name (a guide: the same origin) that no source here has; two such entries match neither. A list takes the `lid` the merge joined it to (`joined`), unless another list here has that one (then the apply removes it: its members moved). The id a thing had wins over a new one, and no household id is given twice;
  - the three properties run over all seven sections, `sources` first, with each TV's source of a household id of the same type.
- **Settled in step 80d3a** (`packages/data/src/sync-state.ts`: the records, `localDoc`, `firstSyncDoc`, `stampSections`, `idsIn`):
  - **the records:** `sync.<section>` holds `{base, changes}`. The changes are a partial document (each changed item with its fields and `t`, a removal as a tombstone, each changed register), so the merge's `local` (`localDoc`) is built from kv alone and the sync worker needn't read the profile to push. `sync.ids` holds `{ids, offset}` (household time less this TV's clock). A malformed record reads as none: the next sync is a first sync;
  - **a stamp** is `stampAfter(now, the entry it replaces)`: the change if there is one, else the base's. A value back at the base's drops the change (a net no-op is no edit). A register the base lacks reads as its default, so a default is never stamped "now" over a real edit made earlier on another TV;
  - **a removal is a tombstone** only where the base has the item live and this TV can hold it (`representable`, with the ids from before the write). An item added and removed between two pushes leaves nothing. Recent's channels that leave (the cap) keep the base's entry;
  - **no base, no stamps:** between joining and the first sync nothing is recorded; the first sync's `local` (`firstSyncDoc`) stamps each item with its own `added`, `updated` or `started` (else 0) and leaves out every register at the empty profile's value;
  - **a source removed on one TV takes its items on every TV** (Omar's "a source added later starts fresh", 2026-11-25, step 40f): the write that tombstones `s:<sid>` also tombstones every live entry, in every section, that names it, that this TV could hold and that the profile no longer has, recent's channels included. The household's items this TV couldn't hold for another reason (a member of a list it skipped, a pin to a guide it lacks) stay pending, and come back if the same account is added again;
  - **the ids follow the profile** (`idsIn`): a source's local id can come back for a new source (`nextSourceId` is one past the highest left), so a write stamps with the ids pruned to the profile before it, and stores them pruned to the profile after it. New sources and lists get their household ids at the next sync (`syncIds` needs the id key), which stamps their items then;
  - properties: a write that changes nothing stamps nothing; after a write, base plus changes holds the profile's values wherever this TV can hold them, each stamp after the entry it replaces, and a second stamp changes nothing; a removed source leaves no live item that names it (fast-check, soaked at 10,000 runs).
- **Settled in step 80d3b1** (`packages/data/src/sync-write.ts`, `touchedSections` in `sync-state.ts`; the edit writers in `profile.ts`):
  - **where it runs:** in each profile writer's own transaction, now over `profile` and `kv` (`updateProfile`, so the query worker's `editProfile` and the ingest worker's writes; `saveProfile`; `loadProfile`'s migration write), so an edit and its stamp are kept or lost together. The sync modules cost the query worker 13.4 KB (117.8 → 131.2 of 150) and the ingest worker 18.2 (101.9 → 120.1); no other place was needed;
  - **the write's order:** read `sync.ids`; none (or one that can't be read) means the TV isn't syncing: nothing else is read or written. Else read the state of each section the write touched, stamp with the ids pruned to the profile before the write and household time (this TV's clock plus the record's offset), put each state that changed, and put the ids pruned to the profile after the write when that drops one;
  - **a write stamps only the sections it touched** (`touchedSections`): those with a profile field it reads that is another object after the write (an edit spreads the document, so the rest keep theirs); a change to a `sources` field (`sources`, `guides`, `epgOffsets`, `backupLogins`) counts as all seven (the ids every key goes through, and a removal's cascade). A profile at every cap (12,742 items) takes about 25 ms to stamp whole on a PC, likely 5-10 times that on a 2020 TV; a position saved or a channel played now stamps one section;
  - **the import cycle** (profile → sync-write → sync-state → sync-sections → profile) reads only functions at run time: the caps `SECTION_LAYOUTS` reads at load moved to `profile-caps.ts`, and the TV build quiets that one cycle (`isProfileSyncCycle`); any other cycle still warns;
  - **restores are step 80d3b2's** (a restore that removes nothing elsewhere, and local ids that may name another source after a restore: RELAY 80d3b2);
  - tests: a test per edit writer and one each with no `sync.ids` (`sync-write.test.ts`); `touchedSections` leaves out only sections whose values didn't change (fast-check, soaked at 10,000 runs).
- **Settled in step 80d3b2** (the restores: `putProfileIfNone`, `putProfileFromCode`, `putProfileOver` in the backup worker's transactions, and `restoreSnapshot`, now over `profile` and `kv`; `stampProfileWrite`'s `restore` option):
  - **a restore removes nothing elsewhere:** it is stamped as an edit, then each tombstone that adds goes back to the entry the changes had for the item, else to the base (`withoutNewTombstones` in `sync-state.ts`). So what it brings back is sent (stamped now: it beats an older removal, which a rollback after a sync's removal needs), what other TVs added since stays and comes back here at the next sync, and a removal this TV made before the restore and hasn't sent stands. Stamped as a plain edit, it would delete on every TV what the others added since the backup; reset to a first sync (base `null`), an older tombstone would beat the restored items (a first sync stamps their own `added`, `0` for lists) and undo the restore. A change this TV made before the restore to an item the restore lacks stays as it was; an item this TV added and never sent goes with the profile;
  - **the ids across a restore** (`restoredIds` in `sync-sources.ts`): a restored document can hold another source, guide or list under a local id the map has (ids start again at `s1` after a wipe), and stamping with the map would write it over the household's entry of the one it replaced. A local id stays only where the profiles before and after hold the same thing under it: a source of the same identity (`sourceIdentity`), a guide of the same link, a list of the same name. One without its login or link on either side goes too: the next sync's `syncIds` matches it against the household's entries (the one entry of the same type, server and name; for a guide, origin), which the restore can't see. The rest get household ids at the next sync, and 80e stamps again with them;
  - no profile before (`putProfileIfNone`), or one that can't be read (`putProfileOver` over a broken document), means no ids: only what needs none is stamped (registers, follows, parental);
  - a restore that doesn't put (a profile there, one with a source under a typed code, one from a newer app) writes nothing to kv;
  - the backup worker carries the sync modules now: 105.9 → 127.1 of 150 KB (query 132.8, ingest 121.7; main.js unchanged, as no app code on the page calls a restore);
  - tests: one per restore, a broken document and no profile before, the refusals (`sync-write.test.ts`); `withoutNewTombstones` (a property: no new tombstone, the restored values held, a second restore changes nothing; soaked at 10,000 runs); `restoredIds`.
- **Settled in step 80e1a** (the wire, `packages/data/src/sync-api.ts`, and one run's pure parts, `sync-run.ts`; the service around them is 80e1b's):
  - **no zod in the sync worker:** a worker with what a run needs is 124.9 of 150 KB on Tizen, 154.7 with `@lablo/protocol/sync`'s schemas. So `sync-api.ts` checks the server's answers by hand, as `backup-api.ts` does, and a property holds its verdict to the schemas' on any answer (valid values weighted 6:1 over near misses per field; soaked at 10,000 runs). One difference is kept on purpose: zod skips a `__proto__` slot key, where ours refuses the answer;
  - **the edits made during a run stay changes:** the commit (`settle`) stamps the profile it reads then against what the run merged as `local`, with the run's ids, unpruned (a source removed during the run still sends its tombstones). Each change is kept only where the household's document differs, stamped after the entry it replaces;
  - **the apply maps only what the run knew** (`knownIds`): a source or list added during the run, mapped at the commit, would read as one the household removed, and be deleted. Its ids join after the apply (`withNew`);
  - **the commit stamps once more** with the ids it stores (`withNew`, then `idsIn`), as the next writer will, so a stamp right after the commit records nothing. What those ids name differently becomes a change then: a list joined at a first sync, a source gone;
  - **an order register that names no members** (after a first sync's join) is stamped as the profile shows it, so two TVs can take a few rounds to come to rest (under 6 in the property; never endless);
  - **recent's same play keeps this TV's list:** when the household's entry names no list, a play with the same `started` keeps this TV's `list` if that list has no household id yet (it was never sent). A household entry that names a list still wins (`applyRecent` in `sync-sections.ts`);
  - tests: each of the API's refusals; properties (soaked at 10,000 runs): a sealed section opens as the same document, a stamp right after a run records nothing, two TVs synced in turn come to rest with the same documents, the edits made during a run end in the profile and stay changes. Mutation 92 of 95; the three left are equivalent: the commit's `household` matters only for a source without its login added during the run, which the run's ids already hold; `withNew`'s `taken` check can't be reached, as the apply matches a source by identity (one local id per household id); `idsIn` after `withNew` repeats the apply's prune.
- **Settled in step 80e1b** (the service, `packages/data/src/sync-service.ts`, and the sync worker, `sync.worker.ts`; main starts it in step 80e2):
  - **the reads** are one transaction: the licence master, the household and its key, the profile, `sync.ids` and the sections' states. The run answers `none`, with nothing sent, when there is no master, no household key (a restore that brought only the code: the licence worker derives it again) or no profile this version can read (a start that may still restore, or a newer app's). A `sync.ids` that can't be read makes a first sync: the states are ignored, and every section merges as a union;
  - **each try commits what settled:** a section pushed and `stored`, or one with nothing to push, commits its state in one transaction over `profile` and `kv` with the profile it merged applied. A slot that meets a `conflict`, or that the push answer leaves out, keeps its state, and the run pulls again: 3 tries in all, then `failed` (`conflict`);
  - **a refused push** (413, a server error, the network) commits only the sections with nothing to push. A section too large to seal is neither pushed nor committed (`too-large`);
  - **a 401 or 404** on either call (`gone`) forgets every `sync.*` record before any commit. The profile stays;
  - **the offset** to household time comes from the last answer: the push's when there was one, else the pull's;
  - **the answer** carries `changed` (the sections whose values changed, compared by value in `changedSections`; the sources and guides added or removed, for step 80f's catalogs and query worker) and `newer` (the sections of a newer format: neither applied nor pushed). Answers never hold a URL, an id or a key;
  - **no zod here either:** the licence master is read through `licence-master.ts`, a reader taken out of the licence service. The worker is 140.4 of 150 KB on both platforms; main.js grows 0.2 KB for `startSyncWorker`;
  - tests: 23 in Node against a fake household that keeps slots as the server does (two TVs' first syncs make a union, an edit reaches the other TV, an edit made during a run is kept, conflicts retried and three ending the run, a swept slot pushed on base 0, a 401 forgetting the state, a slot that doesn't open written over, a newer `v` neither applied nor pushed, the refusals, a broken `sync.ids`, a removed source, a section too large, a profile gone by the commit, a slot left out of a push answer). Mutation 42 of 43; the one left is equivalent;
  - **open (step 80e3; settled there, below):** after a sweep the server makes a slot's row again at revision 1. A TV that synced before holds a base at the old revision: higher, and `remoteOf` skips the slot until the revision passes it (this TV's edits never go); equal, and the pull sends no envelope, so the TV takes its stale base for the household's document and its next push writes over another TV's. Revisions must keep rising across a sweep (or the pull carries a household epoch), and a lower revision must read as a first sync rather than be skipped.
- **Settled in step 80e2** (main's schedule, `apps/tv/src/sync/sync-schedule.ts`, and `DataEngine.syncNow`, a sync worker per run):
  - **when:** the first pull 10 s after the live screen's start (behind the start's own work, and after a start's restore, so a run never comes where a restore may still write), then 5 minutes after the last run began while the app is visible. A change (`onProfileChanged`) asks for a run 30 s after the last change, never sooner than a minute after the last run began; changes that never pause (a movie's place kept every 10 s) go with the pulls;
  - **hidden:** nothing is timed; a pending change runs at once, and so does one that comes while hidden: at most 2 runs each time the app is hidden, none again after a failure, as the backup does. Visible again, a pull that is due runs at once;
  - **a failure** (`failed`, a worker that died) keeps the change pending for the next pull, so an offline TV doesn't start a worker a minute; `too-large`, `gone`, `none` and `synced` settle it. The schedule's `last` holds the last answer for step 80f;
  - the config's `disable-app` stops it with the backup; the licence's lock doesn't. The test hook's `idle` waits for a run;
  - main.js 497.1 → 498.7 KB on Tizen (1.3 KB left; step 80f's apply must fit there or move code out of main);
  - tests: the schedule against a fake engine and hand-run timers (14), the engine's worker per run; mutation 32 of 32.
- **Settled in step 80e3** (revisions across a sweep; the server's half is §D's floor):
  - **why a first sync:** a three-way merge reads an item the household's document lacks as removed. That is right only when the household's document descends from this TV's base. A sweep cuts that line: the first push after it carries one TV's whole document, which descends from that TV's base alone, and a TV whose base was later would lose what was added in between;
  - **so a section merges as a first sync** (`mergeSection` with no base, a union by `t`) when its base revision is at most the pull's floor (the base predates the sweep), or higher than the slot's (a server sending an old copy, which was skipped before). This TV's document is its base with its changes, so its tombstones and edits take part. The household's registers stand, as at any first sync. What the household removed before the sweep, if this TV never saw the tombstone, may come back; nothing is lost;
  - **a slot the pull doesn't list** is the household's floor with no document: this TV's section is kept whole and pushed on the floor;
  - **options not taken:**
    - a household epoch in the pull answer: the TV would keep the epoch and send it with `have` (the same revision number in two epochs would hide an envelope), more code in the sync worker, and the same migration;
    - keeping swept rows without their blobs (no migration): a TV whose base was older than the swept revision can't read it, and its push over it would make the TVs at that revision lose items. It needs a mark of where the line restarts as well.
  - sync.worker 140.4 → 140.5 KB; main.js unchanged (498.7 KB on Tizen);
  - tests: against Postgres, 3 new and 2 changed (the floor raised and answered, a TV back after 180 days on the latest and on an older revision, a push on the floor racing a sweep, a second sweep that finds the slots gone, the floor read before the slots), the column's CHECK; in Node, `remoteOf` and `planRun`'s union (2), the fake household's sweep (4 new and 1 changed: both TVs' edits across a sweep in either order, a sweep between a pull and a push, an old copy, every section pushed on the floor), the hand check's floor and its parity property with the schema. Mutation 26 of 26 (server 11, TV 13, protocol 2).
- **The loop (step 80e):** the sync worker, started for each run as the backup worker is, pulls at the app's start and every 5 minutes while the app is open, and pushes the changed sections 30 s after the last edit, at most once a minute. A `conflict` pulls, merges and pushes again (three tries, then the next run).
- **Apply (step 80f):** merged sections go into the profile in one transaction and to the query worker, as an edit does. An apply that removes a source, or more than 20 items, keeps the profile it replaces as a snapshot (the existing 3). Settings › Licence › Your TVs says when the TV last synced ("Synced just now") and has "Keep this TV in sync", on by default: off, the TV neither pulls nor pushes and keeps what it has.
- **Settled in step 80f1** (the sync worker's half; main's apply is 80f2, the UI 80f3):
  - **the commit was already the apply** (80e1b): one transaction over `profile` and `kv` puts the profile with the merged sections and the states it settled with, and the answer's `changed` names the sections, sources and guides it changed;
  - **"items"** are the sections' items as the sync sends them (`sectionValues`: for example a favourite, a list and each of its members, a channel edit, a progress entry, a show, a recent channel, a follow, a group lock), counted in the sections whose values changed: those the profile before the apply has (in household ids, with the run's ids) and the profile after it lacks (with the ids it is stored with). A favourite in a list is 2 (the favourite and its place in the list). A removed source counts by itself, whatever it held. Items added, or changed, never count;
  - **the snapshot** is the profile as stored before the commit, in the same transaction, reason `sync` (an empty slot, else the oldest, as a restore's). No screen lists snapshots by reason, so it needs no label;
  - **"Keep this TV in sync"** is `sync.off` in `kv` (`true` while off, absent while on; any other value counts as on, as `backup.off` does). It isn't in the profile, which would sync it. A 401 or 404 doesn't forget it. A run's request turns it on or off first (`on`), so no data-engine method is added to main.js. While it is off, a run answers `off` before it reads anything else: nothing pulled, pushed or committed. The edits made meanwhile are still stamped into the sync state, and go at the first run once it is on again;
  - **the schedule** (80e2's) times nothing after an `off` answer, and a change starts no run, hidden or not. `keep(on)` runs at once with `on`, or right after the run in progress. So a TV with the switch off starts one sync worker per app start, whose answer stops the timing;
  - sync.worker 140.5 → 141.5 KB, main.js 498.7 → 498.8 KB on Tizen (1.2 KB left for 80f2 and 80f3);
  - tests: in Node against the fake household, 5 (a sync snapshot at 21 removed items and not at 20, nor for 41 added; a removed source with none of its items, in a slot of its own beside a daily snapshot; 10 favourite items and 11 channel edits across two sections; the switch off with nothing sent or taken and the edits going once it is on; a `sync.off` that isn't `true`, and a switch that isn't a boolean); the schedule, 2 (an `off` answer stops the timing, hidden or not, until `keep(true)`; a `keep` during a run). Mutation 20 of 20.
- **Settled in step 80f2** (main's apply, `apps/tv/src/sync/sync-apply.ts`, wired in `showLive` to the schedule's `last`):
  - **the query worker reloads in `DataEngine.syncNow`** before the answer comes, when the run's commits changed a section, as a refresh's swap and a removal reload before they resolve. A reload that fails still answers (the commit happened);
  - **an answer is applied** when its `changed.sections` isn't empty, whatever its state: `synced`, and the commits a `too-large` or `failed` run made before it stopped. A source or guide added or removed always changes `sources`, so the sections are the one check;
  - **sources removed** lose their catalogs through `DataEngine.removeSource` (its ingest call deletes the catalog, then finds no source in the profile and writes nothing), one after another under main's `quiet`. A removal that fails is logged and the others still go. The hold's end starts the refresh schedule again, and its first check, 15 s on, loads any source that was added;
  - **sources added** (none removed): `refreshNow(true)`, a new option of the refresh schedule's: the pass now checks the catalogs first, and a source with no catalog is due (`catalogRefreshDue`). It is the scheduled refresh's own path: a file from the phone is never read, and a source without its login is refused before any request and held 2 h, with no warning. A call during a pass makes the pass after it a whole check. While the schedule is held or stopped nothing happens now: its next start checks the same way;
  - **guides added or removed** (no source either way): `refreshNow()`, the guides pass (a new guide is due at once, a removed one deleted);
  - **then the app reads it** (`told`): the screens as after a source's add (`sourceAdded`); the backup schedule's `changed()`, since a synced change is a change of the profile the backup carries (never `sync.changed()`, which would push nothing 30 s later); and when `settings` changed, the prayer store loads the profile again (`prayer.load`) and "My teams"' reminders run;
  - **not handled:** a source whose link or login changed in place (same id) keeps its catalog until its next scheduled refresh (12 h) or Settings' refresh. A prayer edit still on its way while a sync's apply reads the profile can show the old value until the next start;
  - main.js 498.8 → 499.5 KB on Tizen (0.5 KB left for 80f3's line in main: pass `sync` itself to the licence page's host);
  - tests: the apply, 9 (each answer that changes nothing; sections alone; `settings`; a source added; a guide added, removed; removals in order under one hold, a failed one, the runs that stopped later); the schedule's `refreshNow(true)`, 2; the engine's reload, 1. Mutation 23 of 23. The two-TV e2e (80h) checks it end to end.
- **The lock doesn't stop sync:** a locked TV still keeps its data in step with the household.

### H. With the backup, joining and leaving
- **A wiped TV restores first, then pulls** (step 80g tests the order). Its backup brings the profile and the code; the sync state isn't in it, so the first pull is a first sync, and the household's tombstones remove what was removed elsewhere since the backup. A pull never runs on a TV whose start may still restore (no profile yet), since the restore writes only where there is no profile.
- **Joining** (typing the code, or a link from a TV already in) starts a first sync. **Leaving or being removed** forgets the sync state; the profile stays as it is.
- **A TV that joins another household** maps its ids again under the new key.

## Options not taken
- **Item times and tombstones in the profile (PLAN-2's version 10).** A migration, every version pin moved, every edit path made to stamp, and the backup carrying tombstones. The base and its changes give the same merge with no change to the profile, and step 81's viewer profiles become version 10.
- **The whole profile as one document.** One conflict for unrelated edits, and the per-TV parts (language, player, reminders) would have to be cut out on every pull.
- **A sync id and token of its own (`HMAC(hk, "sync")`, as the backup's lookup ID).** Reads without Postgres, but a removed TV, or anyone with the code, would keep reading and writing. A seat is what "remove this TV" means.
- **Section names on the server.** They would tell the server which households use parental control or prayer times.
- **Wall-clock times as they are.** TV clocks are often set by hand; the server's `now` corrects them for free.
- **Moving sources without their logins onto other TVs.** A source that can't load until someone types a login, on a TV that never had it, would only confuse.

## Consequences
- The server learns a little more than for the backup: that a household syncs, how often, and the sizes of seven slots. It still can't read any of it.
- The sync state roughly doubles the profile's room in IndexedDB. The backup's cap keeps the profile small, and a TV short of room stops syncing before it stops saving (step 80e: a quota error ends the run, as the backup's does).
- A removal on one TV removes on all, sources included. The three snapshots and the "more than 20 items" snapshot are the way back; support can't restore a household's sections (it can't open them).
- Merge bugs lose data: step 80c's property tests (two and three TVs in any order end equal; an edit no other TV touched is never lost; a removal stays removed) are the guard, and step 80h runs two TVs end to end.
- Step 81 (viewer profiles) adds slots for each viewer's sections; the 16-slot cap leaves room for 8 more.
