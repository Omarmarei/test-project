# RELAY: Lablo IPTV v1 to store submission

**Objective:** build Lablo IPTV v1 for Samsung Tizen and LG webOS as approved in [docs/PLAN.md](docs/PLAN.md), up to the first store submissions (LG in the US and GCC, Samsung in the US).
**Source:** the planning conversation of 2026-11-01 (leg 0). Plan: [docs/PLAN.md](docs/PLAN.md) (it wins on conflicts). Detailed design: [docs/architecture.md](docs/architecture.md). Research: [Lablo-docs/research/](https://github.com/Omarmarei/Lablo-docs/tree/main/research). Session breakdown follows architecture.md section 6, plus the v1 additions in PLAN.md section 4.

This file replaces the `ROADMAP.md` that PLAN.md mentions: these steps are the per-session checklist.

**Extended on 2026-11-28 (phase 2):** the first store build also carries 14 new features and a paid licence. [docs/PLAN-2.md](docs/PLAN-2.md) holds the plan; it wins over PLAN.md where they differ. Its steps are phases 11–19 below (steps 60–86), taken in order after the open v1 steps that need no TV or Omar.

## Definition of done (global DoD applied to Lablo)
1. **Tests and build:** `pnpm verify` is green (lint incl. boundaries, typecheck, tests, both TV builds, ES2016 syntax gate, bundle budgets; each part counts once it exists).
2. **PR and CI:** a PR to `main` on private repo `Omarmarei/test-project` with green CI, merged with a merge commit (not squash, so the long-lived `relay/<run>` branch stays mergeable).
   - **Standing approval from Omar (2026-11-01):** the relay merges its own PRs (about one per phase) once CI is green, and lists the 3 riskiest changes in that leg's handover. Production deploys and migrations still need his word. Step 1 copies this rule into CLAUDE.md.
3. **Migrations:** N/A until step 29. After that, Neon production migrations are applied and the schema is checked with a query. Each one is `[needs Omar]`.
   - **Omar, 2026-12-11 20:51 Cairo (leg 478's tab, relayed to leg 479 and checked there in session `fae53b99`'s transcript): "even production migration don't ask , proceed auto".** Production migrations need no word from him any more. Once CI is green: the read-only pre-flight, `prisma migrate deploy` with production.env's `DATABASE_URL_DIRECT` (never printed), the schema checked by a query, then the merge and the live check; the handover says what ran. **Still his word:** production data writes, destructive DB actions (a `reverse.sql`, a `DROP`), and a deploy that isn't a merge to `main`. If the auto-mode classifier refuses `migrate deploy` in a background leg (leg 451), that is a tool block: end as needs-you naming it, and it runs in his tab. CLAUDE.md's "Definition of done" item 3 and "Merge policy" say so since leg 479.
   - **Omar, 2026-12-12 (a side session, relayed by inbox to leg 502): "I authorize all writes to production data and production deploys in this project without needing me. The only thing that you should need me for is destructive database actions."** This replaces the "Still his word" list above.
     - **No word needed:** merges, production migrations, production data writes (inserts, updates, repairs, seeding) and every production deploy (Vercel, the relay worker by wrangler, R2, config publishes; TV store submissions too, once his seller accounts allow them).
     - **Still his word, every time:** destructive database actions: DROP or TRUNCATE, a `reverse.sql`, a migration that drops or narrows a column or table, a DELETE of rows, or an UPDATE that overwrites data with no way back. Park it ("Never idle on a decision" below) and keep working.
     - **Guard rails that stay (doing, not asking):** before a production data write, a read-only pre-flight (the SQL and the affected row counts) and a copy of the rows it will change, so it can be undone; afterwards a query that checks the result. The handover records the SQL, the counts and where the copy is. Every deploy ends with its live check.
     - **Tool blocks:** if the auto-mode classifier refuses a write, a migration or a deploy in a background leg, it is a tool block, not a question: park it (named in the handover and in omar-checklist §2), carry on, and it runs in his tab.
4. **Deploy:** no word needed since 2026-12-12 (item 3's last bullet); verify the live endpoint after each one.
   - **TV app:** the "deploy" is a store submission. Before that, check the change installed on a real TV once the test TVs exist.
5. **Handover** last.

**Never idle on a decision** (Omar, 2026-12-12, a side session, relayed by inbox to leg 502; memory relay-never-idle-park-decisions): "if anything waits for my decision it can proceed to next item that don't depend on this decision and always be working until I show up and make the decisions needed. Always be working and producing."
1. **Park, don't stop.** When a step or part needs Omar (a decision with trade-offs, his lawyer's text, a native reviewer, an account or key, a store answer, a destructive DB action), don't end the leg as needs-you. Mark the item `[waits for Omar: <the question in one line>]` here, add the question to `Lablo-docs/omar-checklist.md` §2 (numbered, answerable with one word or one character, recommended option first), and move on to the next step that doesn't depend on it.
2. **Build around the gap.** Where the work can go ahead with a safe default, build it with the default behind the decision (draft wording marked for the lawyer, a setting that defaults to today's behaviour) and note what changes once he answers. Never take the gated action itself without his word.
3. **End legs as `handover`, not `needs-you`,** while any independent work remains. Each handover's summary line and `next.md` list the open questions ("Waiting for Omar: 3 items, see omar-checklist §2").
4. **A step that fails twice:** park it the same way (what was tried, the error, the question) and go on with independent work, unless the failure blocks everything (CI broken for every PR).
5. **needs-you only when nothing at all can proceed:** every remaining step depends on an open question or on a TV that can't be reached. Then end as needs-you with the full numbered list.
6. **When Omar answers,** the next leg un-parks the items in this file's order and ticks the checklist entries.
7. Omar's own "pause after this leg" still wins (memory relay-pause-from-leg).

UI steps also end with a short "press these keys" checklist that Omar can run in the desktop browser (`pnpm dev`) or on a TV.

**TVs, autonomous and muted** (Omar, 2026-11-28 01:43, in leg 171's tab: "Proceed autonomous don't ask me to do anything in tv. Mute tv sound."; memory iptv-tv-autonomous-muted):
- Never ask Omar to act at a TV (turn it on, accept a prompt, change a setting, disable standby). A leg uses a TV only when it answers by itself (`tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`); otherwise the TV check stays open and the leg goes on. A TV alone is never a needs-you: TV items go in the handover's "Checks for Omar".
- After every launch or relaunch of Lablo on the LG, mute it: `pnpm -s tv eval --webos @"<wt>/artifacts/21L-tools/mute.js"` (gitignored; check the answer says "muted"). The TV's own mute is out of reach.
- **Omar, 2026-11-30 (option C):** no TV checks at all until the build-out steps are done; legs don't probe the TVs (Standard done's `[needs TV]` line, phase 11).
- **Omar, 2026-12-07 (in leg 389's tab): "Lg tv is on, do pending lg steps."** An exception to option C and to leg 387's "LG checks after step 86", for now: while the LG answers, do the LG halves of the open `[needs TV]` steps (66g, 67e, 68g's LG alert, 69g, 78j, 79f, 80i, 81h; 41/42's LG parts only if quick), one leg at a time, ticking a step only when both TVs' halves are done (write the LG half's result under it, dated). Steps needing the Samsung, a phone on mobile data, or a person at the TV keep that part open. Back to the plan's order (84e3) once the LG checks are done or the LG stops answering.
  - **Done in leg 390 (2026-12-07):** 78j's and 81h's LG halves passed. The LG halves of 66g, 67e, 68g and 69g were already done (legs 200-219). 79f stays open until step 34 (a phone network needs the deployed relay). 80i needs the Samsung, which wasn't on the network. 41 and 42 are long runs, not quick, so they wait. Back to 84e3.
- **Omar, 2026-12-08 22:25 (typed in session iptv-d8, relayed to leg 410): "lg tv is on when the relay want to finish its steps".** The same rule as 2026-12-07's, and it lifts today's "TV checks set aside" for the LG while it answers (leg 410 checked: `ares-device --system-info --device tv` answered OLED55A1PVA, firmware 03.60.96, about 22:40). Leg 411 does the open LG work first, then finishes 87e2's PR (CI, merge, tick). Open LG work: **step 41's LG part** (cold start to the last channel on today's main, marks including `lablo:start-paint`; the guide two days back, at most 150 ms a press; the 25d catch-up list on webOS) and **step 42's LG part** (the LG's update in place with data kept, network drops, then the soak for as long as the TV stays on; it went to standby about 23:18 on 2026-11-27, so the short checks first, and log `navigationStart`). Already done: the LG halves of 21, 66g, 67e, 68g, 69g, 78j and 81h; 79f waits for step 34, 80i for the Samsung. Never ask Omar to act at the TV; mute after every launch; rescan if the TV moved (`artifacts/390-tools/lanscan.py`).
  - **Done in leg 411 (2026-12-08, 22:29–23:43):** 41's and 42's LG parts passed (under each step; results.md "From the LG TV (2026-12-08, leg 411)"): store build 1.1.0 of `1c59297` installed in place over `e385b69` (data kept), cold start, the guide two days back, the end card, a provider drop, a 60 min soak. Left open on the LG: holding LEFT, a large guide, the TV's own network cut, and the 8 h soak (after the mock's pacing fix, step 42). Lablo closed on the TV at the end. Back to the plan's order: 87f1.
- **Omar, 2026-12-09 14:42 (leg 423's tab, after its needs-you on step 34): "i opened lg tv".** The same rule: the LG's open parts of 41 and 42 now, while it answers (checked 14:42: OLED55A1PVA, 03.60.96, at 192.168.1.x; the PC 192.168.1.x). Short checks first: holding LEFT across a day in the guide and a large guide (41), the TV's own network cut (42); then the 8 h soak on the fixed mock (leg 420's `livePacer`), in background chunks of an hour or less, logging `navigationStart`, the CDP heap and the media events, for as long as the TV stays on. Then one docs PR for the results and the tick commits, and back to step 34's question (his answer on 34 is still open).
- **Omar, 2026-12-10 ~04:30 Cairo (leg 429's tab, asked whether to pause the relay now that step 34 is done but for Paymentwall and a TV): "Tv is on."** Checked: `lanscan.py` found the LG at 192.168.1.x (9922, 3001); the Samsung isn't on 192.168.1.x (the PC 192.168.1.x). The same rule as 2026-12-07/08/09: the LG's open parts now, while it answers, in a fresh leg. In order:
  1. **Install the latest green store build** (main `cbaab20`) in place, by the 2026-12-07 rule below. Since step 34 it is a **production client**: it reads `https://lablo.net`'s signed config, uses the relay at `relay.lablo.net`, and the trial counts (memory iptv-step34-store-builds-in-tests). Check it starts and gets the config, then mute it. Tell Omar what now works on his LG that didn't before: adding a source from the phone, the phone remote, backup and reports. Buying still waits for Paymentwall.
  2. **Step 34's TV check:** a phone sends an M3U to the LG through production (the PUT to R2 from `https://lablo.net`, the TV gets the file), and the phone remote over `relay.lablo.net`. Then **79f** (a helper away from the home network editing the LG): the relay and the web are reachable from a phone network now.
  3. **42: the LG's 8 h soak** on the fixed mock (leg 420's `livePacer`), in background chunks of an hour or less. Log `navigationStart`, the CDP heap and the media events, for as long as the TV stays on. It goes to standby without warning: when it's gone, write what ran and end the leg.
  - Then one docs PR for the results and the ticks.
  - **Leg 430 (2026-12-10, from 04:26), results.md "From the LG TV (2026-12-10, leg 430): production":**
    1. **Installed: the store build 1.1.0 of main `cbaab20`**, in place over `4b2f7b1` (data kept). Its signed config `fresh` from `https://lablo.net`. Muted after each launch.
    2. **Step 34's TV check: pass.** A phone (Chromium on this PC) sent an M3U file through the TV's QR (`https://lablo.net/p#…`), R2 and the API; the TV kept "Phone test" (12 channels, 6 films, 7 series), and the phone read "ok" 5.2 s after Send. The phone remote over `relay.lablo.net`: press → focus median 91 ms. **79f's LG part through production: pass** (a helper kept, a list, Larger text, removal), not from a phone network. Two unexplained silent losses on the live relay, written under 79f. The Samsung smoke (leg 430 is a 5th leg): skipped, no Samsung on 192.168.1.x (`lanscan.py` found only the LG).
    3. **The soak:** live `101.ts` from 04:41:45 (step 42).
    4. **The leg ended at 05:13, when the PC restarted** (Windows' boot time 05:13:00; the watcher came back at 08:07 and found the session gone). Everything above is in `e2e8e3f`. **The soak is lost** at about 31 minutes, before its first reading (due 05:12), and the mock on the PC went with the restart: step 42's LG 8 h soak stays open. Leg 430 wrote no progress row, no docs PR and no handover: Omar's design session wrote the row and leg 431's opening prompt (decision 19, 2026-12-10).
- **Omar, 2026-12-10 08:31-08:32 Cairo (his guided session's tab, "Pending items from leg 402 (fork)"; both lines read in its transcript):** asked what the relay should do after leg 430's stop, **"1"**: a fresh leg now, continuing the LG work while the LG stays on (step 34's "Get reminders by email" check and the 8 h soak). Then, told the order would be the soak and after it the website (step 89): **"3 and 4 can go together at the same time"**. So leg 431, in order: is the LG up; the reminders check; the soak started in the background; step 89 worked on while it runs. If the LG is silent, note it and go straight to step 89.
  - **While a soak runs** (the guided session's guards, taken by the design session):
    - **The soak's processes stay up** (the mock on 8080, `ares-inspect` on 9998). Step 89 never stops, reuses or restarts them. Check a test run's ports before starting it. `pnpm e2e`, and anything else that wants a mock on 8080, runs on CI, not locally.
    - **No TV rebuild or reinstall:** the LG keeps the production build it has.
    - **One heavy local command at a time** (`build:web`, `e2e:web`, the unit run), with `--workers=4` at most: background soak jobs have been reaped under memory pressure before (memory bg-watcher-memory-reap).
    - **Chunks of an hour or less.** Each chunk's reading (stalls, the heap after a forced GC, `navigationStart`, the media events) goes under step 42 as it finishes, so a restart loses one chunk at most. A reaped chunk is noted and the next one started: that needs no word from Omar.
    - **The reminders check comes before the soak** (it may need the TV's foreground). Mute Lablo after every launch.
    - **A leg that ends while the soak runs** writes in its handover what is still running (processes, ports, the log files); the next leg reads the chunks first.
  - **Leg 431 (2026-12-10, 08:38-08:41 Cairo): the LG is in standby.** `ares-device --system-info --device tv` timed out; `lanscan.py` found no TV on 192.168.1.0/24 (ports 9922, 3001, 8001, 26101; the PC 192.168.1.x); 192.168.1.x answers ARP only (`4c-bc-e9-57-eb-08`), no ping. So no reminders check and no soak in this leg (both stay open: step 34's TV item, step 42's LG 8 h soak). Straight to step 89a. "Get reminders by email" also needs a Lablo code on the TV (step 34's note), so Paymentwall, whatever the TV's state.
  - **Leg 432 (2026-12-10, about 09:03 Cairo): still silent.** `ares-device --system-info --device tv` timed out again: no reminders check, no soak; straight to 89a.
  - **Leg 433 (2026-12-10, about 09:25 Cairo): still silent.** `ares-device --system-info --device tv` timed out ("Connection timed out"): no reminders check, no soak; straight to 89b.
  - **Leg 434 (2026-12-10):** silent at 09:43 Cairo. **Woken at about 09:55** by Omar's guided session (his "1" to "try waking it": Wake-on-LAN to `4c-bc-e9-57-eb-08`), so **a daytime Wake-on-LAN with Omar's word works on this TV**; it may drop back to standby later. Leg 434 confirmed it at about 10:00 (`ares-device`: OLED55A1PVA, firmware 03.60.96, 192.168.1.x; no app running). **Order chosen:** 89c's captures first (the soak's guards forbid a local e2e run while it runs, and the captures are one short spec), then the reminders check (it needs a Lablo code on the TV, see step 34), then the soak in the background, with the rest of 89c (encoding, unit test, mutation) beside it.
    - **Done in that order.** The captures ran at 09:50-09:52 (`e2e/hero-shots.spec.ts`). **The reminders check: not run**, it needs a Lablo code on the TV, so a Paymentwall purchase (step 34's TV item stays open for it). **The soak started at 09:55:45** (step 42, leg 434's bullet there): Lablo opened on its last channel, live `101.ts`, muted.
- **Omar, 2026-12-07 (in leg 391's tab): "Can we deploy the app to lg tv so i can use it in the next weeks and test everything? So i can open it from apps in lg without needing u."** Do this FIRST in each leg until done, before the plan's step:
  - Check the LG: `pnpm --dir "<wt>/tools/device" exec ares-device --system-info --device tv`; if it times out, `python -I artifacts/390-tools/lanscan.py` (port 9922/3001) and `ares-setup-device --modify tv` to the new address (memory iptv-lg-tv-devmode). In leg 391 it didn't answer and the scan found no TV (off). Leg 392 (2026-12-07, 15:59 and again about 16:25): `ares-device` timed out and two scans found no TV (LG or Samsung) on 192.168.1.x; nothing installed. Leg 393 (about 16:40): `ares-device` timed out and the scan found no TV on 192.168.1.x (the PC's Wi-Fi is 192.168.1.x); nothing installed.
  - When it answers: `pnpm build:tv` on the relay branch's latest green commit (the store build, `dist/packages/com.lablo.iptv_0.1.0_all.ipk`, not the dev build), `ares-install --device tv` it, open it once from the TV's app list (`ares-launch`), check it starts, then mute it. Note the commit installed under this bullet.
  - Tell Omar in the leg's report what works before step 34 (his own playlists and Xtream logins typed with the remote, the guide, the player, favourites, Settings, four languages; no licence lock, as `PRODUCTION_API_BASE` is unset) and what doesn't (adding a source from the phone, the phone remote, backup, reports, buying: their servers wait for step 34). And that Dev Mode's session must stay alive or the TV removes the app: Developer Mode app › "Remain Session" on (omar-checklist §4), or extend it before it runs out.
  - Don't reinstall after later steps unless Omar asks: his data on the TV stays across an install of the same app id, but each reinstall is a change under his feet.
  - **DONE in leg 395 (2026-12-07, about 19:20):** the LG answered at 192.168.1.x (firmware 03.60.96). Installed the store build of `e385b69` (code as merged in `2bb4d4f`, 84f2) with `pnpm device install webos tv` (an update over the `com.lablo.iptv` already there: data kept), launched it with `ares-launch`, muted it (mute.js). It started on its last channel (the old test source's "Lablo Test 1 SMPTE", "Connecting..." because the PC's mock isn't running). That test source (from leg 168, pointing at the PC's mock) is still in Settings › Sources: Omar can delete it. No reinstall from here on unless he asks.
  - **Omar, 2026-12-07 (leg 395's tab), on the installed app:** "Add source from phone says couldn't get code. Check your internet connection and try again." Expected: the TV build asks 127.0.0.1 for the pairing API until step 34 (`tv-defines.config.ts`). Offered a PC-hosted pairing server for his home Wi-Fi; **his answer: 1, leave it, he types sources on the TV until step 34.** Don't build the PC-hosted route unless he asks again.
- No Wake-on-LAN at night without his word.

**Phase 2: Omar's decisions** (2026-11-28, the planning session after leg 172; detail and reasons in docs/PLAN-2.md §2):
1. **A paid app with no free tier.**
   - Each TV gets the full app for 6 weeks from its own install, with a countdown from day 1. Then the app locks.
   - After the lock, Settings, Check the connection, Send a report, Help, Backup, About and Licence stay open.
   - The trial length is a config value.
2. **The licence:** 5 TVs, transferable, 14-day refund. Two one-time products priced per country: a 1-year pass and lifetime. No auto-renew.
3. **Purchase is in the launch build.** The lock is switched per store and country by the signed config. Where it is switched on late, TVs get 6 weeks from that day.
4. **Closed-beta testers get a free lifetime licence** (vouchers).
5. **Samsung minimum: 2020** (Tizen 5.5). 2018–2019 Samsung sets are dropped (ADR-015, step 60).
6. **Retarget the build to Chromium 68 first** (step 61).
   - Omar's word for the CLAUDE.md change is his choice of this option in the planning session.
7. **"These TVs are mine" is a Lablo code, with no email.** **Superseded for email by decision 16 (2026-12-08):** the Lablo code is still the household's only identity, but a buyer may give an optional email.
8. **All 14 features are in the first store build;** no Ramadan deadline.
9. **Names** (Omar, later the same day):
   - **v1** is the app as it stands: git tag `v1` at `daa8d58`. Never move or delete the tag.
   - A built copy is kept ready at `D:/Claude Code PlayGround/Lablo-v1/` (`Lablo.wgt` signed with `lablo-dev`, the LG `.ipk`, a README with the install commands).
   - **What phase 2 builds is Lablo 1.1;** its store build is version 1.1.0.
   - When Omar asks for v1: install from that folder, or rebuild from the tag (its README).
10. **Sell the licence on our own website too** (Omar, 2026-12-01 ~22:30, typed in leg 246's tab through AskUserQuestion; relayed to leg 247). The store purchases inside the app stay as built (Samsung Checkout; Paymentwall's TV screens on the LG). Steps 78w1–78w5.
    - **Website → TV: both paths.** (a) A paid code shown after paying on the website, typed in Licence › "I have a voucher" (a paid voucher, pass or lifetime; no email). (b) A QR on the Buy screen opening our website already tied to that TV, which unlocks by itself after payment, only where a store allows it.
    - The signed config switches each path per store and country. Both tickets' Q3 ("a licence bought elsewhere") is unanswered, and LG's guide requires In-App Purchase for paid content, so the QR (the app's only mention of the website) stays off on a store until that store says yes.
    - **The payment company: research first** (78w1), then Omar picks from a short list.
    - **Order: after the phone remote** (after step 78, before 79).
11. **The trial's loopholes** (Omar, 2026-12-01 ~22:45, typed in leg 246's tab through AskUserQuestion; relayed to leg 247). Steps 78x1 and 78x2; ADR-016 §A and §E change when they're built.
    - **No free trial on "Not now":** a TV whose licence identity is the random seed (it said "Not now" to "Use this TV's ID for your backup?", step 72a's `{source: 'seed'}`) gets no 6-week trial; where its rule locks, it shows the lock and Buy path from its first start (Buy, "I have a voucher", the codes). Today a reinstall gives it a new trial each time.
    - **Lock after 6 weeks for a TV that never reaches our server** (answers the open "never-online TV" decision with option 2): a TV that has never had a server-signed config or a token counts `trialDays` from its own first start, then shows the lock with the `unchecked` reason. Omar saw the risk: where a country blocks our server, new TVs lock and can't buy until it's reachable.
12. **Omar's answers to the handover's five questions** (2026-12-02 ~11:35, relayed by a peer session to leg 255; written in as steps 78y1–78y3):
    - **The relay's cost guard: a strict cap on live rooms per address** (77e's option 1), kept by a Durable Object per address, with a generous number: step 78y3, before step 34's relay deploy. Billing notifications stay on step 34's list.
    - **The QR's phone stays let in at once** (leg 254's default kept); the typed code always asks (78a2b).
    - **Jerusalem: «القدس» / Jerusalem under Palestine**, a hand entry in the city list: step 78y2.
    - **Prayer alerts under the lock: no change** (they wait like the other alerts, as 72c built them).
    - **Your TVs asks the parental PIN when one is set**, as "Add a TV" and "Show the Lablo code" do: step 78y1.
13. **A Cloudflare spending limit** (Omar, 2026-12-02, relayed the same way): US$15 a month above the Workers Paid plan's included usage, on top of 12's cap. He stays on Workers Paid (US$5 a month) with that limit, and declined the free alternatives. Step 34's Cloudflare list and runbook relay.md "What abuse could cost" hold it. Step 34 also confirms Vercel's plan on Vercel's own pricing and terms pages before Omar creates the account (the relay message: Hobby is for personal, non-commercial use, so likely Pro, about US$20 a month).
14. **Faster legs and fewer lost codes** (Omar, 2026-12-03, "i agree with 3, 4, 5, 6", typed in leg 271's tab; relayed by that tab to leg 272; memory omar-rule-review-2026-12-03):
    - **The buy page keeps the code in `localStorage`** until the buyer taps "I've saved it", at most 30 days, plus an "Email this code to myself" `mailto:` link: step 78w3c.
    - **CI runs only the jobs a change touches:** step 78ci.
    - **A slim handover:** the standing lists move into one tracked file the handover links; the 123 CLAUDE.md gap candidates are decided in one sitting: step 78hd.
    - **A Samsung smoke check every 5th leg** (275, 280, ...), loosening option C: Standard done's TV line.
    - **Declined (keep as is, don't propose again):** dropping the repo's public flip around CI (no paid Actions minutes or self-hosted runner); narrowing mutation testing (page mutants stay). **Asked again by Omar on 2026-12-13 (leg 551)**, with a self-hosted runner on a Linux VPS, `nektos/act`, GitLab/Codeberg and paid GitHub minutes compared (a full feature PR = 20 jobs, 118 job-minutes): **"Keep the flip"**.
15. **Licence answers** (Omar, 2026-12-03, "1a, 2 yes, 3 yes", typed in leg 271's tab after asking why no email and how licences and trials are held; relayed to leg 272; memory omar-rule-review-2026-12-03):
    - **No email, still:** decision 7 stands. An optional website-only email for pass reminders was offered and declined; a lost code's recovery is 78w3c's "Email this code to myself" (`mailto:`, nothing stored). No step. **Reversed by decision 16 (2026-12-08).**
    - **Cap seat changes per household:** step 78x4.
    - **A sticky lock against country hopping (a VPN):** step 78x3.
16. **A buyer's email, optional** (Omar, 2026-12-08, in a planning session after reading the pros and cons of keeping no email; answers through AskUserQuestion; memory iptv-buyer-email-decision). Reverses decision 7's "no email" and decision 15's first bullet. Step 87.
    - **Three uses, all chosen:** (1) **the code by email** once Paymentwall confirms the payment; (2) **reminders** 30 and 7 days before a 1-year pass ends; (3) a **"Lost your code?" page**: the buyer types the email and gets a link that makes a new code, only if no TV has used the old one.
    - **Optional:** an empty box keeps today's behaviour (no mail, nothing kept).
    - **Who:** website buyers (`/buy` and the TV's QR page `/buy?h=`) **and** TV-store buyers (LG's on-TV Paymentwall, Samsung Checkout) through a "Get reminders by email" QR on the TV's Licence page, confirmed by a mail before any reminder.
    - **Gift codes:** an "It's a gift" tick box on the buy page. Ticked: the code mail and "Lost your code?" still work, no reminders.
    - **Kept apart from 83c's "Email updates"** (the `Subscriber` table stays unlinked and unchanged).
    - **Built as relay legs** (13-14), before step 34. No production change until step 34 (the migration, the cron and the mail provider each need his word there).
17. **The domain and the mail provider** (Omar, 2026-12-09, in a planning session; answers through AskUserQuestion; memories iptv-domain-and-inbox, iptv-mail-provider-resend). Step 88.
    - **The domain is lablo.net** (Cloudflare Registrar, on the same Cloudflare account). It serves the site, the API base (51 characters or fewer), the relay's custom domain and the sending domain. The support inbox is info@lablo.net (Zoho Mail Free; mail-tester 10/10).
    - **Mail goes through Resend's free plan** from `mail.lablo.net`: 3,000 a month, at most 100 a day.
      - When a day nears 80, Omar switches to Zoho ZeptoMail **by hand**.
      - Declined: an automatic fallback (both providers set up now) and Resend Pro (US$20 a month).
      - So step 88 builds the Resend sender and a warning at 80 a day. No ZeptoMail code until he switches.
    - Omar may hold the Resend account as an individual for now; billing moves to the company later.
18. **The seller, payments, store accounts and step 34's setup** (Omar, 2026-12-08/09, a guided session working through his checklist; answers by numbered choice; memories iptv-seller-company-egypt, iptv-step34-choices).
    - **The seller is Anboba for Technology Solutions**, an Egyptian company. Who signs contracts and payouts for it is a counsel question. info@lablo.net is the contact address everywhere.
    - **Payments: Paymentwall alone** (the LG's on-TV screens and the website), PayPal only if Paymentwall refuses. Samsung US sells through the website's QR (Seller Office's "3rd Party Billing") until Samsung Checkout comes with the Partner contract. **No USDT**: Egypt's Law 194/2020 Art. 206 bans crypto dealings without a CBE licence. Researched by three agents on 2026-12-08 (Stripe, Checkout.com and Tap take no Egyptian company; Paddle, Creem, Dodo, Gumroad, FastSpring, Lemon Squeezy and Polar ban IPTV players). Paymentwall's pre-sales email (8 questions) went out on 2026-12-09.
    - **Store accounts, 2026-12-09:** Samsung TV Seller Office (group "Anboba for Technology Solutions", Public, account type Individual until the number; bank details left empty) and LG Seller Lounge (as omar@lablo.net, country Egypt). Both tickets sent that day, each with a new question: may the app sell only through the website's QR? (`Lablo-docs/store/payments-questions.md`).
    - **Step 34's infrastructure:** everything in **Frankfurt** (Vercel `fra1`, Neon and Upstash eu-central-1). **Vercel Hobby and Cloudflare Workers Free until the first paid sale**, then Vercel Pro, Workers Paid with spend limits (Workers US$5, Durable Objects US$10, block usage on; this amends decision 13 for the time before launch) and Neon Launch if its free hours run out.
    - **Every merge to `main` goes live:** Vercel's Git integration deploys production on each merge. Omar chose this over "deploy only on my word" after the pros and cons. The safeguard he kept: a PR that carries a Prisma migration gets `prisma migrate deploy` first, with his one word, and migrations stay additive.
    - **He has a lawyer** (the brief is still to write).
    - **LG's answer to the payments ticket (2026-12-10)** is in `Lablo-docs/store/payments-questions.md`, "LG: Seller Lounge 1:1 Q&A" (recorded by his guided session, `da3b5a0`): webOS Pay needs an LG partnership; the trial and a licence bought elsewhere are judged at QA; website purchases and QR codes "cannot be guaranteed approval in advance". So the LG sells through Paymentwall's on-TV screens, and the website's QR stays off on webOS.
19. **The website's look** (Omar, 2026-12-10, a design session on the main checkout; answers through AskUserQuestion; memory iptv-site-redesign-afterglow). Step 89.
    - He called the site's look generic: made for development, never asked for by him. He wants it modern and futuristic, planned with two skills he named.
    - **Option A "Afterglow"**, picked from three looks on a private design board (B "Signal" and C "Daylight" were not picked): dark, the TV's glow behind it, glass panels, pill buttons, the app's teal. The spec is [docs/design/site-redesign.md](docs/design/site-redesign.md).
    - **Every page gets it, and the home page grows** (the app on a TV, features, the licence's facts, questions). The new words come from the store listings and the legal text, so the site makes no claim they don't.
    - **The two skills, installed for every project on his word** (`C:\Users\Omarm\.claude\skills`): `ui-ux-pro-max` proposes (styles, colours, fonts); `web-design-guidelines` (Vercel's rules) is the check on every change.
    - **The relay builds it, and nothing of it goes live before he has seen it:** each of step 89's three PRs waits for his word after a preview. This is step 89's exception to "merge on green CI".
    - **No "Draft for counsel" on the website** (Omar, 2026-12-10, in leg 438's conversation: "Remove draft for counsel from website"). The footer and `/terms`, `/privacy` no longer draw `LEGAL_DRAFT_MARK`; the tests now pin its absence. `LEGAL_DRAFT` stays true (the text is still counsel's draft), the TV's "About Lablo" keeps its mark, and `build:tv --release` still refuses the draft. It ships with step 89's second PR (89e+89f), on his word like the rest.

Not planned: faster zapping, multiview, USB recording, new platforms other than Android (decision 22, Phase 29), B2B, DRM, white-label.

## Steps

*(Slimmed in leg 159, 2026-11-25: the detail of finished steps and the older progress rows moved verbatim to [docs/relay-archive.md](docs/relay-archive.md), keyed by step id.)*

### Phase 0: Foundations
- [x] 0. Research, plan, architecture docs (leg 0). Commit `4581e54`. Commits: `4581e54`. Detail: docs/relay-archive.md, "Step 0".
- [x] 1. **Workspace scaffold (architecture.md 0.1).** PR #1. Commits: `2415c0e`. Detail: docs/relay-archive.md, "Step 1".
- [x] 2. **TV build pipeline and hello app (0.2).** Commits: `18d2b3a`. Detail: docs/relay-archive.md, "Step 2".
- [x] 2b. **Old-engine test harness (the main substitute for missing TVs).** Commits: `e632376`. Detail: docs/relay-archive.md, "Step 2b".

### Phase 2: Mock provider and fixtures (hardware-independent, done before the lab work)
- [x] 3. **`apps/mock-provider` (2.1).** Commits: `8977442`. Detail: docs/relay-archive.md, "Step 3".
- [x] 4. **Legal media set and scale fixtures (2.2).** Detail: docs/relay-archive.md, "Step 4".

### Phase 3: Data engine
- [x] 5. **core, part 1 (3.1).** Detail: docs/relay-archive.md, "Step 5".
- [x] 6. **core, part 2 (3.2).** Detail: docs/relay-archive.md, "Step 6".
- [x] 7. **data, part 1 (3.3).** Detail: docs/relay-archive.md, "Step 7".
- [x] 8. **data, part 2 (3.4).** Detail: docs/relay-archive.md, "Step 8".
- [x] 8b. **App wiring and the data workers on real old engines (rest of 3.4).** Detail: docs/relay-archive.md, "Step 8b".
- [x] 9. **EPG (3.5), core part.** Detail: docs/relay-archive.md, "Step 9".
- [x] 9b. **EPG (rest of 3.5): storage, refresh and the app.** Detail: docs/relay-archive.md, "Step 9b".
- [x] 9c. **Short-EPG fallback (rest of 3.5).** Detail: docs/relay-archive.md, "Step 9c".

**Main bundle budget (decide before step 11).** The TV build inlines every worker into `main.js`, and the 500 KB main budget counts them. With the EPG worker and the short EPG, main was 459.1 KB (step 9c); with the focus engine it is 470.3 KB (step 10), so the rest of the UI (design system, i18n, screens) has only about 30 KB. Options for Omar when that runs out:
1. count inlined workers against their own 150 KB budgets only, and keep the 500 KB for the main thread's own code (recommended: a worker string is not parsed as code until the worker starts);
2. ship the workers as separate files in the package (needs spike S1 to show `file://` workers on the TVs);
3. raise the main budget.

**Decided by Omar on 2026-11-03 (in leg 15's tab): option 1.**
- Each inlined worker counts only against its own 150 KB budget.
- The 500 KB main budget covers the main thread's own code: about 103 KB today, that is main.js minus the four worker strings.
- He also authorised the matching edit to the CLAUDE.md `build:tv` row.
- Applied in leg 16 (`tools/build`, the first commit of the step-11 PR): workers go into main.js as placeholders and their code replaces them after terser, so the build knows the inlined bytes exactly.
  - The build prints `main.js (tizen): 102.2 KB own code of 500.0 KB (20%), plus 368.1 KB of inlined workers` (webos 100.8 KB); the files stay 470.3 and 468.9 KB.
  - The workers' own 150 KB checks are unchanged. ADR-003, CLAUDE.md's `build:tv` row and runbook tv-build.md say so.

### Phase 4: UI shell
- [x] 10. **Focus engine (4.1).** Detail: docs/relay-archive.md, "Step 10".
- [x] 11. **Design system (4.2).** Detail: docs/relay-archive.md, "Step 11".
- [x] 11a. **Design system foundations: the main budget, the CSS pipeline, tokens and fonts.** Detail: docs/relay-archive.md, "Step 11a".
- [x] 11b. **Design system: components, virtual list, pseudo-locale, screenshots (rest of 4.2).** Detail: docs/relay-archive.md, "Step 11b".
- [x] 11c. **The gallery on the old engines (rest of 4.2).** Detail: docs/relay-archive.md, "Step 11c".
- [x] 12. **i18n (4.3).** Detail: docs/relay-archive.md, "Step 12".
- [x] 12a. **i18n runtime, catalogs and formats.** Detail: docs/relay-archive.md, "Step 12a".
- [x] 12b. **i18n: the lint, the language switch, the old engines (rest of 4.3).** Detail: docs/relay-archive.md, "Step 12b".
- [x] 13. **Onboarding (4.4).** Detail: docs/relay-archive.md, "Step 13".
- [x] 13a. **Onboarding: the flow, the screens and TV text input, on a fake loader.** Detail: docs/relay-archive.md, "Step 13a".
- [x] 13b. **Onboarding: validation and load progress against the mock provider (rest of 4.4).** Detail: docs/relay-archive.md, "Step 13b".
- [x] 13c. **Onboarding on Chromium 53/56/68 (the old-engine harness).** Detail: docs/relay-archive.md, "Step 13c".
- [x] 14. **Live browse screen (4.5).** Detail: docs/relay-archive.md, "Step 14".
- [x] 14a. **The live screen: category rail, virtual channel list, now/next.** Detail: docs/relay-archive.md, "Step 14a".
- [x] 14b. **`RemoteDriver`, the throttled and low-tier runs.** Detail: docs/relay-archive.md, "Step 14b".
- [x] 14c. **The live screen on the old engines.** Detail: docs/relay-archive.md, "Step 14c".

### Hardware lab
Omar has **one LG TV and no Samsung TV** (2026-11-01). Testing relies on several layers:
1. The old-engine harness (step 2b).
2. The Tizen TV Emulator/Simulator and the webOS Emulator/Simulator, for APIs, lifecycle and keys only (no real media).
3. Omar's LG TV, for real webOS media.
4. A Samsung real-device option that Omar chooses at step 16.

- [x] 15. **Lablo Lab build and test strategy without TVs (1.2 + 1.3).** Detail: docs/relay-archive.md, "Step 15".
- [x] 15a. **The Lablo Lab build and the runtime spikes (S0–S3, S7).** Detail: docs/relay-archive.md, "Step 15a".
- [x] 15b. **The scale spike (S6).** Detail: docs/relay-archive.md, "Step 15b".
- [x] 15b2. **The Arabic and lifecycle spikes (S9, S11).** Detail: docs/relay-archive.md, "Step 15b2".
- [x] 15b3. **The input spike (S10).** Detail: docs/relay-archive.md, "Step 15b3".
- [x] 15c. **The `<video>` battery (S5).** Detail: docs/relay-archive.md, "Step 15c".
- [x] 15c2. **The AVPlay batteries (S4, S8) and S5's luna route.** Detail: docs/relay-archive.md, "Step 15c2".
- [x] 15d. **The docs (research).** Detail: docs/relay-archive.md, "Step 15d".
- [x] 15e. **The lab in an emulator.** Detail: docs/relay-archive.md, "Step 15e".
- [x] 16. **[needs Omar] Run the spikes on the available hardware.** Done; details: [docs/relay-archive/hardware-lab.md](docs/relay-archive/hardware-lab.md).
- [x] 16a. **The webOS model year, the LG minimum, and the first results.** Detail: docs/relay-archive.md, "Step 16a".

### Phase 5: Player and live TV
- [x] 17. **PlayerController (5.1).** Detail: docs/relay-archive.md, "Step 17".
- [x] 18. **Html5Engine (5.2).** Detail: docs/relay-archive.md, "Step 18".
- [x] 19. **AvplayEngine (5.3).** Detail: docs/relay-archive.md, "Step 19".
- [x] 19b. **[needs Omar] AvplayEngine on a Samsung TV (split out of 19 in leg 38).** PR #171. Commits: `8932057`. Detail: docs/relay-archive.md, "Step 19b".
- [x] 20. **Player UI (5.4).** Detail: docs/relay-archive.md, "Step 20".
- [x] 20a. **The player in the app: live playback, zapping and the error cards.** PR #38. Commits: `aa299fb`. Detail: docs/relay-archive.md, "Step 20a".
- [x] 20b. **Tracks and subtitles.** Detail: docs/relay-archive.md, "Step 20b".
- [x] 20b1. **The track menu and the language preferences.** PR #39. Commits: `853bdfb`, `363a7cf`. Detail: docs/relay-archive.md, "Step 20b1".
- [x] 20b2. **The subtitle overlay.** Detail: docs/relay-archive.md, "Step 20b2".
- [x] 20b2a. **The subtitle parser.** Detail: docs/relay-archive.md, "Step 20b2a".
- [x] 20b2b. **The overlay and its feeds.** Detail: docs/relay-archive.md, "Step 20b2b".
- [x] 20c. **Player UI, the rest.** Detail: docs/relay-archive.md, "Step 20c".
- [x] 20c1. **The profile's player memory and start-on-last-channel.** Detail: docs/relay-archive.md, "Step 20c1".
- [x] 20c2. **Aspect/zoom, stream info, `allowed_output_formats`, the full checklist.** Detail: docs/relay-archive.md, "Step 20c2".
- [x] 20c2a. **`allowed_output_formats` and stream info.** Detail: docs/relay-archive.md, "Step 20c2a".
- [x] 20c2b. **Aspect/zoom and the full checklist.** Detail: docs/relay-archive.md, "Step 20c2b".
- [ ] 21. **[needs Omar] On-TV player check.** 50 rapid zaps, 2 h soak with injected stalls (each recovered in ≤ 10 s), launch to last channel in ≤ 4 s on 2020+ TVs. Run by the lab self-test, or by Omar from the checklist. Covers Omar's LG and the Samsung route chosen at step 16.
  - **2026-12-12 (a side session, the 55" Samsung, Tizen 6.5; results.md "From a second Samsung TV"):** 30 zaps pass; cold start to the last channel about 5.7 s, **accepted by Omar for Samsung** ("ignore the 3 second role for samsung", "ignore the code edit 5.7 s is accepted": no start-time change). Still to do on a Samsung: the 2 h soak with stalls.
  - 2026-11-26 (`iptv-b6`, Samsung): the soak was cut after 2 min when Omar needed the TV (one outage, recovered; nothing conclusive). Still to do: the 2 h soak with stalls on the merged build (main after #196 and #198). Its quirks: back-to-back `live-outages` can outlast the ladder, and the switch rung moves the stream to HLS, where the scenario never stalls.
  - [x] 21L. **Done in leg 171** Done; details: [docs/relay-archive/step-21-finished-parts.md](docs/relay-archive/step-21-finished-parts.md).

### Phase 6: EPG and catch-up
- [x] 22. **EPG sources (6.1).** Detail: docs/relay-archive.md, "Step 22".
- [x] 22a. **The refresh schedule in the running app.** Detail: docs/relay-archive.md, "Step 22a".
- [x] 22b. **The guides screen.** Detail: docs/relay-archive.md, "Step 22b".
- [x] 22b1. **The guide list in the profile, and what the screen needs from the refresh.** Detail: docs/relay-archive.md, "Step 22b1".
- [x] 22b2. **The guides screen and its way in.** Detail: docs/relay-archive.md, "Step 22b2".
- [x] 22b2a. **The settings and guides screens.** Detail: docs/relay-archive.md, "Step 22b2a".
- [x] 22b2b. **The guides screen's full e2e and checklist.** Detail: docs/relay-archive.md, "Step 22b2b".
- [x] 23. **Grid guide (6.2).** Detail: docs/relay-archive.md, "Step 23".
- [x] 23a. **The grid's data: channels × hours from the query worker.** Detail: docs/relay-archive.md, "Step 23a".
- [x] 23b. **The grid component** Detail: docs/relay-archive.md, "Step 23b".
- [x] 23c. **The guide screen in the app.** Detail: docs/relay-archive.md, "Step 23c".
- [x] 23d. **The grid's throttled e2e.** Detail: docs/relay-archive.md, "Step 23d".
- [x] 23e. **The grid on Chromium 53/56/68.** Detail: docs/relay-archive.md, "Step 23e".
- [x] 24. **Programme details (6.3).** Detail: docs/relay-archive.md, "Step 24".
- [x] 24a. **The programme details.** Detail: docs/relay-archive.md, "Step 24a".
- [x] 24b. **The time offset per guide.** Detail: docs/relay-archive.md, "Step 24b".
- [x] 24c. **Match diagnostics.** Detail: docs/relay-archive.md, "Step 24c".
- [x] 24d. **Manual mapping, the data.** Detail: docs/relay-archive.md, "Step 24d".
- [x] 24e. **Manual mapping, the screens.** Detail: docs/relay-archive.md, "Step 24e".
- [x] 25. **Catch-up and tuning (6.4).** PRs #60–#63. Detail: docs/relay-archive.md, "Step 25".
- [x] 25a. **Catch-up from the programme details (Xtream).** Detail: docs/relay-archive.md, "Step 25a".
- [x] 25b. **The M3U modes, and the zone of an Xtream-shaped playlist.** Detail: docs/relay-archive.md, "Step 25b".
- [x] 25c. **The catch-up days in the guide, the archive marks, and the low-tier tuning.** Detail: docs/relay-archive.md, "Step 25c".
- [x] 25d. **The catch-up player: position, pause, seeking and the end.** Detail: docs/relay-archive.md, "Step 25d".

### Phase 7: Movies, series, search
- [x] 26. **Movies.** Detail: docs/relay-archive.md, "Step 26".
- [x] 26a. **The movies screen: categories and a poster grid, with tiered image caps.** Detail: docs/relay-archive.md, "Step 26a".
- [x] 26b. **The poster grid at scale and on the old engines.** Detail: docs/relay-archive.md, "Step 26b".
- [x] 26c. **The movie details and playing a movie.** Detail: docs/relay-archive.md, "Step 26c".
- [x] 26q. **Fix the old-engine walk's guide step near midnight** PR #66. Detail: docs/relay-archive.md, "Step 26q".
- [x] 26r. **Rename the product "Zoma" to "Lablo" everywhere** Detail: docs/relay-archive.md, "Step 26r".
- [x] 26d. **Resume.** Detail: docs/relay-archive.md, "Step 26d".
- [x] 26e. **"Recently added".** Detail: docs/relay-archive.md, "Step 26e".
- [x] 27. **Series.** PRs #76-#84. Detail: docs/relay-archive.md, "Step 27".
- [x] 27a. **The series screen.** Detail: docs/relay-archive.md, "Step 27a".
- [x] 27b. **A show's details: seasons and episodes.** Detail: docs/relay-archive.md, "Step 27b".
- [x] 27c. **Playing an episode: progress and auto-next.** Detail: docs/relay-archive.md, "Step 27c".
- [x] 27c1. **Playing an episode, its place, and the show's last episode.** Detail: docs/relay-archive.md, "Step 27c1".
- [x] 27c2. **Auto-next.** Detail: docs/relay-archive.md, "Step 27c2".
- [x] 27d. **"Continue watching".** Detail: docs/relay-archive.md, "Step 27d".
- [x] 28. **Search and Home.** Detail: docs/relay-archive.md, "Step 28".
- [x] 28a. **Search.** Detail: docs/relay-archive.md, "Step 28a".
- [x] 28b. **Home.** Detail: docs/relay-archive.md, "Step 28b".
- [x] 28b1. **The header's icons, and Home with "Continue watching", "Recently added" and "Recently updated".** Detail: docs/relay-archive.md, "Step 28b1".
- [x] 28b2. **The channels watched last on Home.** Detail: docs/relay-archive.md, "Step 28b2".

### Phase 8: Backend (local development until step 34)
- [x] 29. **Backend skeleton.** Detail: docs/relay-archive.md, "Step 29".
- [x] 29a. **The web app, its database, its lint and CI.** Detail: docs/relay-archive.md, "Step 29a".
- [x] 29b. **`protocol` and `crypto` with shared test vectors; the R2 and Upstash interfaces.** Detail: docs/relay-archive.md, "Step 29b".
- [x] 29b1. **`crypto` and its shared test vectors.** Detail: docs/relay-archive.md, "Step 29b1".
- [x] 29b2. **`protocol`, the R2 and Upstash interfaces, the Next.js bump.** Detail: docs/relay-archive.md, "Step 29b2".
- [x] 29b2a. **`protocol` on zod, proved on the old engines; the blob store and rate limiter fakes.** Detail: docs/relay-archive.md, "Step 29b2a".
- [x] 29b2b. **The Next.js bump.** Detail: docs/relay-archive.md, "Step 29b2b".
- [x] 30. **Signed config.** PRs #98-#112. Detail: docs/relay-archive.md, "Step 30".
- [x] 30a. **The signer, the config files and `GET /v1/config`.** Detail: docs/relay-archive.md, "Step 30a".
- [x] 30b. **The TV's config client (no UI yet).** PRs #100, #102. Detail: docs/relay-archive.md, "Step 30b".
- [x] 30b1. **The config client's pure parts and its service (`packages/data`, not yet used by the app).** Detail: docs/relay-archive.md, "Step 30b1".
- [x] 30b2. **The config client in the app (no UI yet).** Detail: docs/relay-archive.md, "Step 30b2".
- [x] 30c. **Enforcement in the app.** PRs #104-#112. Detail: docs/relay-archive.md, "Step 30c".
- [x] 30c1. **The config plumbing: `?api=`, `refreshNow`, the test hook, the hello screen's config row on the old engines.** Detail: docs/relay-archive.md, "Step 30c1".
- [x] 30c2. **The kill modes and the update screen.** Detail: docs/relay-archive.md, "Step 30c2".
- [x] 30c2a. **The config gate: `disable-app`, the "update Lablo" screen and the notices.** Detail: docs/relay-archive.md, "Step 30c2a".
- [x] 30c2b. **`block-new-sources` and `disable-playback`.** Detail: docs/relay-archive.md, "Step 30c2b".
- [x] 30c3. **The blocklist checks.** PRs #110, #112. Detail: docs/relay-archive.md, "Step 30c3".
- [x] 30c3a. **The blocklist at add and on refresh, and where it shows.** Detail: docs/relay-archive.md, "Step 30c3a".
- [x] 30c3b. **The blocklist before playing.** Detail: docs/relay-archive.md, "Step 30c3b".
- [x] 31. **Pairing.** Detail: docs/relay-archive.md, "Step 31".
- [x] 31a. **The pairing API** Detail: docs/relay-archive.md, "Step 31a".
- [x] 31b. **The phone page `/p`** Detail: docs/relay-archive.md, "Step 31b".
- [x] 31c. **The TV's pairing screen** Detail: docs/relay-archive.md, "Step 31c".
- [x] 31c1. **The QR encoder and the pairing client** Detail: docs/relay-archive.md, "Step 31c1".
- [x] 31c2. **The TV's pairing screen, its add path and its statuses** Detail: docs/relay-archive.md, "Step 31c2".
- [x] 31c2a. **The pairing screen and its add path** Detail: docs/relay-archive.md, "Step 31c2a".
- [x] 31c2b. **The pairing screen on the old engines** Detail: docs/relay-archive.md, "Step 31c2b".
- [x] 31c3. **The pairing e2e** Detail: docs/relay-archive.md, "Step 31c3".
- [x] 31d. **The M3U file relay.** Detail: docs/relay-archive.md, "Step 31d".
- [x] 31d1. **The file's way up and down** Detail: docs/relay-archive.md, "Step 31d1".
- [x] 31d2. **The TV's side of the file** Detail: docs/relay-archive.md, "Step 31d2".
- [x] 31d2a. **The file's bytes on the TV** Detail: docs/relay-archive.md, "Step 31d2a".
- [x] 31d2b. **The TV's add path and the stored file source** Detail: docs/relay-archive.md, "Step 31d2b".
- [x] 31d2b1. **The TV's stored file source and its add path** Detail: docs/relay-archive.md, "Step 31d2b1".
- [x] 31d2b2. **The file sent from a phone, end to end** Detail: docs/relay-archive.md, "Step 31d2b2".
- [x] 31d2b2a. **The file by phone against the stand-in, and on the old engines** Detail: docs/relay-archive.md, "Step 31d2b2a".
- [x] 31d2b2b. **The file by phone against the real API, and the phone page's wording** Detail: docs/relay-archive.md, "Step 31d2b2b".
- [x] 31e. **The "no plaintext" test, end to end** Detail: docs/relay-archive.md, "Step 31e".
- [x] 32. **Backup.** Detail: docs/relay-archive.md, "Step 32".
- [x] 32a. **The backup API** Detail: docs/relay-archive.md, "Step 32a".
- [x] 32b. **The TV's backup keys** Detail: docs/relay-archive.md, "Step 32b".
- [x] 32c. **Upload and restore** PR #130) and 32c2 (PR #131. Detail: docs/relay-archive.md, "Step 32c".
- [x] 32c1. **The envelope and the backup worker's upload and restore** Detail: docs/relay-archive.md, "Step 32c1".
- [x] 32c2. **The app: the look-up, "Welcome back" and the upload schedule** Detail: docs/relay-archive.md, "Step 32c2".
- [x] 32d. **Settings, the backup code and the proof** Detail: docs/relay-archive.md, "Step 32d".
- [x] 32d1. **The proof: a simulated webOS wipe restores automatically** Detail: docs/relay-archive.md, "Step 32d1".
- [x] 32d2. **Settings' backup page** Detail: docs/relay-archive.md, "Step 32d2".
- [x] 32d2a. **The backup's status, off, and a held backup, in the worker** Detail: docs/relay-archive.md, "Step 32d2a".
- [x] 32d2b. **Settings' backup page** Detail: docs/relay-archive.md, "Step 32d2b".
- [x] 32d3. **"Restore with a backup code" at the first start** Detail: docs/relay-archive.md, "Step 32d3".
- [x] 32d3a. **The TV bundle as UTF-8** Detail: docs/relay-archive.md, "Step 32d3a".
- [x] 32d3b. **The typed code's restore** Detail: docs/relay-archive.md, "Step 32d3b".
- [x] 32d3c. **"Restore with a backup code" at the first start** Detail: docs/relay-archive.md, "Step 32d3c".
- [x] 32d3d. **The old-engine walk with the code** Detail: docs/relay-archive.md, "Step 32d3d".
- [x] 32d4. **"Include login details" off** Detail: docs/relay-archive.md, "Step 32d4".
- [x] 32d4a. **The backup without logins, on the data side** Detail: docs/relay-archive.md, "Step 32d4a".
- [x] 32d4b. **The toggle and the way back for sources** Detail: docs/relay-archive.md, "Step 32d4b".
- [x] 32d4c. **The way back for guides** Detail: docs/relay-archive.md, "Step 32d4c".
- [x] 32e. **Logins at rest under `localKey`** Detail: docs/relay-archive.md, "Step 32e".
- [x] 33. **Telemetry.** PRs #143 to #149. Detail: docs/relay-archive.md, "Step 33".
- [x] 33a. **The scrubber and the telemetry API** Detail: docs/relay-archive.md, "Step 33a".
- [x] 33b. **The TV's telemetry** PRs #144, #145. Detail: docs/relay-archive.md, "Step 33b".
- [x] 33b1. **The sender and the start events** PR #144. Detail: docs/relay-archive.md, "Step 33b1".
- [x] 33b2. **The four other events** PR #145. Detail: docs/relay-archive.md, "Step 33b2".
- [x] 33b3. **The switch's Settings row and the consent sentence** PR #146. Detail: docs/relay-archive.md, "Step 33b3".
- [x] 33c. **The crash handler** PR #147. Detail: docs/relay-archive.md, "Step 33c".
- [x] 33d. **The diagnostics report and its support code** Detail: docs/relay-archive.md, "Step 33d".
- [x] 33d1. **The report's schema and `POST /v1/diag`** PR #148. Detail: docs/relay-archive.md, "Step 33d1".
- [x] 33d2. **The TV's "Send a report"** Detail: docs/relay-archive.md, "Step 33d2".
- [ ] 34. **[needs Omar] Production infrastructure.** **Deferred by Omar on 2026-11-19 (after leg 120): the relay goes on with step 35; step 34 waits until he says the accounts and keys are ready.** **Ready since 2026-12-09 (decision 18): legs do step 34 now; start with "Ready (2026-12-09)" at the end of this step.**
  - **Omar:** creates the Vercel/Neon/R2/Upstash accounts and the domain, and puts the keys in `.env` himself.
  - **The API base's length (leg 415, 87g1):** `PRODUCTION_API_BASE` (`https://<domain>`) must be 51 characters or fewer: the TV's buy QR holds 213 bytes, and its link with the household's mail link is the base + 162, so a longer base drops `&m=` and the buy page never offers the reminders box.
  - **Exactly what Omar creates** (step 65b; runbook web.md "Deploying" holds the order and the checks):
    1. **Vercel:** a project on `Omarmarei/test-project`, root directory `apps/web`, and the domain (`https://<domain>`: the API, the phone page `/p`, and the TV's `PRODUCTION_API_BASE`). **First (Omar's decision 13):** confirm the plan on Vercel's own pricing and terms pages: Hobby is for personal, non-commercial use as relayed, so likely Pro (about US$20 a month).
    2. **Neon:** a Postgres 17 database → `DATABASE_URL`.
    3. **Cloudflare R2:**
       - the pairing bucket, private (no public access, no custom domain) → `R2_BUCKET`; the account ID → `R2_ACCOUNT_ID`;
       - an R2 API token, "Object Read & Write", scoped to that bucket only → `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`;
       - a second, public bucket on a custom domain of Lablo's zone (e.g. `media.<domain>`) for the speed test file and the test stream.
    4. **Upstash:** a Redis database near Vercel's functions → `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (not the read-only one).
    5. **`LABLO_RATE_SECRET`:** 32+ random characters, in his password manager.
    6. **Into Vercel himself** (Production, and Preview if wanted): all eight names above. `R2_ACCOUNT_ID` is read at build time too: a Vercel build fails without it.
    7. **A Cloudflare login on this PC** (`npx wrangler login`) or the commands run by him: `pnpm web:r2-config` prints them (lifecycle and CORS on the two buckets need more than the app's token). Applying them needs his OK.
    8. **The config keys** (below) and the phase 2 keys (further below).
  - **Omar, the config key ceremony** (`docs/runbooks/config.md`, from step 30a): `pnpm sign-config keygen` twice (the current key and the next one, for rotation) on his own machine, each seed into his password manager and on paper, never into the repo or the chat; he gives Claude the two public keys for `config/keys.json` and signs the production config himself (`pnpm sign-config sign --key <file>`).
  - **Claude:** the first production migration and deploy, each with Omar's one-word OK; then verifies the live endpoints.
  - **Added by phase 2 (2026-11-28):**
    - **More accounts for Omar:** Cloudflare Workers for the relay (step 77) and an email provider for the opt-in (step 83).
      - **The relay's account (step 77e):** the Workers Paid plan (US$5 a month; Free's 100,000 Durable Object requests a day are one abusive socket's), billing notifications, **a spending limit of US$15 a month** above the plan's included usage (Omar's decision 13; on Cloudflare's own pages, check what the Workers and Durable Objects limits cover and that reaching them stops only the relay, since R2 and Vercel aren't Workers), "Pseudo IPv4" off on the relay's zone, and **step 78y3's cost guard merged before the relay's first deploy** (Omar's decision 12: a cap on live rooms per address). Runbook relay.md "Abuse and load".
    - **More keys:** the licence-signing key (step 71), backed up in two places like the config keys; its public key goes into the signed config. Since step 71b1: `pnpm sign-config keygen --out <file outside the repo>` makes it, Omar puts the file's line into Vercel as `LABLO_LICENCE_KEY`, and the printed public key goes into `config/config.json`'s `licence.tokenKeys` (runbook web.md "The licence routes"). Without it on Vercel the licence routes answer 503.
    - **More env vars:** the Samsung DPI key and the Paymentwall keys (steps 75–76), which Omar puts in Vercel himself. **Named in step 78w2:** `LABLO_WEB_PRICES` (the website sale's switch and its prices per country, JSON; unset keeps the sale off; the prices are Omar's to choose, each above the pingback's floor: pass $5, lifetime $15; runbook web.md "The website sale"). **Named since step 71c1:** `SAMSUNG_DPI_KEY` (the DPI portal's security key), `SAMSUNG_APP_ID` (the app's id there), `SAMSUNG_DPI_ZONE` (`PRD`; `DEV` is Samsung's staging host, refused on Vercel's production): all three or none; without them a Samsung purchase answers 503 and the rest goes on. The products are registered in the DPI portal as `LABLO_PASS_1Y` (Consumable) and `LABLO_LIFETIME` (Non-consumable) (runbook web.md "Deploying" item 7, "The licence routes"). **Named since step 71c2:** `PAYMENTWALL_PROJECT_KEY` (the project key, the widget's `key` from step 75a) and `PAYMENTWALL_SECRET_KEY` (signs the pingback): both or none; without them the pingback answers 503 (Paymentwall resends) and the rest goes on. In the project's settings: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the product ids `LABLO_PASS_1Y` and `LABLO_LIFETIME`, then one Test Pingback Tool send with a made-up `uid` (answers `OK`, writes nothing) (runbook web.md "Deploying" item 8).
    - **Code:** the R2 and Upstash adapters are built before this step, in step 65.
  - **Added by step 87 (decision 16, 2026-12-08):**
    - **The mail provider is now needed for purchases** (the code mail, reminders, lost code), not only 83c's opt-in: its account, keys and the sending domain's SPF, DKIM and DMARC; the provider's adapter goes on the outbound `fetch` allowlist (`eslint.config.js`, `test/lint-web-outbound.test.ts`).
    - **More env vars:** `LABLO_MAIL_SECRET` (never rotated after the first mail: it signs every stop link and keys every sealed code), `LABLO_SITE_ORIGIN`, `CRON_SECRET` (Vercel sends it as the cron's bearer).
    - **The cron:** `apps/web/vercel.json`'s daily job runs only on production; confirm the plan allows it.
    - **The migration** `20261208120000_buyer_mail` with the others, each with Omar's word.
    - **Live checks after the deploy:** a real code mail after a test payment; one cron run (its counts); the one-click stop from a real mail client; a lost-code link.
  - **Decided 2026-12-09 (decision 17):**
    - **The domain** is lablo.net, and the support inbox info@lablo.net is live.
    - **The mail provider** is Resend, built in step 88. Done by Omar on 2026-12-09:
      - the account;
      - `mail.lablo.net` verified, records checked live;
      - the API key, kept in his file outside the repo.
    - **Left for step 34:**
      - step 88's Vercel names: `RESEND_API_KEY`, the sender's from and reply-to, and the ntfy URL for the warning;
      - the live checks above, sent through Resend;
      - one mail-tester score on a real code mail.
  - **Ready (2026-12-09, Omar's guided session; decision 18).** Read this before the runbook.
    - **The accounts, all made by Omar that day:**
      - **Vercel:** Hobby, in the owner's personal scope. He is also a member of work teams: never use those. The project is `lablo` on `Omarmarei/test-project`, root `apps/web`, Next.js, with 17 Production names pasted from his `vercel.env` and the function region `fra1` (Hobby allows one region). The first deploy built and served the landing page at a `*.vercel.app` address. No domain yet, and the database is empty, so the API fails until the migration. **The Git integration is on: every merge to `main` deploys production**, and PRs probably get Vercel preview statuses beside CI's 11 checks.
      - **Neon:** Free plan, project `lablo`, Postgres 17, AWS eu-central-1, database `neondb`. Vercel has the pooled `DATABASE_URL`. The direct `DATABASE_URL_DIRECT` (no `-pooler`) is only in his file, for `prisma migrate deploy` from this PC.
      - **Upstash:** Free plan, eu-central-1.
      - **Cloudflare R2** (subscription added, free tier):
        - `lablo-pair`: private, Western Europe, Standard class. Its account token is "Object Read & Write", scoped to `lablo-pair` only, with no IP filter;
        - `lablo-media`: custom domain `media.lablo.net`, answering 404 while empty.
      - **Cloudflare Workers:** the Free plan until launch. The relay's Durable Objects are all `new_sqlite_classes`, which Free allows. Whether the `ratelimits` binding (7701, 7702) deploys on Free is unknown: if refused, ask him to switch to Workers Paid with the spend limits.
      - **Asked but not confirmed by him:** "Pseudo IPv4" off on lablo.net, and a US$10 budget alert. Check before the relay deploy.
    - **The values.** They live only in his files. Read them inside commands that print names and shapes only, and never print them, put them in a chat or put them in the repo:
      - `D:\My Secrets\Lablo\production.env`: 19 names, with `DATABASE_URL_DIRECT` and, under a "Cloudflare only" comment, `LABLO_RELAY_ADDRESS_KEY`;
      - `D:\My Secrets\Lablo\vercel.env`: the 17 names Vercel has;
      - `D:\My Secrets\Lablo\keys\`: the seeds `lablo-config-1.seed`, `lablo-config-2.seed` and `lablo-licence-1.seed`;
      - `D:\My Secrets\Lablo\SenederApi.txt`: the Resend key;
      - the fixed values: `LABLO_SITE_ORIGIN=https://lablo.net`, `LABLO_RELAY_ORIGIN=https://relay.lablo.net`, `LABLO_MAIL_FROM=Lablo <hello@mail.lablo.net>`, `LABLO_MAIL_REPLY_TO=info@lablo.net`;
      - **not yet:** the Paymentwall and Samsung keys, `LABLO_WEB_PRICES` and `LABLO_STORE_*`, so purchases stay off and vouchers work.
    - **The public keys** (safe to commit):
      - config 1 (current): `7VhW8kO5fxcmTl3uENFvHWDD9X0nlDQsE7fpm-Ld7Fg`;
      - config 2 (next): `wORCglTk7Vw47tEpM0CkpqCHNZqZuzAx4r8ayKqjL8E`;
      - licence 1: `bnD_KQ-9CR7uhghFsEOpqQxbdoskR8SHZQKr5oBjG8s`.

      They go into `config/keys.json` (current first) and `config.json`'s `licence.tokenKeys`. Then sign on this PC with `pnpm sign-config sign --key "D:/My Secrets/Lablo/keys/lablo-config-1.seed"`, run `verify`, and commit `config.signed.json` with `keys.json`. The seeds are backed up on two USB sticks. Tell him when config-1's file may be deleted.
    - **The order, adapted to deploys on merge** (runbook web.md "The order"):
      1. **The migration first, with his one word:** `prisma migrate deploy` over `DATABASE_URL_DIRECT`, then the schema query (DoD 3). It goes before any merge, because every merge now deploys.
      2. **The code values, as one PR:** the keys, the signed config, and the TV's production values (`PRODUCTION_API_BASE` `https://lablo.net`, `PRODUCTION_RELAY_BASE` `https://relay.lablo.net`).
         - **The contact address becomes info@lablo.net everywhere** (Omar, 2026-12-09): `SUPPORT_EMAIL` (`apps/tv/src/settings/help-text.ts`) and `LEGAL_CONTACT` (`packages/protocol/src/legal-common.ts`), which the TV's Help and About and the website's buy, home, legal and reminder pages read; the tests that pin the old address (`help-page.test.ts`, `legal.test.ts`); and `docs/store/listing-{en,ar,fr,es}.md`, `beta.md` and `samsung-tester-notes.md`.
         - It replaces lablo.iptv@gmail.com, which is shorter, so text fit holds. RELAY's and the archive's history and the tickets' signatures stay as written.
         - **`<official domain>` becomes `lablo.net`** in `docs/store/listing-{en,fr,es}.md` (the privacy and terms links). That clears release:check's 3 domain findings; recount them in the row. After merging, check Vercel's deploy (`gh api repos/Omarmarei/test-project/commits/<sha>/status`).
         - **Leg 425, partial (2026-12-09).** Read-only first: `prisma migrate status` over `DATABASE_URL_DIRECT` reached Neon; 15 migrations, none applied.
           - **Done, `e9ef200`** (PR #422, open, CI red): `keys.json` production = config-1, config-2; `licence.tokenKeys` = licence-1 alone (the seeds' public keys match; `LABLO_LICENCE_KEY` in both of his env files is licence-1); `config.signed.json` signed with config-1, valid until 2027-06-07, `verify` good; `PRODUCTION_API_BASE` `https://lablo.net`, `PRODUCTION_RELAY_BASE` `https://relay.lablo.net`; info@lablo.net in `SUPPORT_EMAIL`, `LEGAL_CONTACT`, the listings, beta.md and the tester notes; lablo.net in the listings' links; config.md and web.md updated.
           - **Found and fixed in the same commit:** the committed config lists only licence-1, so `licenceSetupFrom` refused the dev key and every licence route of `pnpm web:dev` and e2e:web's `next start` answered 503. Now the dev key outside Vercel skips the `tokenKeys` check (on Vercel it is refused before); tests in `apps/web/test/licence-setup.test.ts`, failing on the old guard.
           - **Local gates green:** lint, typecheck, `pnpm test` 20,823, `test:web` 596, `build:tv` (main.js 481.3 of 500 KB on Tizen), text-fit + help + about 18/18, e2e:web 238/238, `release:check --no-build` 15 findings (18 before: the 3 domain findings went; the rest are counsel's 9 and the fr/es drafts' 6), the scan clean.
           - **Left, in order:**
             1. **CI's two red jobs (run 48350074109; the rest green).** Both TV builds in tests (`dist/tv` and the test copy `dist/tv-dev`) take `tvDefines('package')`, so they now trust only the production keys and count the never-online trial (78x2). Memory iptv-step34-store-builds-in-tests.
                - **engines (chrome68):** 4 unexpected: app onboarding (tizen, webos), app backup (webos), app code (tizen). Each says "the header names "", expected "All channels"" and "the header counts no channels, expected 2400". The licence chip takes the live header's meta slot (`apps/tv/src/live/LiveApp.tsx` ~398-425), and the walks read `[data-testid="live-meta"] [data-n]` (`tools/engines/src/onboarding.ts` 227, 246; `live.ts` 300; `backup-walk.ts` 317). Fix: read the group and count from the rail's chip when the countdown shows, and check that the chip is the licence's trial (42 days). Keep each walk's other checks.
                - **verify (e2e 1/3):** `e2e/config-gate.spec.ts:247` (en-US, ar-SA), "the webOS bundle below its minVersion asks for an update": the store bundle gets a `devSignedAnswer`, which it now refuses, so no gate. Pick one: assert the refusal on the store bundle (as the engines hello walk does since `trustsDevKey`), or give that test a build that trusts the dev key. Write the choice here.
                - **Leg 426: both fixed.**
                  - **engines:** the probe reads the licence chip (`[data-testid=live-licence]`, `LiveView.licence`). While it shows, `railFailures` wants the never-online trial at `TRIAL_DAYS` (42, pinned to `NEVER_ONLINE_TRIAL_DAYS`) alone in the slot instead of the header's group, and `shownCount` takes the count from the rail's selected chip (onboarding's header and "Start watching" checks, backup's and the code walk's `restoredFailures`). Unit tests failed on the old logic (5 of them).
                  - **e2e, the choice: assert the refusal on the store bundle.** The test is now "the webOS store bundle refuses a dev-signed doc below its minVersion: no update screen" (one locale): `config()` is `none`/`bad-signature`, no gate, onboarding stays. Why: a build that trusts the dev key would be a third TV build in CI for one screen; the update screen is covered by gate-state.test.ts and gate-screen.test.ts, and the refusal is itself worth pinning. Lost: the real-browser screenshots `gate-update-{en,ar}.png`.
             2. Push to the same branch, rerun CI (repo public alone in its call, private after), merge on green, check Vercel's deploy on the merge commit (`gh api repos/Omarmarei/test-project/commits/<sha>/status`; the PR's Vercel preview said "Canceled by Ignored Build Step"), main's ffmpeg run, private again. A store build from it locks after 42 days when it never reaches lablo.net (78x2).
                - **Leg 426: merged, but Vercel's production deploy failed.** Local gates first: unit 20,828, lint, typecheck, `build:tv`, `verify:engines --self-test --engine chrome68` (all 44 runs as expected, 31 seeds caught), `config-gate.spec.ts` 5/5. CI run 48360647777 11/11 green; merged as `d775123` (PR #422); main's ffmpeg run green; the repo private again.
                - **The failure:** Vercel's status on `d775123` went pending at 17:50:52Z and failed at 17:51:09Z, 17 s later ("Deployment has failed", `dpl_2a2tLcEsCjEVkVsEsERiwVyntDDh`, https://vercel.com/omarmarei90/lablo/2a2tLcEsCjEVkVsEsERiwVyntDDh). The two good deploys (15:37Z, and `51537d2` at 15:57Z) took about 66 s, so it stopped before or at the start of the build. A local `next build` of the same tree with vercel.env's 17 names plus `VERCEL=1`, `VERCEL_ENV=production` passes. Not known: the cause. Candidates: the Ignored Build Step ("Only build production") Omar saved between the two deploys, or a one-off at Vercel. The Vercel CLI on this PC has no login, so its log is out of reach.
                - **Effect:** none on users yet. Production keeps serving `51537d2`'s deploy (no domain yet, empty database until today), and `d775123`'s code is not live: DoD 4 for it waits on a good deploy. **Needs Omar:** the log (his Vercel login, or the error line from the link), then a redeploy.
                - **The cause (Omar pasted the build log in leg 426's tab, 2026-12-09 ~20:00 Cairo):** the build ran (the Ignored Build Step let production through), restored the last deploy's cache, pnpm said "Already up to date" and ran no `postinstall`, so `prisma generate` never ran and `next build` failed on `Can't resolve '../generated/prisma/client'` (`src/generated` is gitignored and not in the cache). Reproduced locally by moving `apps/web/src/generated` aside: same error.
                - **The fix:** apps/web's `build` script is now `prisma generate && next build` (a build from no client passes locally), pinned by `apps/web/test/build-script.test.ts`; web.md says why. A new PR from this branch, merged on green CI, redeploys production; then check its Vercel status.
                - **Done, leg 426:** PR #423 (`d39ead6`), CI run 48369146789 green (engines, media and relay skipped by the path filter; `web` ran the new build), merged as `9dc8181`. **Vercel's production deploy of `9dc8181` succeeded** (18:26:29Z pending, 18:27:35Z success, 66 s), so #422's and #423's code is the production build; main's ffmpeg run green; repo private.
                - **Omar's answers, 2026-12-09 ~20:35 Cairo (leg 426's tab):**
                  - **"Log in, do both":** he runs `npx wrangler login`; the next leg applies the buckets' settings (the rules, the speed-test file, the cache rule, the config signed again with the media links) and deploys the phone-remote server (the relay) **without stopping for his word**. It still stops needs-you if Workers Free refuses the `ratelimits` binding.
                  - **"Pseudo IPv4 off" and the US$10 budget alert: "Not yet".** So the relay's `wrangler deploy` waits until he confirms both: the buckets go ahead, then the leg stops needs-you to remind him, and deploys on his "set".
                  - **`wrangler login` done** (~21:35 Cairo): the leg ran it, he clicked Allow; `wrangler whoami` shows his account (OAuth token). **Next: the buckets item** (the "Ready" order's item 3, docs/runbooks for the R2 rules, the speed-test file, the cache rule, then the config signed again with config-1 and the media links).
                - **Not yet checked live:** every `*.vercel.app` address is behind Vercel's Deployment Protection until a custom domain is attached (`lablo-omarmarei90.vercel.app` redirects to Vercel's login; `lablo.vercel.app` answers a bot challenge), so what production serves (`/v1/config`'s `sig` equal to `config/config.signed.json`'s, `/v1/health`) is checked once lablo.net is on Vercel, with the live checks below.
             3. Then stop needs-you for item 1's migration (every migration over `DATABASE_URL_DIRECT`, the schema query with omar-checklist §6's CHECKs) and his `npx wrangler login`.
                - **Omar's word, 2026-12-09 19:13 Cairo:** "2 don't ask me proceed", typed in his own guided-session tab (session 753819ab) in answer to "Stop and ask you: run the first production migration?", relayed to leg 426 by that session and checked in its transcript. It authorizes the migration and DoD 3's query only; the buckets' settings, the relay's `wrangler deploy` and the rest of step 34 still wait for his word, and `npx wrangler login` needs his browser click.
                - **Done, leg 426 (before PR #422's merge, as "The order" wants):** `prisma migrate deploy` over `DATABASE_URL_DIRECT` applied all 15 migrations (`20261116210224_init` … `20261208120000_buyer_mail`); `migrate status` says "Database schema is up to date!". **DoD 3, queried:** `_prisma_migrations` 15 rows, all finished, none rolled back; 16 tables in `public` (Backup, BuyerMail, BuyerReminder, DiagReport, Household, Licence, PairSession, RemoteCode, Seat, Subscriber, SyncSlot, TelemetryEvent, Trial, Voucher, WebOrder, `_prisma_migrations`), 116 columns; 18 CHECKs, among them all 12 of omar-checklist §6 (`Trial_lockCountry`, `Household_seatRemovals`, `SyncSlot_rev_size`, `Household_syncFloor`, `Subscriber_email_lower`, the six `BuyerMail_*`, `BuyerReminder_stage`). Left of this item: his `npx wrangler login`.
           - **Tell Omar:** keep `lablo-config-1.seed` on this PC until the config is signed again with the media links (item 3); delete it after that, keeping the USB copies.
      3. **The buckets:** `npx wrangler login` (his browser click), then the buckets' settings (`pnpm web:r2-config`, with his OK), then the public files and the Cache Rule.
         - **Leg 427 (2026-12-09 ~21:40 Cairo), on his "do both":**
           - **Before:** `lablo-pair` held only R2's own "Default Multipart Abort Rule" (7 days) and no CORS; `lablo-media` no CORS. `R2_BUCKET` in his vercel.env is `lablo-pair` (name checked, value not printed).
           - **The settings, applied with apps/relay's wrangler 4.163 (`--force`) and read back:**
             - `lablo-pair` lifecycle: `pair-files-after-a-day` (`pair/`) and `contract-runs-after-a-day` (`contract/`), both "Expire objects after 1 days", enabled; the multipart rule went, as the runbook expects;
             - `lablo-pair` CORS: `PUT` from `https://lablo.net`, no headers, max-age 3600; `GET` from `*`, `content-length` exposed, max-age 3600;
             - `lablo-media` CORS: `GET, HEAD` from `*`, max-age 86400.
           - **The public files, in `lablo-media/test/` (`--remote`):** `speed-25mb.bin` (25,000,000 random bytes, `application/octet-stream`, `--cache-control no-store`: config.md wants a zero browser lifetime, web.md now says so), `pattern.m3u8` (VOD, 15 segments of 4 s) and `pattern-000.ts` … `pattern-014.ts` (`video/mp2t`), made with the runbook's `ffmpeg` line on ffmpeg 8.1.1. Each answers 200 at `https://media.lablo.net/test/…` with its type, length and `access-control-allow-origin: *`; `cf-cache-status: DYNAMIC` until the Cache Rule.
           - **The Cache Rule: his dashboard.** wrangler's OAuth scopes have `zone (read)` and no Cache Rules permission. Left for him, click by click, in leg 427's needs-you; then the runbook's two `curl -sI` calls (`?t=1`, `?t=2` → `HIT`).
           - **The config signed again with the media links** (`testStream` `https://media.lablo.net/test/pattern.m3u8`, `speedTest` `https://media.lablo.net/test/speed-25mb.bin`, 25,000,000 bytes) with `lablo-config-1.seed`: `verify` good, the production key `7VhW8kO…`, valid until 2027-06-07T19:45Z. The TV fetches both from any origin (`platforms/tizen/config.xml` has `<access origin="*">`; no CSP).
           - **Merged:** PR #424 (`4ce24d8`), CI run 48389954263 green (engines, media and relay skipped by the path filter), merged as `8b5ef6e`; **Vercel's production deploy of `8b5ef6e` succeeded** (20:08:57Z pending, 20:09:28Z success); main's ffmpeg run green; repo private. `/v1/config`'s `sig` (`LhZr6T3…`) is checked live at item 4, with the domain. `lablo-config-1.seed` may now leave the PC (the USB copies stay): told Omar.
           - **The Cache Rule: done by Omar in leg 427's tab (~22:40 Cairo).** "media test files": `http.host eq "media.lablo.net" and starts_with(http.request.uri.path, "/test/")`, eligible for cache, Edge TTL "Ignore cache-control header and use this TTL" 1 day, cache key "Ignore query string" (deception armor off), no Browser TTL setting.
             - **Checked with GETs:** the speed file `?t=g2` MISS then `?t=g3` HIT (25,000,000 bytes, `access-control-allow-origin: *`); the playlist MISS then HIT. A HEAD (`curl -sI`) always says `DYNAMIC` on this host, so web.md's check now uses GETs.
             - **Found:** the edge sends `cache-control: max-age=14400` (the zone's default browser lifetime) instead of the file's `no-store`, because the Edge TTL override drops it. config.md wants no browser lifetime for the speed file (the TV adds `?t=`, so a kept copy is never used, only stored). **The fix is his click:** the rule's Browser TTL → "Bypass cache" (web.md says so now). Asked in the tab, optional; the next leg checks the header (`cache-control` without `max-age=14400`) and, if it is unchanged, leaves it as a reminder in the handover.
         - **Omar's answers in leg 427's tab (2026-12-09 ~22:45 Cairo):** "Pseudo IPv4" **Off** on lablo.net (his Network page screenshot) and the US$10 budget alert **"set"**. So item 5, the relay's deploy, goes ahead without his further word (his "do both", 20:35): needs-you only if Workers Free refuses the `ratelimits` binding (or wrangler's login can't make the custom domain).
         - **Item 5 for the next leg** (relay.md 194-209): `apps/relay/wrangler.json` gets `"routes": [{ "pattern": "relay.lablo.net", "custom_domain": true }]` and `"workers_dev": false` (check the tests that read it: grep `wrangler.json` in apps/relay/test and test/); PR, CI (the relay job runs), merge; then from `apps/relay` on the merged tree: `wrangler secret put LABLO_RELAY_ADDRESS_KEY` with the value from production.env through stdin (never printed), `wrangler deploy`; then `GET https://relay.lablo.net/v1/health` and one room end to end, and what of "Still to check on Cloudflare" fits. Vercel's `LABLO_RELAY_ORIGIN` is already `https://relay.lablo.net`, so no web redeploy. Workers Free (decision 18), not the Paid plan relay.md names.
          - **Item 5 done, leg 428 (2026-12-09 ~22:45-23:30 Cairo), on his "do both" plus "set":**
            - **The route:** PR #425 (`3efd954`: `wrangler.json`'s custom domain `relay.lablo.net` and `"workers_dev": false`, pinned in `config.test.ts` with `wrangler.e2e.json` pinned free of both), CI run 48402161292 green (relay, engines, web and code jobs ran), merged as `cbaab20`. Vercel's production deploy of `cbaab20` succeeded (21:09:48Z pending, 21:10:28Z success); main's ffmpeg run green; repo private.
            - **The namespace ids:** the account had no Worker before (the API's script list was empty), so 7701 and 7702 are unique.
            - **The deploy** (`wrangler deploy` from apps/relay on `cbaab20`, Workers Free): uploaded `lablo-relay` with the three Durable Objects and both `ratelimits` bindings, trigger `relay.lablo.net (custom domain)`, version `03b43f12-2525-4e00-a3c8-ad384c162428`. Free took the bindings; wrangler's OAuth login made the custom domain (it resolves to Cloudflare's addresses, IPv4 and IPv6).
            - **The secret:** `LABLO_RELAY_ADDRESS_KEY` from production.env through stdin (shape checked first: 44 characters, base64 of 32 bytes; never printed); `wrangler secret list` names it.
            - **Live, from this PC (IPv4, colo MXP):** `GET /v1/health` 200 `{"ok":true}` with `Cache-Control: no-store` and `Access-Control-Allow-Origin: *`; elsewhere 404; a join without the upgrade 426. **One room end to end:** open 201 (exp 12.00 h ahead); the TV's `state` (`peer:false`), the phone's (`peer:true`) and the TV's second; 64 random bytes TV → phone and 65,536 phone → TV, the same bytes; `ping` → `pong` in 248 ms, reaching nobody; 65,537 bytes closed the phone with 1009 "too big"; the TV's close 1000.
            - **A client can't set its own `cf-connecting-ip`:** Cloudflare's edge refuses any request carrying it, with 403 `error code: 1000` (text/plain, `Server: cloudflare`), before the Worker runs. A client's `x-forwarded-for` changes nothing (the relay reads only `cf-connecting-ip`).
            - **The cap (step 78y3), exact:** this address held 18 live rooms, then a burst of 40 opens: the 32 that reached 50 live rooms got 201, the 33rd (the 51st room) and every one after got 429 with `Retry-After: 60`, `Cache-Control: no-store`, `Access-Control-Allow-Origin: *`.
            - **Found: the open limit (10 a minute) did not bite from one address.** 15 opens in 20 s, then 32 more in the next 37 s: all 201 (47 in about 75 s) until the cap. Cloudflare's page says why: "Rate limits are approximate and apply separately in each Cloudflare location", "Counts are eventually consistent: each check uses a local count, and updates reach other running instances in the background", and for a strict limit it points to Durable Objects ([rate-limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). **What bounds an address is the cap**, which is a Durable Object and exact: 50 live rooms at once, and a room ends at the earliest 10 min after its open (or after its last socket left), so after the first 50 an address can open about 5 a minute, below the limit's 10. The join limit (60 a minute) is the same kind of binding, so it is loose in the same way; each connection is a request, and Workers Free's daily request limit caps what that costs until Workers Paid. No change made; relay.md says so.
            - **A room's end frees its place:** at the cap, opens got 429 until 23:21:36, then 201 at 23:21:47, about 10 min after the first room's sockets left (~23:11:38).
            - **An idle socket lives at least 10 min:** a seated socket with no traffic at all for 10 min (its peer pinging every 30 s, 20 pongs) was still open, and a frame reached it after.
            - **The replacement's 4001, as locally:** to a socket that had pinged, close frame 257/752 ms and close event 501/959 ms (two runs); to one that never pinged, frame 1.4 s, close event 11.7 s (hibernation). A seat keeps its first key for the room's life (another key: 4409, live).
            - **Left in relay.md's "Still to check":** an idle socket past 10 min, the room's 4000 at 12 h, the load run against the deployed relay, the billing page after a day, and the spending limit's pages (at Workers Paid).
            - **The speed file** still answers `Cache-Control: max-age=14400` (GET `?t=` HIT, 23:0x): Omar's optional Browser TTL → "Bypass cache" stays a reminder.
            - The script: `artifacts/428-tools/live-relay.mjs` (gitignored; `node <it> https://relay.lablo.net health|room|spoof|replace|idle <min>`). About 65 rooms were opened from Omar's home address in these checks; unjoined ones end 10 min after their open.
      4. **lablo.net on Vercel:** the domain in Vercel, plus DNS-only records in Cloudflare (he adds them in the dashboard, or the `vercel` CLI after his login). Then `/v1/health` and the runbook's checks.
         - **Leg 428's tab (2026-12-10, Omar's "1"):** DNS live: `lablo.net` → 216.198.79.1, 64.29.17.1 (Vercel; no CNAME answer, so an A record or a flattened apex CNAME); `www` a DNS-only CNAME to `fd559a3a43ec189d.vercel-dns-017.com`; Zoho's three MX untouched. **Production answers on www:** `https://www.lablo.net/v1/health` 200 `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`; `/v1/config`'s `sig` equals `config/config.signed.json`'s (`LhZr6T3…`).
         - **Wrong way round:** Vercel had made `www` primary, so `https://lablo.net/*` answers 308 → `www` (an OPTIONS preflight too, which a browser can't follow). The TV builds call `https://lablo.net` (`tv-defines.config.ts`'s `PRODUCTION_API_BASE`), so `lablo.net` must be the Production domain and `www` redirect to it. Asked Omar to swap them in Vercel's Domains page.
         - **Item 4 done (Omar's "1", 2026-12-10, leg 428's tab):** `https://lablo.net/v1/health` 200 `{"ok":true,"db":"up","blobs":"up","limiter":"up"}` with no redirect; `/` 200 HTML; `/v1/config` 200, `Access-Control-Allow-Origin: *`, `Cache-Control: private, max-age=300`, its `sig` equal to `config/config.signed.json`'s (`LhZr6T3…`); an OPTIONS preflight to the apex 204. `www.lablo.net` also answers 200 itself (not a redirect to the apex): harmless, Omar may set "Redirect to lablo.net" on it later. **Next leg: item 6, the live checks** (web.md "The order" 6, step 87's mail checks, one cron run).
      5. **The relay:** `wrangler secret put LABLO_RELAY_ADDRESS_KEY` (from his file through stdin), the custom domain `relay.lablo.net`, then `wrangler deploy` with his OK. **Done, leg 428** (above, under item 3's last bullet): deployed on Workers Free and checked live.
      6. **The live checks:** the runbook's, step 87's mail checks and one cron run.
         - **Leg 429 (2026-12-10), everything that needs no payment and no TV: all green.**
           - **`/p`'s CSP:** `curl -sI https://lablo.net/p` 200; `connect-src 'self' https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, the id equal to vercel.env's (checked inside the command, never printed).
           - **The cron by hand:** `GET /v1/cron/daily` with `CRON_SECRET` 200, `no-store`, every count 0 (`codeMails`, `reminders`, `mailsToday: null`, each sweep's); a wrong bearer 401. Served from `fra1`.
           - **The mail wiring on Vercel:** `POST /v1/buyer/stop?t=not-a-token` 404 `not_found`, not 503, so `mailSetup()` found `RESEND_API_KEY`, `LABLO_MAIL_FROM`, `LABLO_MAIL_SECRET` and `LABLO_SITE_ORIGIN` valid. `/buy` answers 404 because the sale is off (`LABLO_WEB_PRICES` unset): expected.
           - **One real mail through Resend, no payment:** `POST /v1/subscribe {"email":"info@lablo.net","lang":"en"}` at 02:07:45 UTC answered 202 in 0.6 s. The route awaits the send and the Resend sender throws on a refusal (503), so Resend took it. It wrote one unconfirmed `Subscriber` row, deleted 48 h after if not confirmed. Subject "Confirm your Lablo email updates", with `List-Unsubscribe` and `List-Unsubscribe-Post`. **Arrival in info@lablo.net is Omar's to confirm.** The Resend key is send-only (`GET /emails` 401 `restricted_api_key`), so a leg can't read delivery status.
           - **The sending domain's DNS:** `resend._domainkey.mail.lablo.net` TXT holds the DKIM key; `send.mail.lablo.net` → `send.forge.rmta.net` (SPF `v=spf1 ip4:… ~all`, MX `feedback.forge.rmta.net`); `_dmarc.lablo.net` `v=DMARC1; p=none` (covers `mail.` too); the apex's Zoho SPF and MX untouched.
           - **The contract against the real R2 and Upstash** (web.md 383-388, from this PC, names from vercel.env): `vitest run apps/web/test/contract.test.ts` 28/28 in 13 s, neither real suite skipped. It settles the runbook's question: **R2 refuses a presigned PUT of another length** than the signed `content-length`, as versitygw does.
           - **The pairing bucket's CORS, preflights:** a `PUT` from `https://lablo.net` 204 (`Access-Control-Allow-Origin: https://lablo.net`, `Allow-Methods: PUT`); from `https://example.com` 403; a `GET` from `Origin: null` 204 with `*`.
         - **Left, each waiting on something outside a leg:**
           - **Omar's inbox:** did "Confirm your Lablo email updates" reach info@lablo.net (inbox or spam)? Optionally press its stop link, or the mail app's own "Unsubscribe" (the one-click POST): that deletes the row. Pressing confirm leaves info@lablo.net on the updates list until stopped.
           - **Vercel's Cron Jobs page** lists `/v1/cron/daily` at 06:00 UTC (no Vercel login on this PC).
           - **With Paymentwall live:** a real code mail after a test payment (and a gift's), a 30-day reminder, a lost-code mail, a stop link from a real mail client, the one mail-tester score on a code mail, and one order's `success_url` origin.
           - **With a TV:** a phone sending an M3U to a TV (the PUT's CORS is checked above), and "Get reminders by email" on a TV with a Lablo code.
             - **Leg 430 (2026-12-10, the LG): the phone's M3U passed** (results.md "From the LG TV (2026-12-10, leg 430): production"). The store build of `cbaab20` installed in place, its config `fresh` from `https://lablo.net`. The TV's QR (`https://lablo.net/p#c=…&k=…`) opened by Chromium on this PC as the phone: upload URL, the PUT to R2, the payload; the phone read "ok" 5.2 s after Send, and the TV kept "Phone test" (12 channels, 6 films, 7 series) as an `m3u-file` source. The phone remote over `relay.lablo.net` passed too (press → the TV's focus median 91 ms; one 17 s gap, under 79f's note). **Left with a TV:** "Get reminders by email", which needs a Lablo code, so Paymentwall.
         - **Omar's answer in leg 429's tab (2026-12-10, "1"):** the confirmation mail reached info@lablo.net's **inbox**, and Vercel's Cron Jobs page lists `/v1/cron/daily` at 06:00 UTC. **"vercel done":** `https://www.lablo.net/v1/health` now answers 308 → `https://lablo.net/v1/health` (checked); the apex still 200. The Cache Rule's Browser TTL → "Bypass cache": he asked for the clicks (before it, `speed-25mb.bin?t=101` answered `Cache-Control: max-age=14400`, `HIT`).
         - **Browser TTL "Bypass cache" set by Omar ("set", leg 429's tab):** `speed-25mb.bin?t=201` and `?t=202` now answer `Cache-Control: no-store` and still `cf-cache-status: HIT` (25,000,000 bytes); with an `Origin` header, `access-control-allow-origin: *`; `pattern.m3u8` `no-store`, `HIT` too. **Step 34 is done except what waits for Paymentwall or a TV** (the list above).
    - **At the first paid sale** (when `LABLO_WEB_PRICES` is set or a store's lock goes on), remind him: Vercel Pro, Workers Paid with the spend limits, and Neon Launch if needed. **Changed for Workers Paid (Omar, 2026-12-16, leg 669): "after publishing to stores"**, so remind him when a store has published the app (step 47), not at the first sale. Neon Launch stays before the beta (leg 658).

### Phase 9: Personalization
- [x] 35. **Favourites and groups.** PR #150), 35b (PR #151, PR #152) and 35d (PR #153. Detail: docs/relay-archive.md, "Step 35".
- [x] 35a. **The data side** PR #150. Detail: docs/relay-archive.md, "Step 35a".
- [x] 35b. **[needs Omar] The size pass.** PR #151. Detail: docs/relay-archive.md, "Step 35b".
- [x] 35c. **The lists in the live screen** PR #152. Commits: `87ebcbe`. Detail: docs/relay-archive.md, "Step 35c".
- [x] 35d. **Settings › "Channel groups"** PR #153. Commits: `4adad53`. Detail: docs/relay-archive.md, "Step 35d".
- [x] 35e. **Settings loaded on first open** PR #154. Commits: `4035b0f`. Detail: docs/relay-archive.md, "Step 35e".
- [x] 36. **Channel management.** PRs #155–#159. Detail: docs/relay-archive.md, "Step 36".
- [x] 36a. **The data side** PR #155, 36a2 in PR #156. Detail: docs/relay-archive.md, "Step 36a".
- [x] 36a1. **The profile's changed channels, their edits and re-match; core's `cleanName`.** PR #155. Commits: `3f97a7c`. Detail: docs/relay-archive.md, "Step 36a1".
- [x] 36a2. **The query worker's view** PR #156. Commits: `7d86801`. Detail: docs/relay-archive.md, "Step 36a2".
- [x] 36b. **The live screen** PR #157. Commits: `dc5194f`. Detail: docs/relay-archive.md, "Step 36b".
- [x] 36c. **The editing screens** PR #158. Commits: `71f3f9f`, `7ee5864`. Detail: docs/relay-archive.md, "Step 36c".
- [x] 36d. **Multiple sources merged:** PR #159. Commits: `1ab5ef6`. Detail: docs/relay-archive.md, "Step 36d".
- [x] 37. **M3U→Xtream and radio.** PR #160, PR #161. Commits: `2d58ea7`, `7c46ff3`. Detail: docs/relay-archive.md, "Step 37".
- [x] 37a. **The upgrade at add:** PR #160. Commits: `2d58ea7`. Detail: docs/relay-archive.md, "Step 37a".
- [x] 37b. **Radio:** PR #161. Commits: `7c46ff3`. Detail: docs/relay-archive.md, "Step 37b".
- [x] 38. **Parental and settings.** PRs #162–#169. Detail: docs/relay-archive.md, "Step 38".
- [x] 38a. **The gate:** PR #162. Commits: `69d100a`, `8b1f3d1`. Detail: docs/relay-archive.md, "Step 38a".
- [x] 38b. **Unlocking:** PR #162. Commits: `69d100a`, `bda3eca`. Detail: docs/relay-archive.md, "Step 38b".
- [x] 38c. **Settings › "Parental control"** PR #163, 38c2 PR #164, PR #165, 38c4 PR #166. Detail: docs/relay-archive.md, "Step 38c".
- [x] 38d. **The complete settings screen** PR #167, 38d2 PR #168, PR #169. Detail: docs/relay-archive.md, "Step 38d".
- [x] 39. **Comfort features** PR #170, 39b PR #172, PR #173, 39d PR #174. Detail: docs/relay-archive.md, "Step 39".
- [x] 39a. **"Clock while watching" and the Guide key:** PR #170. Commits: `4ac5201`. Detail: docs/relay-archive.md, "Step 39a".
- [x] 39b. **The colour keys** PR #172. Commits: `ddaa00b`. Detail: docs/relay-archive.md, "Step 39b".
- [x] 39c. **"Still watching?" and the sleep timer** PR #173. Commits: `8880cf5`. Detail: docs/relay-archive.md, "Step 39c".
- [x] 39d. **"Fast start / Stable"** PR #174, PR #171. Commits: `2868c35`. Detail: docs/relay-archive.md, "Step 39d".
- [x] 39s. **Ticked 2026-11-28 (phase 2 planning): every sub-step is done.** Done; details: [docs/relay-archive/phase-9-personalization.md](docs/relay-archive/phase-9-personalization.md).
- [x] 40. **Ticked 2026-11-28 (phase 2 planning): every sub-step is done.** Done; details: [docs/relay-archive/phase-9-personalization.md](docs/relay-archive/phase-9-personalization.md).
### Phase 10: Hardening and release
- [ ] 41. **[needs TV] Performance.** **Rewritten 2026-11-28 (phase 2, Samsung 2020 and up, ADR-015):** a performance and memory pass against the S6 thresholds on the oldest supported sets. That is Omar's 2020 Samsung (UA32T5300AUXEG, Tizen 5.5, Chromium 69) and the LG, with the phase 2 build (all features in).
  - **Samsung, 2026-12-12 (a side session on a 55" 2022 set, Tizen 6.5, Chromium 85; results.md "From a second Samsung TV"):** cold start to the last channel's first frame about 5.7 s without the inspector (5.6–6.0 s; 8.6 s on the first launch after an update), of which about 2.8 s is AVPlay's own open and prepare. **Omar dropped S6's 3 s limit for Samsung and accepted 5.7 s with no code change** (ADR-015's amendment of that day). Still open on the Samsung: 25d's list on AVPlay (the archive's position from 0, RIGHT in an HLS archive, the end card); search's first query was accepted by Omar on 2026-12-12 (below).
  - **The Samsung at scale, 2026-12-12 19:51–20:10** (the 55" set, the side session's subagent; results.md "From a second Samsung TV", "The scale run"; kit in `D:/tmp/lablo-mama/artifacts/scale-kit/`): the catalog refresh 80.1 s (≤ 90, pass); keys during the ingest median 8 ms, max 50 (pass); the 150 MB guide 217.2 s from the request's start (≤ 240, pass); storage 53.1 MB of 263; JS heaps after GC 10.61 MB; the guide's 20 LEFT presses on 757's row max 33 ms (pass), held LEFT at 20 a second max 175 ms. **Two open results:** (1) **search's first query fails again**: `lablo` 289, 265, 281 ms after fresh launches (limit 200; the 2020 set 305 ms), and `sport` once 236 ms; the others 45–148 ms. (2) **Cold start to the last channel at scale: median 7.09 s** (6.72–7.23), about 1.4 s over the 5.7 s Omar accepted with the small catalog: the resume moves from ~2.4 s (before the first paint) to ~3.8 s (after it), `resumeCheck` waiting for the big catalogs (memory `iptv-lockstate-waits-catalogs.md`). **Both closed by Omar, 2026-12-12 ~20:30 (inbox, leg 500: "2 1 / 3 a / the remaining is accepted"):** (2) the cold start at scale, **7.1 s, is accepted** for big playlists too, no start-time code change; (1) **search's first query on Samsung (265–289 ms; the 2020 set 305 ms) is accepted** (S6's 200 ms limit stays for the LG). The still-unrun TV items (the 2 h and 8 h soaks, 80i, Checkout on a TV) were not part of the question and stay open as they are.
  - Since ADR-015 no `low` tier by year remains. **Decided in step 60 (ADR-015): no memory signal.** The 32" Samsung reports `deviceMemory` 1 and passed every tier-gated S6 check in `full`, and an unknown year and engine now give `full`. A lighter tier comes back only if this step measures a TV failing a tier-gated check (the guide's window, the duty cycle, posters, motion).
  - Measure cold start to the last channel with the phase 2 main.js, the licence check off the start path, and the alert host and extras worker idle.
    - **From step 86b (leg 401):** `pnpm tv marks` now lists `lablo:start-paint` (the start's first frame) too. On the desktop the resumed stream's request waits for the live screen's catalog reads (about 45 ms after `lablo:live-ready`), and the extras worker (with "Remind me of all"'s scan), the helpers' listener and the licence worker start in that wait. Time the first frame on the Samsung with a followed text on "Remind me of all" and without one. If the first frame comes later with it, make those three wait for the resumed channel's first frame, with a cap.
  - From step 25c (architecture.md §4, "Built in step 25c"): the guide's two days back with archive marks, each press within 150 ms over channels with catch-up; the marks drawn; holding LEFT across a day; two past days of a large guide with catch-up channels within the tier's memory.
  - From step 25d (architecture.md §1.2, "Built in step 25d"), on each TV: a catch-up's position (an HLS archive's and a TS timeshift's media time must start at 0 at the URL's start, or "Aired at" is off); RIGHT inside an HLS archive (AVPlay `seekTo`, webOS's `<video>`); a seek by URL's reconnect time; the remote's PLAY and PAUSE keys (webOS maps both to one toggle); a programme's end card from a real archive.
  - **The LG half (leg 411, 2026-12-08): pass.** Store build 1.1.0 of `1c59297` (main's TV code) on Omar's OLED55A1PVA, the mock at 192.168.1.x (results.md "From the LG TV (2026-12-08, leg 411)"). The Samsung half stays open.
    - **Cold start to the last channel** (6 launches, `ares-launch --close` then launch): `lablo:start-paint` median 906 ms (843–991), `lablo:live-ready` 1012–1113 ms, `lablo:resume-frame` (the channel's first frame) median 2.30 s (2.06–2.46): within S6's 3 s. The first launch after the update (no code cache): 1393 ms and 2.04 s.
    - **The guide two days back:** 58 LEFT presses on channel 1 (101, seven days of archive) to Sun 6 Dec 12:00 (58.6 h back): each press drew its first change in a median 13 ms, p90 19, max 53 (limit 150); the details settle about 208 ms after the key. Archive marks drawn on both catch-up channels. Not run: holding LEFT, and a large guide (the mock's catalog has 4 channels here).
    - **25d on webOS:** the archive from the guide (`/timeshift/…/60/2026-12-06:10-00/101.ts`, the panel's UTC) played 0.86 s after Watch; "Aired at 12:00" at 0:20, then 12:55 after FF ×11 (one request, `/5/…:10-55`) and 12:59 after RIGHT ×4 (`/1/…:10-59`). **The end card from a real archive:** at 59:59 the `<video>` paused and "The programme has ended · Watch live · Back to the guide" took the focus; "Watch live" played live 0.84 s after OK. PLAY/PAUSE, RW, Start over and RIGHT in an HLS archive passed in legs 200 and 219.
  - **The LG's rest (leg 424, 2026-12-09): pass, so the LG half of 41 is done.** Store build 1.1.0 of `4b2f7b1` installed in place (results.md "From the LG TV (2026-12-09, leg 424)"; scripts in `artifacts/424-tools/`). The Samsung half stays open.
    - **Holding LEFT across a day:** a held key as the remote sends it (`rawKeyDown`, `autoRepeat` keydowns on a timer, `keyUp`; `hold.mjs`) on channel 1: LEFT at 20 a second, 60 keys from now across midnight (37.8 h back): each key's move drawn in a median 25 ms, max 115, frames max 133 ms; LEFT at 10 a second, 100 keys across three midnights: every key one cell, max 60 ms; RIGHT at 20 a second, 160 keys: max 80 ms. No key lost.
    - **A large guide (S6 at scale on the LG, results.md's table row):** the 200k scale catalog and the 150 MB XMLTV moved 38 days to cover today. The catalog's refresh 31 s (Samsung 69.7 s, limit 90), the guide 201 s from the request's start (165 s from the response's end, corrected 2026-12-12; Samsung 202.8 s, limit 4 min), **cold start to the last channel's first frame median 2.74 s (2.65–2.89, limit 3 s; the Samsung failed at 4.2 s)**, storage 38.6 MB of 433, the JS heaps after GC 9.4 MB (page 2.5, workers 6.45 + 0.49). Two days back on a catch-up row (channel 757, five days): each press's first frame median 16 ms, max 27; holding LEFT there at 20 a second while the guide read the next day: max 133 ms. The small catalog was put back afterwards.
- [ ] 42. **[needs TV] Resilience.** 8 h soaks, network-drop tests, update-in-place data survival on both platforms.
  - **Watch for (leg 219, the LG):** Lablo's page started again once (`performance.navigation.type` 0) right after OK on the radio channel's row, and came back in the player on that channel (results.md "From the LG TV (2026-11-30, leg 219)"). Not repeated on the same steps; the soaks should log `performance.timing.navigationStart` to catch it.
  - 2026-11-26 (`iptv-b6`): **update in place passed on the Samsung** (profile, sources and catalog kept). Still to do: the 8 h soak (Samsung and LG), network drops, the LG's update in place.
  - **The Samsung's own Wi-Fi cut (2026-12-12, the 55" Tizen 6.5 set, Omar at the TV; results.md "From a second Samsung TV"):** 33 s off under live channel 6: the buffer held 10 s, "Reconnecting…" at +14 s, the ladder gave up at +22 s with the `NET-OFFLINE` card. The network came back at +33 s and **the card stayed up for 90 s more: nothing retries by itself** → step 42a. Retry played again about 2 s after the key. Update in place passed on Tizen 6.5 too.
  - [x] 42a. **Retry by itself when the network comes back** Done; details: [docs/relay-archive/step-42-finished-parts.md](docs/relay-archive/step-42-finished-parts.md).
  - [x] 42b. **A gone channel is asked for again and again** Done; details: [docs/relay-archive/step-42-finished-parts.md](docs/relay-archive/step-42-finished-parts.md).
  - **The LG (leg 411, 2026-12-08):**
    - **Update in place: pass.** 0.1.0 (`e385b69`, leg 395) → 1.1.0 (`1c59297`) with `pnpm device install webos tv`: the profile (current + 3 snapshots, the same hash), `kv` (13 rows), the source's meta and `localStorage` kept; only the catalog (gen 5 → 6) and the guide refreshed from the mock.
    - **Network drop: pass.** The provider (the mock) gone for 34 s under live `101.ts`: the buffer ran out 6 s later, "Reconnecting…", the ladder tried `.ts`, `.m3u8`, `.ts`; the picture came back 0.2 s after the mock answered. The TV's own network can't be cut from the PC (Dev Mode can't change settings): that part stays open.
    - **Soak, 60 min (live `101.ts`, 22:42–23:42): pass.** Played throughout; `navigationStart` the same before and after (no page restart); the heap after a forced GC 2.22 MB before, 2.25 MB after (CDP `getHeapUsage`). 13 stalls, 9.2–9.6 s each, none over 10 s, no reconnect: all from the mock (next bullet). The 8 h soak stays open (on a fixed mock, and the Samsung's).
    - **Found by the soak: the mock's live TS runs 3.2% slow on this PC.** A soak on a healthy mock showed a 9.2–9.4 s `waiting` → `playing` every ~5 min (first at 100 s of play; no reconnect, the app's ladder untouched; leg 217's "9 s buffering 100–130 s after open" was this). `pnpm mock --port 8081` measured: 120.06 s of wall time brought 122.2 s of video, where real time plus the 6 s burst is 126 s. Cause: `FileMedia.liveTs` (`apps/mock-provider/src/file-media.ts:128-145`) pushes one chunk per `setInterval` tick (300 ms) with no clock correction, and Windows timers fire late; the TV's 6 s lead drains, then webOS rebuffers about 9 s at a 1x inflow. **Before the next soak (either TV):** pace from the clock (send the chunks due since the stream's start each tick; `PlaceholderMedia`'s `liveIntervalMs` loop in `media.ts` too), with a unit test on a fake clock whose ticks come late; then soak again. Not a Lablo fault.
    - **Fixed in leg 420 (2026-12-09, `0dd14f4`, PR #418):** `livePacer` (`apps/mock-provider/src/media.ts`) paces both `FileMedia.liveTs` and `PlaceholderMedia`'s live loop from a monotonic clock (`performance.now`; `paceClock` in tests): each tick sends the chunks due since the burst, and catches up at most 6 s (a longer stall drops the rest of its lag). Two unit tests in `file-media.test.ts` with ticks 30% late and a minute's stall failed on the old code (7.5 segments instead of 9+, 101 chunks instead of 131); 7 mutants killed. Real timers on this PC over 120 s: new -0.24% (within one chunk), old -2.30%. **Still open:** the 8 h soak on the fixed mock (LG, then the Samsung), holding LEFT and a large guide (41), the TV's own network cut. The LG didn't answer at 05:02 (no TV on 192.168.1.0/24). It answered at about 13:55 (leg 422) but was gone again by 14:39 (leg 423: `ares-device` timed out, two scans of 192.168.1.0/24 found no TV), so these stay open.
    - **Leg 424 (2026-12-09, results.md "From the LG TV (2026-12-09, leg 424)"):** store build 1.1.0 of `4b2f7b1` installed in place. **A soak on the fixed mock: 38 min of live `101.ts`, no stall at all** (not one `waiting` event; the video's clock in step with the wall; the old mock stalled 9 s every ~5 min), no page restart, the heaps after GC flat (the page 2.31 → 2.37 MB, the workers 0.70 and 0.49 MB). Claude Code's low-memory reaper stopped the soak's background jobs at minute 12; they were not started again, the TV played on and the recorder was read in the foreground at the end. **The TV's own network cut: not doable unattended** (a cut made on the TV also cuts the only link to it). **Still open on the LG: the 8 h soak**, and the network cut with someone at the TV; the Samsung's half as before.
    - **Leg 434 (2026-12-10): the 8 h soak started at 09:55:45 Cairo** on the store build of `cbaab20` that leg 430 installed (not reinstalled), after Omar's guided session woke the TV (Wake-on-LAN, his word). Lablo opened on its last channel, live `101.ts` from the fixed mock, muted; `evrec.js` from 09:55:5x. **Baseline (09:56):** `navigationStart` 1796889345213; heaps after GC: the page 1.99 MB, the workers 0.69 and 0.47 MB (3.15 MB in all).
      - **Its processes run outside the Claude sessions** (started with `Win32_Process.Create` through `artifacts/434-tools/detach.ps1`, so a leg's end or a TaskStop can't stop them): the mock on 0.0.0.0:8080 (`430-tools/mock.sh`, its log `434-tools/mock.log`, µs stamps); `ares-inspect` on 9998 (`434-tools/inspect.sh`); the reader `434-tools/soak-loop.sh`, 8 chunks of 60 min, each appending to **`artifacts/434-tools/readings.log`**: whether `ares-device` answers, `430-tools/soakread.js` (`navigationStart`, the media-event counts, the video's clock against the wall, the last events) and `424-tools/heaps.mjs`. Its MSYS pid is in `434-tools/soak-loop.pid`; the Windows pids are listed by `Get-CimInstance Win32_Process` with `434-tools` or `430-tools/mock.sh` in the command line.
      - **Each leg while it runs:** read `readings.log` first, write each new chunk here, and keep the guards (line 41's bullet: no local e2e, no TV rebuild, one heavy command at a time). The last chunk is due at about 17:56. **At the end:** stop those processes by their pids (mock, inspector, reader), close Lablo on the TV, and write the result.
      - **Chunk 1 of 8 (10:56, leg 436): pass.** The TV answers; `navigationStart` 1796889345213 (the same); one stall of 5 s (`waiting` 10:45:10, `playing` 10:45:15, during leg 436's mutation builds on the PC); heaps flat: the page 2.02 MB (1.99 at the start), the workers 0.47 and 0.69 MB.
      - **Chunk 2 of 8 (11:56, leg 438): `tv: SILENT`.** The inspector port 9998 refused the connection (no page or heap reading), and the TV answered no ping at 192.168.1.x at 11:58: most likely the LG's own standby. The loop and the mock still run; chunk 3 (about 12:56) says whether it is back.
      - **Leg 439 (12:29):** still no ping. The inspector tunnel is gone too: `434-tools/inspect.log` ends with `ares-inspect ERR! … ECONNRESET` and "the tunnel is closed", and no `inspect.sh` process runs. So port 9998 stays refused even if the TV returns: no heap readings. The page reading (`pnpm tv eval`) opens its own inspector, so it can still show `navigationStart`.
      - **Chunk 3 of 8 (12:56, leg 440): `tv: SILENT`**, the page and heap readings refused as in chunk 2; no ping at 13:14 either. Chunk 4 (about 13:56) decides: if it is silent too, stop the soak as leg 439's handover says (the pids, `taskkill //T //F`, close Lablo if the TV answers) and write the soak as lost at hour 1 to the TV's standby, step 42 still open.
      - **Chunk 4 of 8 (13:57, leg 441): `tv: SILENT`, so leg 441 stopped the soak at 13:58.**
        - Stopped with `taskkill /T /F`: the reader (`soak-loop.sh`, 4512 and its children) and the mock (`mock.sh` 35168 and its node on 8080, 7624). Nothing of `434-tools` or `430-tools` still runs, and port 8080 is free.
        - The TV answered no ping, so Lablo could not be closed. It stays open on the TV until the TV wakes.
        - **Result: the 8 h soak was lost at hour 1 to the LG's own standby.** It played 1 h with one 5 s stall and flat heaps (chunk 1); the TV went silent between 10:56 and 11:56. **Step 42's 8 h soak stays open.** It needs a TV that stays awake (the LG's standby settings can't be changed from Dev Mode).
- [x] 43. **Accessibility.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 44. **Store documents.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 45. **Release engineering.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [ ] 46. **[needs Omar] Beta.** Native Arabic review and a closed beta (10–30 users in GCC + North America).
  - **Phase 2 (2026-11-28):**
    - The beta runs the phase 2 build.
    - Each tester gets a free lifetime licence: a voucher from step 71d's CLI.
    - The kit (`docs/store/beta.md`) adds three checks: the trial countdown, the lock with a short trial set by voucher, and purchase in each store's sandbox.
    - It also adds native reviews of French (Canada) and Spanish (US).
    - Testers' TVs are 2020 and newer on both brands.
- [ ] 47. **[needs Omar] Store submissions.** LG (US, AE, SA, KW, QA, BH, OM) and Samsung US. Samsung GCC/Canada follow once the Partner contract is signed.
  - LG: webOS 5.0 and newer (ADR-012); Samsung: **Tizen 5.5 (2020) and newer** (ADR-015, 2026-11-28; was Tizen 4.0).
  - **Once a store has published the app:** remind Omar of Cloudflare Workers Paid, US$5 a month (his answer of 2026-12-16; the clicks are in `omar-checklist.md` §2), then raise what one home may use of the phone remote in a day.
  - **Phase 2 (2026-11-28):**
    - **The listings describe a paid app:** a 6-week trial, then a 1-year pass or lifetime, 5 TVs (step 85).
    - **Each store's lock is switched on in the signed config only after that store has approved payments.**
    - **Samsung Checkout most likely needs Partner status** (docs/PLAN-2.md §4). Until the Samsung Gulf contract is signed, Samsung US may ship with the lock off.
    - **Reviewers get** a voucher, a test card and test buyers (Samsung), and the Paymentwall test route (LG).

**Work that needs no TV** (Omar 2026-11-25, in leg 163's tab: "Proceed to what doesn't need the tv now"). Legs take these in order while the TVs are busy; the TV parts stay in 39s7, 41, 42.
- [x] 48. **Leftovers of 43 and 45.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 49. **39s7 prep: the held-socket probe in the lab (no TV).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 50. **Small fixes from the handover list (no TV).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 51. **Keyboard polish (no TV).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 52. **46 prep: the beta kit (docs only).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).

**No-TV fixes, round 2** (Omar 2026-11-26, in leg 165's tab: "1", adding these as steps 53+ and going on; the list came from the handovers' "later fixes").
- [x] 53. **The `epg-declared-300mb` CI flake.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 54. **Media job only when media code changes.** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 55. **Done in leg 167: PR #200 merged as `eb47dde`** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 56. **Done in leg 167: PR #200 merged as `eb47dde`** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 57. **CI on a private repo: the throttled job on 2-vCPU runners, before the next merge** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 58. **Fixes from the first LG session (leg 168, Omar's LG OLED55A1PVA, webOS 6, firmware 03.60.96).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).
- [x] 59. **Merged in PR #204 as `daa8d58` (leg 172); the LG's 2 h soak under `live-outages-hls-404` and with both containers working waits for the TV (step 21).** Done; details: [docs/relay-archive/phase-10-hardening-and-release.md](docs/relay-archive/phase-10-hardening-and-release.md).

### Phase 11: phase 2's enabling work (docs/PLAN-2.md §6.0)
**Standard done, for every step in phases 11–19.** Each step's "Done when" says "standard done" plus its own items.
- **Before building:** refine against the files the step names, and write into the step what that changed.
- **Tests:**
  - failing tests first, then the change;
  - unit tests;
  - mutation of new logic, with the hand list written before the run.
- **UI:**
  - e2e in en and ar;
  - the text-fit check (`e2e/text-fit.spec.ts`) for every new screen and row, at both text sizes;
  - a "press these keys" list for Omar.
- **Budgets:** main 500 KB, each lazy file 200 KB, each worker 150 KB. The sizes go in the progress row.
- **Data that crosses our server:** sealed on the device, plus a "no plaintext" test over every new row and object (`e2e/no-plaintext.ts`'s pattern).
- **Row or list CSS changes:** run `pnpm verify:engines --self-test` on the oldest engine before CI.
- **Merge:** PR merged on green CI, with a merge commit and the branch kept. The repo is public only while CI runs (memory iptv-repo-public-lablo).
- **`[needs TV]` sub-steps:** run only when the TV answers by itself. Otherwise they go to the handover's "Checks for Omar" and the leg goes on.
  - **No TV checks for now (Omar, 2026-11-30, option C; relayed to leg 220 from leg 219's tab):** skip every TV check (66g, 67e, 68g and 69g's Samsung halves, steps 41/42's TV work) until the build-out steps are done. Don't probe the TVs at a leg's start; the `[needs TV]` items wait in "Checks for Omar".
  - **Loosened (Omar, 2026-12-03, decision 14):** every 5th leg (leg number divisible by 5: 275, 280, ...) runs one automated smoke check on the Samsung 2020 (Tizen 5.5, Chromium 68), only when it answers by itself at its last address (an IP change means skip: resetting Dev Mode's IP needs Omar). Never ask Omar to act and never end a leg needs-you for it; about 20 minutes at most; mute Lablo after launch (memory iptv-tv-autonomous-muted). What it finds becomes RELAY steps. The LG isn't included; the per-step `[needs TV]` items still wait for the end of the build-out.

- [x] 60. **Samsung 2020 and up (ADR-015), and phase 2's bookkeeping.** Done; details: [docs/relay-archive/phase-11-phase-2-s-enabling-work.md](docs/relay-archive/phase-11-phase-2-s-enabling-work.md).
- [x] 61. **Retarget the TV build to Chromium 68.** Done; details: [docs/relay-archive/phase-11-phase-2-s-enabling-work.md](docs/relay-archive/phase-11-phase-2-s-enabling-work.md).
- [x] 62. **Shared pieces for the new features.** Done; details: [docs/relay-archive/phase-11-phase-2-s-enabling-work.md](docs/relay-archive/phase-11-phase-2-s-enabling-work.md).

### Phase 12: small features and the server's production pieces
- [x] 63. **Setup-funnel telemetry (#14).** Done; details: [docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md](docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md).
- [x] 64. **Connection speed test (#11).** Done; details: [docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md](docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md).
- [x] 65. **The server's production adapters.** Done; details: [docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md](docs/relay-archive/phase-12-small-features-and-the-server-s-production-pieces.md).

### Phase 13: player features
- [ ] 66. **Start over, and pause and rewind on live (#2).** 7 legs. docs/PLAN-2.md §6.5.
  - **Refine first against:**
    - `apps/tv/src/player/catchup.ts` (`inArchive` at :80-82, `archiveDays`);
    - `player-state.ts` (seeking at :1005-1079, keys at :1353-1361);
    - `packages/core/src/catchup.ts`;
    - `packages/player/src/controller.ts` (pause at :531-546, `KEEPS_SCREENSAVER_AWAY` at :191);
    - `apps/tv/src/guide/guide-state.ts:534-550`;
    - ADR-010;
    - `apps/mock-provider/src/streams.ts:115-130`;
    - architecture.md's "Built in step 25d".
  - **Refined in leg 183 (before building):**
    - **The lines still point right,** with two drifts: player-state's seeking is now `seekBy`/`applySeek` at :1019-1079, and the mock's archive is `sendArchive` at `streams.ts:102-131`. The guide's OK is `onSelect` at `guide-state.ts:529-553`: a cell on air plays live at once (`options.play`), and only a programme gone by opens the details.
    - **What the mock does today:**
      - any start before now is served (so a programme on air already plays from its start);
      - TS gets the whole asked window, into the future too (`FileMedia.archiveTs` loops segments up to start + duration);
      - an HLS archive lists every segment to start + duration, and the segment route refuses those still in the future. A start ≥ now answers 404.
    - **66a's shape:**
      - **The lag is a fault type, `catchup-lag`,** with `lag_s` (positional, so `?mock_fault=catchup-lag:120`), not a new key at the scenario's root. It is read the way `timezone` is: by the handler, per request. So a scenario rule can give it to one channel, user or path, and the per-test `parseScenario` and mid-test `app.mockState.scenario` patterns work as they are. The step's `catchup_lag_s` is that fault's `lag_s`.
      - **An archive never serves past now − lag** (lag 0 without the fault). TS gets the window up to there; an HLS archive lists the segments up to there and keeps `#EXT-X-ENDLIST`. It is a snapshot of what is recorded, so a played-out archive ends, and 66b decides between playing on and going live.
      - A start at or after now − lag but before now answers **404 "Not in the archive yet"**. A start at or after now keeps "Outside the archive window".
      - `X-Mock-Archive-Duration` stays the asked length (what the URL resolved to, as tests check today). A new **`X-Mock-Archive-End`** (epoch s, exposed to CORS) says where the served part ends.
      - The live HLS segment route doesn't read the lag: live shares it.
      - **Scenario `catchup-lag`:** every archive 120 s behind (a rule with no `match`). A start 0–120 s back is refused, so "now minus one 60 s step" (minute-cut: 60–119 s back) always is. 66f's one minute further back (120–179 s) plays, except exactly on the 120 s boundary. 66f's e2e picks its own `lag_s` where it needs a sure answer, and a bigger one for the second refusal (then live with a message).
      - **Tests:**
        - `faults.test.ts`: the fault's case, parsing (positional; a missing or negative value refused), the shipped list (`catchup-lag` sorts second) and `available` 11 → 12;
        - `streams.test.ts`: the clip at now, without the fault, for every archive form;
        - `test/core-mock.test.ts`, the oracle for 66b: core's URLs for a programme on air, in every M3U mode and Xtream's, against a mock 10 minutes into the slot. They are served to now, or to now − 120 with the fault, and the newest minute is refused under the lag.
    - **What 66b–66f need, found now:**
      - **66b:** `inArchive` accepts a programme with `start < now` on a channel with catch-up (the end may be ahead). `windowOf`'s end stays the programme's end, and the mock clips it. On the archive's end (`ended`), when its served end is within 2 minutes of now, go live (`go(index)`). Otherwise play on from where it stopped (a new URL). `canWatchFromStart` and the guide's `archive: true` details follow `inArchive`, so the details' "From the start" appears for the programme on air too: decide whether that is wanted or whether the guide's own menu (66c) is the one place.
      - **66c, e2e and text-fit:**
        - a new `e2e/live-start-over.spec.ts` in en and ar: "Start over" in the live info bar asks the mock for the programme's start (`X-Mock-Archive-Start`) with the mock at `now: () => Date.now()`, the archive held in the page (memory iptv-mock-provider-gotchas, leg 63) so the player stays "Connecting…";
        - the guide's current cell: OK opens Watch live / Start over on a channel with catch-up (101), and plays at once on one without (104);
        - text-fit: `look('player')` already shows the live info bar on 101, so the new button is in it. The guide's new menu gets its own `look('guide-now-menu')` in the walk's guide step.
      - **66d/66e, e2e and text-fit:**
        - pause and resume need a picture, so the full flow goes in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1`, CI's media job), as 25a's catch-up pause does;
        - the non-media e2e checks the requests: resume after N minutes asks the archive for the pause minute, RW asks now minus a step, FF past now goes live;
        - "N min behind live" and "Go live" are new info-bar text: a `look('player-behind')` after a pause in the walk's player step, in both sizes;
        - the hint when resuming without catch-up gets an e2e line on 104 (no archive).
      - **66f:** the retry ladder is a refused newest minute, then one minute back, then live with a message. Where the lag found per source lives is 66f's refinement: the data layer's per-source facts, beside `panelZone`, are the first candidate. Its e2e runs over scenario `catchup-lag` and a bigger `lag_s`.
  - [x] 66a. **The mock's archive of a programme in progress.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [x] 66b. **Start over in the data and the player.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [x] 66c. **Start over in the UI.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [x] 66d. **Pause on live.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [x] 66e. **Rewind on live, and Go live.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [x] 66f. **Edge cases.** Done; details: [docs/relay-archive/step-66-finished-parts.md](docs/relay-archive/step-66-finished-parts.md).
  - [ ] 66g. **[needs TV]** Start over, pause and rewind on the LG and the Samsung, together with step 41's catch-up list: position from 0, RIGHT in an HLS archive, the PLAY and PAUSE keys.
    - **Done when:** results.md has the rows; any fault becomes a step.
    - **LG half run in leg 200** (results.md "From the LG TV (2026-11-29)": pause, PLAY, RW, RIGHT, Go live, Start over all pass on `.ts`); the Samsung half and an HLS archive remain.
    - **The LG's HLS archive run in leg 219** (results.md "From the LG TV (2026-11-30, leg 219)"): Start over on an HLS-only account (the archive's `.ts` refused by a scenario, so the app took the `.m3u8`), then RIGHT on the seek bar seeked a minute inside it with no new request. Pass. **The Samsung half remains.**
    - **The Samsung half on TS, 2026-12-12** (the 55" Tizen 6.5 set; results.md "From a second Samsung TV"): PAUSE and PLAY, LEFT and RIGHT in the archive, and Start over pass on AVPlay. Left: RIGHT in an HLS archive on AVPlay (whether the archive was TS or HLS wasn't recorded).
- [ ] 67. **Live preview while browsing (#7).** 5 legs. PLAN-2 §6.6.
  - **Refine first against:**
    - `packages/player/src/engine.ts:202` (`setRect`), `controller.ts:658-662` (`setPicture`), `html5-engine.ts:265-278`;
    - `packages/platform-tizen/src/avplay-engine.ts:552-556`;
    - `apps/tv/src/player/stage.ts` and `player.css:9-34`;
    - the Lab's box (`apps/tv/src/lab/lab.css:324-341`, `avplay-player.ts:273`);
    - `live-state.ts`;
    - ADR-004.
  - **Refined in leg 188 (before building):**
    - **The engines already move an open picture.** AVPlay's `setRect` calls `setDisplayRect` at once on an open player and keeps the rect for every later open (`avplay-engine.test.ts`, "moves the picture of an open one"); the `<video>` takes `left`/`top`/`width`/`height` in px on the fixed 1920x1080 stage; `FallbackEngine` gives both engines each call. None of them reopens or reloads. So 67a is the controller's alone, plus a test that the `<video>` moved while playing touches neither `src` nor `load()`.
    - **67a: `PlayerController.setPreview(box | null)`** and a `preview` getter. The box is a place on the 1920x1080 screen. While it is set, the picture mode's own layout is drawn into it (`placeIn` in `picture.ts`): `full` is the box; 4:3's window (`FOUR_THREE`) is the same share of the box, its edges rounded to whole pixels (a 640x360 box: a 480x360 window 80 px in). The mode's fit is unchanged. The controller now keeps the mode shown (`setPicture`), so a mode chosen during a preview (Settings › Player can) and a box set later both place right. `setPreview` calls only `engine.setRect` (another `setDisplayMethod` on an open AVPlay is a needless call), and the same box again calls nothing (a flash risk on the TVs: 67e). The box outlives plays, stops and zaps (the engines keep it), so 67c's OK is `setPreview(null)` with the stream playing on.
    - **67b, decided from the files (leg 188, after 67a; leg 189 builds it):**
      - **The layout** (constants beside `LIVE`, no measuring): a box column at the body's inline end, 640 px wide, 32 px from the list. The list is 1256 px today (1728 - the rail's 440 - 32) and becomes 584. Inside a 584 px row (less the 4 px ring each side and 24 px padding each side) the 88 px number leaves 440 px, so **with the preview on, the rows drop their "Next" column** (`.z-row__next`, 264 px + 24): the now line keeps its time, progress and title. The picture is 640x360 at the column's top, top-aligned with the list (y = 54 + 56 + 24 = 134, or 170 under 39s1's storage line, which moves the body down 36 px); x = 1920 - 96 - 640 = 1184, **mirrored in TS for Arabic** (x = 96): postcss-rtlcss mirrors the CSS, not the rect the controller gets. Under the picture (532 px) the focused channel's name, now and next lines, from the list's now/next (`live.guide`), so "Next" isn't lost. The text-fit walk checks the list and the column at both sizes in en and ar (en-XA too) before the numbers are fixed; Larger text keeps fewer, taller rows (`shownRows`).
      - **The hole:** `html[data-preview='on']` (beside `data-player`, set by a `setPreviewChrome` in `stage.ts`) shows the stage and makes `html` and `body` transparent (AVPlay paints under the whole page on Tizen). The live screen paints its own background except the box: an absolutely placed `.live__hole` (the box's rect, `.live` `position: relative`) with `z-index: -1` and `box-shadow: 0 0 0 1920px var(--color-bg)`. A later sibling's shadow would paint over the header and the list; at -1 it paints under every in-flow part of the screen and above `#app`'s stacking context (`z-index: 1`), and `.live`'s `overflow: hidden` clips the shadow. Check on Chromium 68 (`verify:engines --self-test`) and in 67e. `data-preview` is on only while a preview is meant to show; otherwise the box is a plain panel (`--color-surface`).
      - **Who plays it:** the player (`player-state.ts`), not a new module: it owns the controller's use, `liveRequest`, the config's disable-playback (`refusalNow`) and `tuned`. A `preview(index | null)` beside `playRow` plays the row's `liveRequest` through the same controller with the player screen closed: no screen push, no info bar, no `tuned`, no hold, and `setPreview(box)` before the play. `null` stops it (`controller.stop()`) and drops the box. `start`'s `!open.value` guard is the main path's; the preview's own sequence number drops a late answer the same way. The player opening (OK, 67b: a fresh play is fine until 67c) calls `setPreview(null)` first, so the full screen never shows in the box.
      - **When:** the list's focus rests on a channel row for `PREVIEW_DELAY_MS` (600 ms, the short EPG's wait) on the live screen's own screen (`focus.screen === 'live'`, zone `channels`, status `ready`). A move inside the wait starts nothing (the timer restarts); focus on the rail, the header, or any screen pushed over the live screen (the guide, Settings, a dialog, the PIN pad) stops it; the app's hide follows the controller's own hide.
      - **A failure:** the controller's status reaching `failed` during a preview shows a line in the box (`live.previewFailed`, en and ar), never the full-screen card.
      - **Tests (planned):** live-state (the wait, a move inside it, the zones and screens that stop it, the box in Arabic, the storage line's y), player-state (`preview` plays without the screen, stops, the refusal, a late answer dropped, opening drops the box), e2e in en and ar (the box's `<video>` style equals the rect, `data-preview`, CH moves within the wait open nothing), text-fit for the narrower list and the column.
    - **67c and 67d, from the files:** the debounce is the list's rested focus (`focusChannel`'s 600 ms, when it asks the short EPG); the app has one controller (`appPlayer`) and `play` always awaits the previous `stop()`, so a preview never holds two connections, and a move inside the wait opens nothing. Radio is `hints.audioOnly` (step 37b), locked is the lock state, adult is the channel's flag (67c greps it). A preview isn't `tuned` (the channel the next start plays) until OK; it reports as a play (a real stream start). A preview's failure shows in the box, not the full-screen card; whether a preview runs the whole ladder (60 s) is 67c's call.
  - [x] 67a. **The controller.** A preview rect, separate from the picture mode (the 4:3 box sits inside the preview), changed without reopening the stream. **Done in leg 188** (PR #224 as `214238c`): `PlayerController.setPreview(box | null)` and `preview`; `placeIn` in `picture.ts`; the mode shown is kept; only the rect moves, only for a box that differs.
    - **Done when:** standard done, with the fake engine.
  - [x] 67b. **The live screen.** Done; details: [docs/relay-archive/step-67-finished-parts.md](docs/relay-archive/step-67-finished-parts.md).
  - [x] 67c. **To full screen and back.** Done; details: [docs/relay-archive/step-67-finished-parts.md](docs/relay-archive/step-67-finished-parts.md).
  - [x] 67d. **Tests at scale.** Done; details: [docs/relay-archive/step-67-finished-parts.md](docs/relay-archive/step-67-finished-parts.md).
  - [ ] 67e. **[needs TV]** The box's place and size, black flashes, the 4:3 mode, and moving fast, on both TVs.
    - **Done when:** results.md has the rows and screenshots.
    - **LG half run in leg 200** (results.md "From the LG TV (2026-11-29)": place and size in en/ar and 4:3, moving fast, OK/Back with no reload; flashes by eye can't be seen from the PC); the Samsung half remains.

### Phase 14: the guide's features and the prayer pack
- [x] 68. **Reminders and Follow my team (#4).** 7 legs. PLAN-2 §6.7. **Done:** every part below is (checked in leg 668).
  - **Refine first against:**
    - 62a's alert host and 62b's extras worker;
    - `packages/core/src/epg-guide.ts` (the bucket columns);
    - `packages/core/src/search.ts` (`normalizeName`, AND words);
    - `packages/data/src/profile.ts` (optional fields);
    - `apps/tv/src/guide/` (programme details) and `apps/tv/src/search/`.
  - **Refined in leg 195 (before building):**
    - **A reminder** (`packages/data/src/reminders.ts`; the profile's optional field `reminders`, so no version bump and the version pins stay at 9):
      - `{ key, start, end, title }`: the live channel's ContentKey; the programme's start and end in UTC epoch minutes, as the guide's buckets keep them (`EpgProgramme`); its title, trimmed and cut to `REMINDER_TITLE_MAX` (200) code units without splitting a pair. An empty title is kept: the UI names the channel then.
      - **`end` is added to PLAN's "channel key, start, title":** a reminder is past once its programme has ended (`end` at or before now). So a Lablo opened after the alert's minute, while the programme is on, can still say so (68b1's call).
      - **The channel by its key, never its number:** keys survive a refresh (ADR-009); numbers don't (the provider renumbers, and so can the user, step 36). No re-matching like the favourites': a reminder lives at most the guide's reach (7 days). A key that a refresh dropped leaves the reminder in place; 68b1's alert then has no Watch.
      - **One per programme:** `key` + `start` name it. Adding one that is there with the same end and title writes nothing; with a new end or title (the guide changed) it is replaced in its place.
    - **Past ones are dropped on both sides:**
      - every read (`remindersOf(doc, now)`) leaves them out, so a stored past one never alerts;
      - every reminder edit that changes something drops them in the same write (the edit carries the caller's `now`, as favourites carry `added`);
      - an edit that changes nothing writes nothing, so `editProfile`'s answer stays honest (an add refused by the cap answers `false`);
      - a source's removal drops its reminders (`removeSourceFromProfile`).
    - **The cap refuses:** at `MAX_REMINDERS` (100) reminders not past, an add writes nothing, as the favourites' caps do. 68b says so on screen; 68e's automatic adds stop there. Dropping the oldest would drop the soonest one, the one most likely wanted.
    - **The order:** by start, then key, on every read and write, so 68b1's alert clock and 68b2's page read them in order. A read keeps the soonest `MAX_REMINDERS`.
    - **Edits:** `{ kind: 'reminder', change }`, with `{ op: 'add', reminder, now }` and `{ op: 'remove', key, start, now }` (`now` in epoch ms).
    - **The backup:**
      - the document goes whole, so reminders travel and a restore brings them back;
      - they hold no login (a ContentKey never does, ADR-009), so `withoutLogins` leaves them alone;
      - `check-backup`'s no-logins profile gets a reminder, and its title must come through (`KEPT_MARKERS`);
      - the "no plaintext" e2e (`e2e/backup-api.spec.ts`, en) adds two reminders: their titles join the needles, and the restore brings them back.
    - **Main reads them through `@lablo/data/client`** (`remindersOf`, `MAX_REMINDERS`, the types): reminders.ts imports nothing at run time.
    - **The legs:**
      - 68b is two legs' work, so it splits:
        - **68b1:** "Remind me" on a future programme's details (the guide's), and the alert clock: one minute before, Watch / Dismiss, through 62a. Proposal: an alert answered or timed out removes its reminder.
        - **68b2:** the Reminders page in a lazy file (`APP_LAZY`).
      - 68c, 68d and 68e fit one leg each.
      - 68f is small. Its "low-memory TVs scan fewer days" is the guide's own window by tier (`EPG_WINDOWS`), which the scan reads anyway; since ADR-015, `low` has no supported TV. 68f joins 68e's leg if that leg is light.
  - [x] 68a. **Reminders in the data.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68b. **Remind me.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68c. **The guide scan.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68d. **The My teams page.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68e. **Remind me of all.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68f. **Wording and limits.** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
  - [x] 68g. **[needs TV]** Done; details: [docs/relay-archive/step-68-finished-parts.md](docs/relay-archive/step-68-finished-parts.md).
- [ ] 69. **Ramadan and prayer pack (#3).** 7 legs. PLAN-2 §6.8.
  - **Refine first against:**
    - 62a;
    - `packages/ui/src/i18n/format.ts` (times, Arabic digits) and ADR-011;
    - `apps/tv/src/player/player-memory.ts` (`player.options`);
    - `packages/player/src/engine.ts` (no mute yet);
    - `platforms/tizen/config.xml`'s privileges;
    - `tools/build/src/acg.ts`.
  - [x] 69a. **Prayer times in core.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [x] 69b. **The Hijri date.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [x] 69c. **The cities.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [x] 69d. **Mute.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [x] 69e. **Prayer settings and alerts.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [x] 69f. **Ramadan.** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).
  - [ ] 69g. **[needs TV]** Pause and mute by alert on both TVs. A native reader checks the Arabic wording (Omar's list).
    - **Done when:** results.md has the rows.
    - **LG half run in leg 217** (results.md "From the LG TV (2026-11-30)"): on live channel 101, Pause held the stream at the minute and played the archive from the pause minute at the length's end; Mute wrote the `<video>`'s `muted` at the minute and "Sound on" gave it back. The city picker with the own keyboard and the prayer pages worked on the TV. Left on the LG: a movie's pause, "Resume now", a hide under a card, the Arabic cards. The Samsung half (the TV's own mute, Voice Guide's rule) remains.
    - **The Samsung's own mute with Home passed on 2026-12-12** (the 55" Tizen 6.5 set; results.md "From a second Samsung TV"). Left: Voice Guide's rule, and one look at the order of `recoverTvMute` and a mute right after start (a leftover muted TV after debug relaunches, probably a test artifact).
    - **The LG's rest run in leg 219** (results.md "From the LG TV (2026-11-30, leg 219)"): a movie's pause and "Resume now", the Pause and Mute cards in Arabic, BACK on a card (the archive from the pause minute), and the app hidden under a Mute card (the card closed, the sound given back, live reopened on show, no second alert). All pass, as do the header's Hijri date and Home's "Coming up for you" on the LG. **The LG half is done; the Samsung half remains.**
  - [x] 69h. **Prayer features can be turned off, for viewers who don't want them** Done; details: [docs/relay-archive/step-69-finished-parts.md](docs/relay-archive/step-69-finished-parts.md).

### Phase 15: the licence, the trial, the lock and purchase
- [x] 70. **The licence's design.** Done; details: [docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md](docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md).
- [x] 71. **The licence server.** Done; details: [docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md](docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md).
- [x] 72. **The licence on the TV: countdown and lock.** Done; details: [docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md](docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md).
- [x] 73. **The Lablo code, linking and seats.** Done; details: [docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md](docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md).
- [x] 74. **Purchase, the fake store and vouchers.** Done; details: [docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md](docs/relay-archive/phase-15-the-licence-the-trial-the-lock-and-purchase.md).
- [ ] 75. **LG: Paymentwall.** 2 legs.
  - [x] 75a. **The adapter.** Done; details: [docs/relay-archive/step-75-finished-parts.md](docs/relay-archive/step-75-finished-parts.md).
  - [ ] 75b. **[needs Omar: the Paymentwall account] [needs TV]**
    - A sandbox purchase on the LG, and a restore after reinstall. **First look at the content policy** (step 99a): a webOS build with a project key widens it for Paymentwall by itself (`tools/build/src/content-policy.ts`), written from their script's text only. With DevTools open, go through every one of their screens: a "Refused to …" line is a missing entry.
    - The submission form's paid-content fields, filled in `docs/store/lg-submission.md`.
    - **Done when:** results.md has the rows.
- [ ] 76. **Samsung: Checkout.** 4 legs (76a split in three by leg 242).
  - [x] 76a. **The adapter.** Done; details: [docs/relay-archive/step-76-finished-parts.md](docs/relay-archive/step-76-finished-parts.md).
  - [ ] 76b. **[needs Omar: Partner status and DPI] [needs TV]**
    - A sandbox purchase with a test buyer on the Samsung, and a restore after reinstall.
    - The price screenshot and the tester notes.
    - **Done when:** results.md has the rows.

### Phase 16: the real-time relay, the phone companion and the family helper
- [x] 77. **The relay (ADR-017).** Done; details: [docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md](docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md).
- [ ] 78. **Phone companion (#1).** 10 legs.
  - **Refine first against:**
    - 77;
    - `packages/platform-api/src/index.ts:60-87` (`Intent`);
    - `packages/ui/src/focus/navigator.ts` and `remote.ts:42`;
    - the text editor and keyboard (`packages/ui/src/focus/keyboard-layouts.ts`);
    - `packages/data/src/query-service.ts` (search);
    - `favourite-edits.ts` and `channel-changes.ts`;
    - `apps/tv/src/settings/groups-state.ts` and `channel-edit.ts`.
  - [x] 78a. **Joining.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78a1. **The TV's "Phone remote" with the QR**, as refined above.
    - **Done when:** standard done. **Done in leg 254** (PR #290 as `c18e897`; ADR-017's "The TV's screen"; architecture.md "Built in step 78a1"; runbook web.md "The TV's side" and "Try the TV's side by hand").
  - [x] 78a2. **The typed code** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78a2a. **The server's code registry and `/r`'s code entry** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78a2b. **The TV's second key, the two accepts, the code on the TV, "Allow"** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78b. **The remote pad.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78b1. **The keys, end to end**, as refined above.
    - **Done when:** standard done. **Done in leg 257** (PR #293 as `f9f41ca`; ADR-017's "A phone's keys"; architecture.md "Built in step 78b1"; runbook web.md "The pad (step 78b1)" and "Try the TV's side by hand" step 9).
  - [x] 78b2. **The heartbeat and the latency harness** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78c. **The keyboard.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78d. **Search on the phone.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78e. **The lineup, read.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78e1. **The lineup's TV side** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78e2. **The phone's "Channels" tab** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78f. **The lineup, edited,** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78f1. **The edits' TV side** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78f2. **The phone's edit controls** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78f2a. **The edit controls: groups and channels** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78f2b. **The edit controls: favourites lists** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78g. **Reordering channels inside a group.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78h. **The phone page's finish.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [x] 78h1. **The finish: tap targets, focus, the screen reader, the TV's language**, as refined above. Merged as `14d47e2` (PR #302, leg 266).
  - [x] 78h2. **A held arrow or channel key repeats**, as refined above. Merged as `14d47e2` (PR #302, leg 266).
  - [x] 78i. **No plaintext.** Done; details: [docs/relay-archive/step-78-finished-parts.md](docs/relay-archive/step-78-finished-parts.md).
  - [ ] 78j. **[needs TV]** Key to focus move in under 300 ms on both TVs, and typing into a TV field.
    - **Done when:** results.md has the rows.
    - **The LG over the live relay, leg 430 (2026-12-10):** press → the TV's focus move median 91 ms, max 111 (24 of 24), and median 92, max 101 (22 of 22); the TV's answer on the phone median 181 ms. Under 300 ms with Cloudflare's round trip. One 17 s gap in an earlier batch (79f's note).
    - **LG half run in leg 390, 2026-12-07** (results.md "From the LG TV (2026-12-07, leg 390)"): pass.
      - **The set-up:** the store build reached this PC's `next start` and `pnpm relay:dev` through Dev Mode SSH reverse forwards of the TV's 127.0.0.1:3100 and :8790 (`artifacts/390-tools/tv-forward.cjs`). The phone was Chromium on this PC at the TV's QR link (`r78j.mjs`).
      - **Keys:** from a phone press to the TV's focus move, 24 of 24 arrow presses took a median of 40 ms (longest 45 ms), and BACK took 87 ms. The TV's answers reached the phone in a median of 58 ms (longest 90 ms). That covers a LAN relay only: the real relay's and a phone network's round trip come with step 34 (79f).
      - **Typing:** the phone's box ("Server address") filled the TV's field in Settings › Sources › "Change server and login", "Done" moved the focus down, and Save fetched the source again. A viewer's name was typed the same way.
      - **The Samsung half remains.**
- [x] 78w. **Selling the licence on our own website** Done; details: [docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md](docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md).
- [x] 78x. **The trial's loopholes** Done; details: [docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md](docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md).
- [x] 78y. **Omar's answers of 2026-12-02** Done; details: [docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md](docs/relay-archive/phase-16-the-real-time-relay-the-phone-companion-and-the-family-helper.md).
- [ ] 79. **Family helper (#5).** 6 legs. PLAN-2 §6.4.
  - **Refine first against** (pointers gathered in leg 290, nothing built):
    - **The number exists already:** `packages/crypto/src/relay-session.ts:7-27` (header) computes a six-digit SAS on every session, QR or typed code (`sas` on both sides, `RELAY_SAS_DIGITS`); the TV's `allow` view shows it for a typed-code phone (`apps/tv/src/remote/companion.ts:87-88`, `:310-319`). Enrolment can show the session's own `sas` on both screens on either path.
    - **The companion:** `apps/tv/src/remote/companion.ts` (header `:21-58`, `RemoteView`, `RemoteAction`, `createCompanion`), the TV's request handlers beside it (`phone-edits.ts` is the model for a new request kind); the phone side `apps/web/src/remote/` (`state.ts`, `phone-relay.ts`, `seats.ts`: today's per-room seat keys in localStorage `lablo.remote.seats`, max 16); the frames in `packages/protocol/src/relay-frames.ts`.
    - **Storage without a profile bump:** `packages/data/src/household-record.ts` is the pattern: a `kv` record the licence worker writes (`LICENCE_HOUSEHOLD_KEY`) and a field of its own in the backup document beside the profile (`HOUSEHOLD_FIELD`), sealed and restored by `backup-service.ts` (header `:1-40`). Trusted phones and the TV's long-term helper key pair could be a `kv` record plus a backup field the same way, which leaves profile v10 to 80d.
    - **Settings › Trusted phones:** `apps/tv/src/settings/` (a page per row, e.g. `BackupPage.tsx` with `backup-state.ts`; settings.js's lazy budget, memory iptv-tv-bundle-polyfills).
    - **The relay:** a room lives at most 12 h and closes 10 minutes after everyone left (`RELAY_ROOM_TTL_MS`, `RELAY_ROOM_IDLE_MS` in `packages/protocol/src/relay.ts:22-24`), and each address keeps at most 50 live rooms (`ROOMS_PER_ADDRESS`, `apps/relay/src/limits.ts:21`, 78y3): 79b's standing helpers' room has to reopen within those.
  - [x] 79a. **Enrolment.** Done; details: [docs/relay-archive/step-79-finished-parts.md](docs/relay-archive/step-79-finished-parts.md).
  - [x] 79b. **The TV listens.** Done; details: [docs/relay-archive/step-79-finished-parts.md](docs/relay-archive/step-79-finished-parts.md).
  - [x] 79c. **The helper's page.** Done; details: [docs/relay-archive/step-79-finished-parts.md](docs/relay-archive/step-79-finished-parts.md).
  - [x] 79d. **What a helper can do.** Done; details: [docs/relay-archive/step-79-finished-parts.md](docs/relay-archive/step-79-finished-parts.md).
  - [x] 79e. **Tests.** Done; details: [docs/relay-archive/step-79-finished-parts.md](docs/relay-archive/step-79-finished-parts.md).
  - [ ] 79f. **[needs TV]** A helper on mobile data editing the LG.
    - **Done when:** results.md has the rows.
    - **Not run in leg 390 (2026-12-07):** a helper on mobile data needs the relay and the web where a phone network reaches them. They are deployed only at step 34. Leg 390's LAN set-up (the TV's loopback forwarded to this PC) can't be reached from a phone network. **Stays open until after step 34.**
    - **The LG through production, leg 430 (2026-12-10): pass, but not from a phone network** (results.md "From the LG TV (2026-12-10, leg 430): production"). A phone (Chromium on this PC) connected on `https://lablo.net/r`, asked to stay as "Test helper", "Allow" on the TV kept it (asked 276 ms after, done 204 ms after "Allow"). On `/h`, over four sessions: connect 1.4–2.4 s with the TV's mark; a new list on the TV in 169 ms, deleted in 139 ms; Larger text on in 151–188 ms, off in 139–184 ms (5 of 6, see below); disconnect 114–137 ms. The TV removed it (Settings › Trusted phones), and its next Connect read "Lablo isn't open on that TV". The phone's requests went only to `lablo.net` and `relay.lablo.net`, never the home network, so a phone network changes only the round trip. **Left (needs a person):** a real phone on mobile data, and "Allow" with the parental PIN on the TV's own remote. Not run on purpose: a source added through `/h` (79e2's e2e covers it; it would put a third test source on Omar's TV).
    - **Two silent losses on the live relay, cause unknown (leg 430):**
      1. On `/r`, after 4 good presses, 16 presses in a row (about 17 s) got no answer and moved nothing, while the phone's link still said `up`. Then the pad went disabled for about 17 s and the same session came back. That fits a socket gone quiet without a close, found by the 30 s heartbeat (10 s pong wait), then the reconnect's waits.
      2. On `/h`, one Larger-text "off", clicked 1.5 s after an "on" that had landed, never reached the TV (not within 20 s), and the phone said nothing.
      - Neither repeated: 46 presses and 3 more on/off pairs went through. The same leg's 8 h soak doesn't use the relay.
      - **To find which side went quiet:** a phone-side log of each socket's open and close and of its pings and pongs (`artifacts/430-tools/r78j.mjs`'s recorder does the first two), the TV's relay worker's state over CDP, and `wrangler tail` on the relay (its logs name no room or address), on a long `/r` session. It can wait for the TVs' next session; it is not a release blocker unless it repeats.

### Phase 17: sync and viewer profiles
- [ ] 80. **Sync across TVs (#6).** 9 legs. PLAN-2 §6.2.
  - **Refine first against:**
    - 73;
    - `packages/data/src/profile.ts` (version 9, migrations at :368-389);
    - `backup-service.ts` and `logins.ts:123-140`;
    - `packages/protocol/src/backup-limits.ts`;
    - `apps/web/src/server/backup.ts`.
  - **Refined in leg 318** (against step 73's blocks, `profile.ts` v9, `backup-service.ts`'s header, `backup-plain.ts`, `logins.ts`'s `withoutLogins`/`backupDoc`, `backup-limits.ts`, the server's `backup.ts`, `household.ts`, `household-record.ts`, `engine-loader.ts`'s `nextSourceId`, `favourite-lists.ts`, `channel-edits.ts`, `parental.ts`, Prisma's `Household`/`Seat`, ADR-016 §B and §F). The design is **ADR-018**; what it settles:
    - **What exists:** the household key in `kv` (`licence.household`: the code and its key; a restore brings only the code), the seat proof (`tvId`, `secret`, `householdId`, `auth`) that the seat list already checks, the backup's sealing, gzip, size cap and sweep. Nothing of sync exists yet (grep `sync` in packages and apps: only words).
    - **The gap the plan missed: ids are each TV's own.** A source is `s1`, `s2`… per TV and every content key carries it (ADR-009, frozen); a list's id is the TV's pick. So documents carry household ids: a source's `sid` (an HMAC of its server and user name, or its link, under a key from the household key, 22 characters: a valid source id), a list's random `lid`, a guide's `sid`. The sync state maps them both ways; the profile keeps its own ids.
    - **No profile v10.** The TV keeps a base (the last document per section) and its changes (stamped where the profile is written, in the same transaction) in `kv`, beside the profile. Same merge, no migration, no version pins moved, the backup unchanged. **Step 81's viewer profiles become version 10** (noted in 81's refine list; PLAN-2 §6.9's "v11" stays as written, the plan file isn't rewritten).
    - **Seven sections in opaque slots:** `fav`, `lineup`, `watch`, `recent`, `settings`, `parental`, `sources` (ADR-018 §A's table). Per TV: language, onboarding, telemetry, the logins switch, the player's memory, reminders, notices, helpers, the codes.
    - **Who syncs: a seated TV only** (the seat list's proof): a removed TV stops at its next call. Not a sync token of its own, which a removed TV would keep.
    - **The server:** a `SyncSlot` row per household and slot (`rev`, `size`, `updatedAt`), blobs at `sync/<householdId>/<slot>/<rev>`, `POST /v1/sync/pull` and `/push` with a revision check per slot (blob first, then the row's compare-and-set, then the old blob goes). 512 KB an envelope, 1 MB a push, 2 MB a household, 16 slots; 60 pulls and 60 pushes per address in 10 minutes; swept after 180 days without a push.
    - **Household time:** the TV's clock moved by the server's `now`, so a TV set a year ahead can't win every merge.
    - **Defaults for Omar** (omar-checklist §2, "80"): what stays per TV; parental syncs whole (a joining TV takes the household's PIN); a source removed on one TV goes from all, one added with its login is added on the others, one without its login isn't; a removed TV keeps what it has; a joining TV's things are joined in, the household's settings stand; "Keep this TV in sync" on by default; the lock doesn't stop sync.
    - **The estimate holds at about 9 legs,** with 80b split in two (keys before the server, so the server's no-plaintext test seals real envelopes). The sub-steps below follow ADR-018.
  - [x] 80a. **ADR-018.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80b. **Keys and the server.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80c. **Merge in core.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80d. **The sync state** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80e. **The sync worker.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80f. **Apply.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80g. **With the backup.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [x] 80h. **Two TVs in e2e.** Done; details: [docs/relay-archive/step-80-finished-parts.md](docs/relay-archive/step-80-finished-parts.md).
  - [ ] 80i. **[needs TV]** The LG and the Samsung linked, with an edit on each. (Omar, 2026-12-18: after the Samsung's tv-session.md parts 1 and 2, once he says the TVs are on: 99c's note.)
    - **Done when:** results.md has the rows.
    - **Not run in leg 390 (2026-12-07):** the Samsung wasn't on the network, and this check needs both TVs. To run it before step 34, use leg 390's way of reaching the dev servers from a TV (results.md "From the LG TV (2026-12-07, leg 390)": SSH reverse forwards of 3100 and 8790). The Samsung needs its own way to do the same. Whether Tizen's `sdb` has a reverse forward is unchecked.
- [ ] 81. **Viewer profiles and a kids profile (#8).** 8 legs. PLAN-2 §6.9.
  - **Refine first against:**
    - 80d (the sync state beside the profile, ADR-018 §G: step 80 adds no profile version, so the viewer profiles are **version 10**, not PLAN-2 §6.9's v11; each viewer's sections add slots, ADR-018 "Consequences");
    - `packages/data/src/parental.ts`;
    - `query-service.ts` (`LockView`);
    - `packages/core/src/adult.ts`;
    - `player-memory.ts`;
    - `profile.test.ts`.
  - **Refined in leg 344 (2026-12-06), against the code:**
    - **Version 10.** `PROFILE_VERSION` is 9 (8 migrations). Step 80 added none: the sync state sits in `kv` (ADR-018 §G). PLAN-2 §6.9's "v11" counted a v10 for sync that never came.
    - **The shape: the main viewer stays where it is.**
      - `viewers: Viewer[]`, 1 to 5. `Viewer = { id, name: string | null, colour: number, kind: 'adult' | 'kids', data?: ViewerData, kids?: KidsAllow }`.
      - `viewers[0]` is the main viewer. Its data are the profile's own fields, as today: `favourites`, `favouriteLists`, `progress`, `shows`, `channels`, and the player's choices 81f makes a viewer's. So it has no `data`. It can be renamed and recoloured, but never removed and never a kids viewer: Settings and leaving kids need an adult.
      - Viewers 2-5 keep the same five fields in `data` (`ViewerData`), plus 81f's preferences.
      - **Why:** every reader today reads the top-level fields (ingest's re-match, `query-service.ts`, `sync-sections.ts`, the backup, `source-removal.ts`, `player-memory.ts`). A projection `asViewer(doc, id)` gives a viewer's profile with that viewer's data on top, and `withViewer(doc, id, projected)` puts that viewer's fields back. So the code that exists works for every viewer through the projection (81b). For the main viewer the projection is the document itself: today's tests, and today's sync keys, stay as they are.
      - **The migration 9 → 10** adds `viewers: [{ id: 'main', name: null, colour: 0, kind: 'adult' }]` (`name: null`: a default name in the UI's language). Everything that exists stays where it is, so it is viewer 1's. The bump keeps an older app from saving over viewers 2-5 (an app never saves over a newer document), as 8 → 9 did.
    - **Shared, at the top level as today:** `sources`, `guides`, `epgOffsets`, `epgOverrides`, `channelEdits`, `hiddenGroups`, `groupOrder`, `cleanNames`, `parental`, `follows`, `prayer`, `hijri`, `prayerOff`.
    - **Each TV's own, as today:** `onboarding`, `telemetry`, `backupLogins`, `noticesShown`, `reminders`, `reminderSkips`, and the player's last channel, containers, redirects, per-content track choices, picture and `options` (buffer, clock). 81f moves `subtitleSize`, `audioLang`, `subtitleLang` and the captions choice to the viewer.
    - **Sync slots: every viewer shares the existing slots.** ADR-018's "room for 8 more" doesn't hold for a slot per viewer per section: 4 more viewers × `fav`, `watch`, `recent` is 12 more, so 19 slots, 20 with the viewers' own section, over the 16-slot cap.
      - So viewers 2-5's items go in `fav`, `watch` and `recent` under a viewer prefix (`<viewer id>/` before the item's key). The main viewer's keys don't change.
      - The viewers themselves (name, colour, kind, kids allow-list) go in one new section, `viewers`: 8 slots of 16.
      - **Why:** no server change, and the server still can't count a household's viewers, since the slots don't vary with them. The size holds: the backup's one plaintext of 383 KB (gzipped) already bounds every viewer's data together, and a section holds part of that (an envelope 512 KB, a household 2 MB). Sync is new in 1.1, as viewers are, so no TV in the field reads the old format.
      - No real trade-off, so no question for Omar. 81a amends ADR-018's "Consequences" bullet.
    - **Size.** A rough measure (leg 344): 5 viewers at every per-viewer cap (1000 favourites, 20 lists of 300, 500 progress, 200 shows, 20 channels; names from a 20-word vocabulary) are 2.2 MB of JSON and 247 KB gzipped, of the backup's 383 KB. Real names compress less, and the shared parts add to it. So 81a's fixture is realistic: varied names, a full catalog's keys, and the shared parts at a large household's size.
      - If it passes 383 KB, viewers 2-5 get lower caps (for example half: 500 favourites, 10 lists). Measure first.
      - The JSON per save (2.2 MB at every cap, on a 1 GB Samsung) is another reason for lower caps on viewers 2-5. 81a decides by the fixture.
    - **Kids (81b, 81e).**
      - A kids viewer has `kids: { lists: string[], groups: LockRef[] }`: its own favourite lists' ids, and groups as parental.ts's `LockRef` (src, kind, name).
      - In `LockView`, a kids viewer sees only the categories its allow-list names. The others are hidden, not shown locked. It sees live channels only from its allowed groups and its own lists.
      - Adult categories (`info.adult` or `adultName`) and channels the user locked stay hidden even when allowed: `lockOf`'s adult test, never an opened choice.
      - Search covers the allowed content only (`searchHide`).
      - Leaving kids asks the PIN (`parentalOf(doc).pin`). With no PIN set, making a kids viewer asks to set one first (81d).
    - **The split:** 81a is the shape, the migration, the projection and the size fixture, about one leg. The viewer edits (add, rename, colour, remove, kind) go with 81d's screens.
  - [x] 81a. **Profile v10.** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81b. **The query worker per viewer,** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81c. **Who's watching?** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81d. **Manage viewers.** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81e. **Kids.** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81f. **Preferences, per viewer or per TV.** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [x] 81g. **Sync and backup of viewers,** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).
  - [ ] 81h. **[needs TV]** The picker and switching on both TVs.
    - **Done when:** results.md has the rows.
    - **LG half run in leg 390, 2026-12-07** (results.md "From the LG TV (2026-12-07, leg 390)"): pass.
      - A second viewer ("Nour", its name typed from the phone) added the header's person button and Settings' last row "Who's watching?". Each restarted the app into the picker, with the focus on the stored viewer, and BACK in the picker kept that viewer.
      - A favourite added as Nour stayed Nour's: Viewer 1's rail had no Favourites group after switching back.
      - The start's channel is the TV's last channel, as designed.
      - Nour was removed afterwards. **The Samsung half remains.**
  - [x] 81i. **"Set as kids" sets the first PIN with no login check** Done; details: [docs/relay-archive/step-81-finished-parts.md](docs/relay-archive/step-81-finished-parts.md).

### Phase 18: appearance, growth and languages
- [x] 82. **Themes and layouts (#10).** 6 legs. PLAN-2 §6.10. **Done:** every part below is (checked in leg 668).
  - **Refine first against:**
    - `packages/ui/src/styles/tokens.css:10-36`;
    - `packages/ui/src/design/tokens.ts:38-63`;
    - `test/ui-tokens.test.ts:56-103`;
    - `apps/tv/src/player/appearance.ts`;
    - `Tile.css:52` and `player.css`;
    - `apps/tv/src/live/`;
    - `packages/ui`'s `VirtualGrid`.
  - **Refined in leg 363 (2026-12-06), against the code:**
    - **The CSS costs main.js nothing.** Every `.css` a module imports, lazy files' too, goes into one `app.css` (tools/build/src/css.ts; 143 KB, no budget). So the palettes go in tokens.css freely. Only the code that reads, keeps and applies the theme is in main.js (3.1 KB left): about 0.4 KB.
    - **Colours are already tokens almost everywhere:** about 340 `var(--color-*)` uses in 36 files. The hard-coded ones left:
      - Tile.css:52, the caption's transparent start `rgba(5, 8, 12, 0)`;
      - gallery.css:124-144, six placeholder gradients that end on today's surface colours;
      - player.css, `#000` and `#fff` (bars, blank, text shadows, captions and their three colours);
      - PairPage.tsx:56-57, the QR code (stays black on white, for the phone's camera);
      - lab.css and dev-screens.css (dev only, never in the store build).
    - **Text over pictures follows the theme today, and must not.** A tile's caption (Tile.css `.z-tile__caption`) inherits `--color-text` over the dark scrim: in a light theme that is dark text on a dark scrim. Text over a picture or a scrim needs its own tokens that stay light in every theme.
    - **The player's overlays stay dark by one rule:** stage.ts sets `html[data-player='on']` while the player shows. No theme applies then (each theme's selector ends in `:not([data-player='on'])`, as built in 82a1), so the player, its panels, and the alerts and PIN pad over it are dark in every theme. The live screen's preview is a hole in the live screen (`html[data-preview='on']`), which follows the theme.
    - **Where the theme is kept: per TV, in `player.options.theme`, as 82b says.** No question for Omar: 81f's rule keeps Larger text and the picture per TV (a viewer's prefs are player choices only), a room's light decides the theme, and `startWith` (main.tsx:1421-1425) applies the appearance before the "Who's watching?" picker draws, which is before any viewer is known. The loading screen before it stays dark.
    - **The four themes:**
      - Dark (today's, the default);
      - Light;
      - High contrast (black, white text, a yellow focus ring, for low vision beside Larger text);
      - Black (true black surfaces for OLED TVs).
      - They are only tokens, so Omar can rename or swap them at any time.
    - **Later parts, noted now:**
      - 82b's Appearance page goes in settings.js (191.3 of 200 KB).
      - 82d's grid view is live-screen code, which is main.js's. Plan it as a lazy file, as the start's screens are (startup.js). If it can't be one, that's a question for Omar then.
  - [x] 82a. **Themes.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82b. **The Appearance page.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82c. **Density and logo size** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82d. **A channel grid view** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82e. **Guide density.** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
  - [x] 82f. **The engines run** Done; details: [docs/relay-archive/step-82-finished-parts.md](docs/relay-archive/step-82-finished-parts.md).
- [x] 83. **Growth links (#13, web).** 3 legs. PLAN-2 §6.13. **Done:** every part below is (checked in leg 668).
  - **Refine first against:**
    - `apps/web/src/app/`;
    - `apps/web/src/phone/` (the success screen, the catalog);
    - `next.config.ts` (CSP);
    - `apps/web/test/web-db.ts` and `database.web.test.ts`;
    - `packages/protocol/src/legal.ts`.
  - **Refined in leg 375 (2026-12-07), against `0dc789f`:**
    - **What exists:** no `/` page (`apps/web/src/app/` has `/p`, `/r`, `/h`, `/buy`, `/terms`, `/privacy`, `/dev`, `/v1/*`). The root layout says `robots: noindex` (the legal pages override it). The legal pages and `/buy` pick the language as `pickLang(?lang, Accept-Language)` and put `lang`/`dir` on their own root. The page words live in `apps/web/src/phone/catalog.ts` (en/ar, `buy.*` beside the phone's). The production CSP is per path in `next.config.ts`'s `pageHeaders` (`/p`, `/terms`, `/privacy`, `/buy`, `/r`, `/h`); the tests are in `test/phone-catalog.test.ts`. No store link or store ID exists anywhere (the Samsung Partner and LG Seller accounts are on Omar's checklist). The TV's status POST (`pairStatusRequestSchema`) carries only `status`; the phone's `done` view knows only the status and the sent type, never the TV's platform. `FORBIDDEN_COLUMN_WORDS` in `test/web-db.ts` bans `email` in every column. The privacy text's "In short" paragraph and the terms' "What Lablo is" paragraph say what the landing page needs, so it needs no new legal wording.
    - **Choices Omar can change:** the store links are env config, not a code constant (they come after the stores accept the app); with no link set the page names the TVs without a link ("Coming soon"); the landing page reuses legal.ts's own sentences (no new claims for counsel); the platform rides the TV's status POST (83b), so the typed-code path has it too; share sends the landing page's address; unsubscribe deletes the row.
  - [x] 83a. **A landing page** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
  - [x] 83b. **Share and rate,** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
  - [x] 83c. **The email opt-in.** Done; details: [docs/relay-archive/step-83-finished-parts.md](docs/relay-archive/step-83-finished-parts.md).
- [ ] 84. **French (Canada) and Spanish (US) (#9).** 8 legs. PLAN-2 §6.11.
  - **Refine first against:**
    - `packages/ui/src/i18n/runtime.ts:14-20` and `format.ts`;
    - `packages/core/src/plural.ts`;
    - `apps/tv/src/i18n/index.ts`;
    - `apps/tv/src/onboarding/onboarding-state.ts:47`;
    - `apps/tv/src/settings/language-choice.ts`;
    - `main.tsx:696`;
    - `player-memory.ts:89`;
    - `keyboard-layouts.ts:19`;
    - `help-text.ts` and `legal.ts`;
    - `packages/protocol/src/diag.ts:57`;
    - `apps/web/src/phone/catalog.ts`;
    - `e2e/text-fit.spec.ts:45-48` and `test/i18n-cldr.test.ts`.
  - **Refined in leg 379 (2026-12-07), against `38987ea`:** 10 legs plus 84h (the estimate was 8). The line numbers in "Refine first against" were stale; the ones below are checked.
    - **What exists:**
      - `Language` is `'en' | 'ar'` (`packages/ui/src/i18n/format.ts:17`), and so is core's `PluralLanguage` (`plural.ts:14`). `resolveLocale` (format.ts:68) maps every tag that isn't Arabic to English. `Catalogs` (runtime.ts:21) has `en` and `ar?`. `DAY_PERIODS`, `MONTHS` and `WEEKDAYS` are `Record<Language>`, so widening `Language` makes tsc ask for each language's entries.
      - The TV loader is `createLanguages(files, LOADED)` (`apps/tv/src/i18n/index.ts:45`). The app's `files` has only `ar` (index.ts:89). `LOADED` is typed `{ en; ar? }` (`loaded.ts`). `LANGUAGE_NAMES` (index.ts:118), `otherLanguage` and `switchedTag` (index.ts:121-133) assume two languages.
      - The two-language spots in `apps/tv`:
        - `LANGUAGES` (`onboarding/onboarding-state.ts:47`), read by Settings' `language-choice.ts` and `LanguageDialog.tsx`;
        - `OnboardingApp.tsx:84` (the second title) and `:383-384` (always loads `ar`); `BackupStartApp.tsx:138-139` (the same);
        - `main.tsx:992` (`current()`); `GalleryApp.tsx:94`;
        - `TRACK_LANGS` (`player/player-memory.ts:108-109`), `TrackMenuPanel.tsx:13`, `PlayerSettingsPage.tsx:46`, `app-player.ts:65,76`;
        - `help-text.ts:229`, `AboutPage.tsx:20`, `CityPicker.tsx:17`, `city-picker.ts:51` (`CityLanguage`), `prayer-clock.ts:146`, `PrayerPage.tsx:116`;
        - `gate-state.ts:90` (the config's message is `{ en, ar }`), `licence/screens/phone.ts:46` (`pageLang`), `BuyScreens.tsx:126`, `telemetry-events.ts:121`, `test-hook.ts:155`.
      - Elsewhere:
        - `packages/ui/src/focus/keyboard-layouts.ts:100` (`startLayout`; pages `latin`, `arabic`, `symbols`, `digits`);
        - protocol: `RELAY_APP_LANGS` and `RELAY_SUBTITLE_LANGS` (`relay-frames.ts:127-128`, pinned to `LANGUAGES` and `TRACK_LANGS` by apps/tv's helper-prefs.test.ts), `diag.ts:57`, `LegalLang` (`legal.ts:17`);
        - data: `telemetry-service.ts:193`;
        - web: `LANGS` (`apps/web/src/phone/lang.ts:5`) drives `CATALOGS` (`phone/catalog.ts:898`, about 415 keys a language, `home.*`, `buy.*` and `sub.*` included), `CONFIRM_MAIL_WORDS` (`server/subscribe.ts:132`), `SALE_LANGUAGES` (`server/sale.ts:64`), and the two-way switches (`otherLang`) in `HomePage.tsx:58`, `BuyPage.tsx:134`, `LegalPage.tsx:44`, `PhonePage.tsx:102,113` and `RemotePage.tsx:209,398`. `buy/format.ts:13` and `HelperTvs.tsx:62` use `Intl`. `Subscriber.lang` is a plain `String` (schema.prisma:281), so no migration.
      - CI: text-fit's four runs (`e2e/text-fit.spec.ts:130-133`) take about 3 minutes each, in e2e shard 2 (35-minute cap, `.github/workflows/ci.yml:97-105`).
    - **Measured (Tizen build of 83c1's tree):**
      - settings.js is 194.9 of 200 KB, with legal.ts (20.7 KB of source, en and ar) and help-text.ts (12.2 KB) in it. fr and es help or legal can't join it.
      - ar.js is 83.0 KB, en-settings.js 25.4 KB (lazy budget 200).
      - TV keys: ar.ts has every one of about 1,080 (en.ts 437, en-settings.ts 466, en-licence.ts 132, en-remote.ts 20, en-viewers.ts 28).
    - **Node's ICU (78.2, CLDR 48) for the CLDR test:**
      - plural categories `one, many, other` in both. fr: 0, 1 and 1.5 are `one`. es: only 1 is `one`. 1,000,000 is `many` in both.
      - fr-CA: numbers `1 234 567,5` (U+00A0); `35 %` (U+00A0); times `20 h 05`; dates `mar. 3 nov.` and `mardi 3 novembre 2026`.
      - es-US: numbers `1,234,567.5`; `35%`; times `8:05 p.m.`; dates `mar, 3 de nov` and `martes, 3 de noviembre de 2026`.
      - fr-FR's and es-ES's differ (U+202F, `20:05`, `1.234.567,5`).
    - **Choices Omar can change:**
      - Each new language has one set of formats: fr-CA's and es-US's (Lablo's markets) on every French or Spanish TV, whatever its region. The TV's own 12/24-hour override still applies.
      - fr-CA times follow CLDR (`20 h 05`). If 84f finds the guide's time column too narrow for it, `20:05` instead, with the CLDR test's exception written down.
      - **Onboarding's language screen loads no catalog.** Its titles come from a table in main, like `LANGUAGE_NAMES` (each language's own "Choose your language"), the TV's language first. The screen used to load every language: that is about 200 KB on deviceMemory-1 TVs. A language is loaded once picked, and the backup look-up loads the TV's language, then the backup's.
      - A language joins `LANGUAGES` (onboarding, Settings, the phone helper's `RELAY_APP_LANGS`) only in the step that adds its catalog (84c, 84d), so nothing offers a language that would show English.
      - **Help and legal text ride each language's own file:** English in en-settings.js, the others in ar.js, fr.js and es.js. Then the language switch's `loadLanguage` brings them, and settings.js loses about 33 KB. ar.js grows by about 19 KB, loaded at an Arabic TV's start.
      - fr and es viewers read English where the source has only en and ar: the config's kill message, GeoNames' city labels, and the country names (`countries.ts`). The profile's `{ en, ar }` city label is unchanged.
      - The catalogs are drafted in formal "vous" (Quebec French: *courriel*, « » with U+00A0) and "usted" (US Latin American Spanish). Each draft carries a review mark that the release build refuses, as `LEGAL_DRAFT` is refused (`tools/build/src/legal-gate.ts`).
  - [x] 84a1. **ui and core for four languages** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84a2. **The TV's languages as a list.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84b. **Tracks, keyboard and the phone helper's lists.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84c. **The fr-CA catalog,** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84d. **The es-US catalog.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84e1. **The TV's help and legal text by language.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84e2. **The web in four languages.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84e3. **Legal in French and Spanish.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84f. **Text fit in four languages,** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [x] 84g. **Listings and locale lists.** Done; details: [docs/relay-archive/step-84-finished-parts.md](docs/relay-archive/step-84-finished-parts.md).
  - [ ] 84h. **[needs Omar: native reviewers]** Their fixes.
    - **Done when:** the catalogs' review marks are gone.
- [x] 84ci. **CI: the media job's ffmpeg without the slow apt download.** Done; details: [docs/relay-archive/phase-18-appearance-growth-and-languages.md](docs/relay-archive/phase-18-appearance-growth-and-languages.md).

### Phase 19: release
- [x] 85. **Texts for a paid app.** Done; details: [docs/relay-archive/phase-19-release.md](docs/relay-archive/phase-19-release.md).
- [x] 86. **Regression and the release build.** Done; details: [docs/relay-archive/phase-19-release.md](docs/relay-archive/phase-19-release.md).
- **Then, in order:**
  - **Omar 2026-12-07 (leg 387's tab):** asked when the app is finished for LG Dev Mode; offered "TV first" (84f, a regression and build pass, then the LG checks, before the web, legal and store steps), he answered **2: keep this order**. The TV checks below wait until 86 is done; don't offer TV-first again unless he asks.
  - **Omar 2026-12-08:** "ignore what needs tv, will not do it now" (memory iptv-seller-company-egypt), then decision 16 (the buyer's email) as step 87, first. This answers leg 402's needs-you ("pause till a TV is on, step 34, keep probing, or stop?").
  1. **Step 87** (phase 20 below): the buyer's email, 87a1 to 87h. **Done in leg 419** (PR #417, merge `6dfcb2b`).
  2. **Step 88** (phase 21 below; decision 17, 2026-12-09): the Resend sender and the 80-a-day warning, about 2 legs.
     - It is code only, so legs build it while step 34 waits.
     - The needs-you about step 34's accounts comes after 88 is done (or after the LG's parts below, while the LG answers).
  3. Step 34 (it gains 87's mail provider, cron and live checks).
     - **Leg 419 (2026-12-09):** step 34 still waits for Omar's word that the accounts and keys are ready, so legs skip it. The work a leg can do alone meanwhile, in order: (a) step 42's mock fix ("Before the next soak": pace `FileMedia.liveTs` and `PlaceholderMedia`'s live loop from the clock, a unit test whose fake ticks come late; code only, no TV; one PR); (b) the LG's open parts of 41 and 42 while it answers (Omar 2026-12-08 22:25 above): holding LEFT, a large guide, then the 8 h soak on the fixed mock. When neither is left, or the LG doesn't answer after (a), end the leg as needs-you: step 34's accounts and keys (Lablo-docs/omar-checklist.md §1/§6), or pause the run.
     - **Leg 420 (2026-12-09):** (a) done (PR #418, `0dd14f4`). (b) waits: the LG didn't answer at 05:02 (no TV on the /24). The leg ended as needs-you with leg 419's question.
  4. The TV checks: step 21's Samsung half, the LG's 2 h soak after 59, 41, 42, and each feature's `[needs TV]` sub-step not yet run. Only when Omar says a TV is on. **The order, the commands and what each TV still owes: [docs/runbooks/tv-session.md](docs/runbooks/tv-session.md)** (leg 668); 99c comes first.
  5. Step 46.
  6. Step 47.

### Phase 20: the buyer's email (decision 16)
- [x] 87. **A buyer's email, optional (decision 16).** Done; details: [docs/relay-archive/phase-20-the-buyer-s-email.md](docs/relay-archive/phase-20-the-buyer-s-email.md).

### Phase 21: the mail provider (decision 17)
- [x] 88. **The Resend sender and the 80-a-day warning (decision 17).** Done; details: [docs/relay-archive/phase-21-the-mail-provider.md](docs/relay-archive/phase-21-the-mail-provider.md).

### Phase 22: the website's new look (decision 19)
- [x] 89. **The website in "Afterglow" (decision 19).** Done; details: [docs/relay-archive/phase-22-the-website-s-new-look.md](docs/relay-archive/phase-22-the-website-s-new-look.md).

- [x] 91. **Done 2026-12-11 (leg 451): PR #5's CI was the second clean run** Done; details: [docs/relay-archive/phase-22-the-website-s-new-look.md](docs/relay-archive/phase-22-the-website-s-new-look.md).

### Phase 23: One and Home, paid once (decision 20)
- **Decision 20 (Omar, 2026-12-10, the pricing study's session `189b23c4`; relayed by session iptv-97 to leg 441, which checked each answer in that session's transcript).** His six answers, in his option labels:
  1. **"One + Home, paid once".** Two licences, each paid once after the trial: **One** = 1 TV, **Home** = up to 5 TVs. They replace the 1-year pass and the 5-TV lifetime as the products on sale. No renewal, no free tier.
  2. **"US$12.99 and US$24.99"** (One / Home), with these local prices:
     - US $12.99 / $24.99; Canada CA$16.99 / CA$29.99; Egypt EGP 299 / EGP 499;
     - UAE AED 49 / AED 99; Saudi Arabia SAR 49 / SAR 99; Kuwait KWD 3.900 / KWD 7.900; Qatar QAR 49 / QAR 99; Bahrain BHD 4.500 / BHD 8.900; Oman OMR 4.500 / OMR 8.900.
     - VAT is inside the price in Egypt, the UAE, Saudi Arabia, Bahrain and Oman. In the US and Canada, tax is added at checkout.
  3. **"Keep 6 weeks"**: the 42-day trial as built. A 30-day trial is a later test in one country, not a build item.
  4. **"Local price, TVs first"**: EGP 299 / 499 sell on TVs at launch. The website sells Egypt's price only once a website code is locked to the country it was bought in.
  5. **"Same price everywhere"**: one price per country on LG, Samsung and the website.
  6. **"Build it now"**: from launch, a One holder pays the difference and gets Home (US$12.00; CA$13.00; EGP 200; AED 50; SAR 50; KWD 4.000; QAR 50; BHD 4.400; OMR 4.400).
  - **Stays as built:** the 14-day refund, moving a licence between TVs, the lock that leaves Settings, help, backup and Licence open, gifts on the website, the optional buyer email, no auto-renew.
  - **The study's suggestions, not his decisions** (ask him where a step depends on one):
    - the 1-year pass kept as a voucher kind only (a year given in a support case);
    - the trial-ended screen: Home first, the focus on Home when the code already holds 2 or more TVs, else on One, and "Paid once. Moves to your next TV. Refund within 14 days." beside the price;
    - a beta tester's free lifetime voucher: One or Home (not asked);
    - a fallback if this build would move the submission date (pass and lifetime at US$6.99 / US$16.99, One and Home in the first update): not put to him;
    - Samsung: One and Home as two Non-consumables, the upgrade a third.
  - **Omar's to enter:** the dashboard prices (Samsung DPI, Paymentwall for LG) and production's `LABLO_WEB_PRICES`.
  - **Evidence:** the study is in the private repo Lablo-docs (clone `D:/Claude Code PlayGround/Lablo-docs`): `research/pricing-2026-12/proposal.md` (§4.14 the decisions, §4.6 the trial-ended screen, §4.12 the risks), `research/pricing-2026-12/sources/00-licence-code-map.md` (the code map) and the cleaned copy `research/06-pricing.md` (the archive's PR #428). Omar's price-entry task, with the One, Home and upgrade prices per country, is the checklist's item "The prices (decision 20)" (`Lablo-docs/omar-checklist.md`).
- [x] 90. **One and Home (decision 20).** Done; details: [docs/relay-archive/phase-23-one-and-home-paid-once.md](docs/relay-archive/phase-23-one-and-home-paid-once.md).

- [x] 92. **Watching history, time left, and search by kind and category (Omar, 2026-12-11, leg 454's tab).** Done; details: [docs/relay-archive/phase-23-one-and-home-paid-once.md](docs/relay-archive/phase-23-one-and-home-paid-once.md).
- [x] 93. **Answered (Omar, 2026-12-11, side session iptv-8f: answer 2; plan approved).** Done; details: [docs/relay-archive/phase-23-one-and-home-paid-once.md](docs/relay-archive/phase-23-one-and-home-paid-once.md).

### Phase 25: faster CI and the watcher's merge (Omar, 2026-12-11, side session; filed by leg 481)

**Omar's decisions (2026-12-11, by AskUserQuestion in a side session that measured legs 462-478 and CI):**
1. **The watcher waits for CI and merges on green.** A leg no longer waits for CI. After `gh pr create`, it arms the PR and goes on or hands over:
   `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120 --number <N> --feature "<what it ships>" --min-checks <the count wait-ci.sh waits for> --private-after --deploy-status --health-url <the address wait-deploy.sh curls>`.
   The watcher merges with a merge commit, makes the repo private, waits for Vercel's status on the merge commit and the health address. The leg that gets the "merged" notice does the feature's live check. On a failure the watcher makes the repo private again and tells the running leg; that leg makes it public again for its fix or re-run (scan first, as always) and arms the PR again. The leg still does the scan and the flip to public before the PR, each `gh` call on its own.
2. **Locally, only the touched e2e specs.** Before a PR: lint, typecheck, the whole `pnpm test`, `pnpm build:tv`, and the e2e specs the change touches (TV and web). The whole `pnpm e2e` and `e2e:web` are proven by CI's `gate`. The other local runs (`verify:engines --self-test`, `verify:media`, `verify:web`'s unit and build parts, relay tests, mutation) keep their present rules.
3. **CI retries a failed e2e test once.** A test that passes only on retry is listed in the job summary and becomes a RELAY item to fix; the same test flaky twice is fixed before the next feature PR. Local runs keep zero retries.

Decisions 1 and 2 apply from leg 481 on. Decision 3 applies once 95b is merged.

**Order:** step 95 comes next, ahead of the rest of 94a (94a3's modules that leg 481 had already started commit first; see its progress row). Its PR also carries 94a1, 94a2 and 94a3's committed part, which can ship with it: nothing deploys `apps/admin` yet, their one production effect is the additive `lablo_admin` role migration on the main database (run before arming the PR: the read-only pre-flight, a rolled-back dry run, `prisma migrate deploy`, then the role query in 94a5's block), and their unit tests run in CI's unit job. 94a5's `admin` CI job is built to 95a's shape (its own job, in `gate`'s `needs`); 95a may add it already, so `pnpm test:admin` runs in CI from this PR on.

**Measured on 16 CI runs of 10-11 Dec:** a clean run takes 22.3 min from PR to `gate`; 5 of 14 green PRs needed a re-run (4 of them `e2e/text-fit.spec.ts` in shard 3), about 25 min each. `verify (e2e 3/3)` finishes last every time: the shards hold 143-146 tests each but 15, 27 and 44 minutes of test time, and all eight text-fit tests (about 3 min each) are in shard 3. `web` is next (19.9 min, `e2e:web` 249 tests on 2 workers, unsharded).

- [x] 95. **Faster CI and the rules above (one PR).** **Done:** every part below is (checked in leg 668).
  - [x] 95a. **CI shape** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95b. **Retry once in CI.** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95c. **Flake burn-down.** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95d. **Build and local loop.** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95e. **Rules.** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95f. **The PR.** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95g. **Playwright's `--with-deps` and a failing apt source** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).
  - [x] 95h. **Test TV builds never reach production** Done; details: [docs/relay-archive/step-95-finished-parts.md](docs/relay-archive/step-95-finished-parts.md).

**Also new in the relay skill (2026-12-11, no step):** the handover is written once (`/handover relay <run>` writes `next.md`, `relay.py handover-doc` copies it over `HANDOVER.md`, the leg commits it; the final reply is one line; no standing rules or gotcha lists that CLAUDE.md or memory hold). RELAY.md's finished steps go to `docs/relay-archive/` (`relay_archive.py`; leg 481 ran it: 1985 KB to 889 KB, 239 ticked and 20 open before and after, no line lost); `docs/relay-archive.md` from leg 159 stays. `relay.py stats --run iptv-20261101-214120` prints the legs' timings.

### Phase 24: the admin panel (decision 21)
- **Decision 21 (Omar, 2026-12-11, side session iptv-8f; relayed to leg 476, which checked his answers and the plan's approval in that session's transcript `69d1ddac`).** He answered step 93 with 2 and approved the plan, reviewed by `plan-reviewer` against this branch (all 12 findings fixed in it). **The spec: [docs/design/admin-panel.md](docs/design/admin-panel.md)** (decisions, architecture, features, data, build order, verification, assumptions). His ten decisions:
  1. Only Omar uses it.
  2. Its own app, at `joudy.lablo.net` (not `admin.lablo.net`).
  3. **TV orders (all 10 signed-config kinds) are sent only from his PC:** the panel drafts, he signs with `pnpm sign-config sign --in <file> --days 365`, then uploads. The signing seed never enters the panel.
  4. The first version covers every area, plus activation codes and their tracking, licences, one price book, strong login, TVs with their codes, blocking, and abuse detection.
  5. **TV ID only, no MAC addresses** (his choice after a comparison: don't re-argue it).
  6. Login: a passkey, an authenticator app (TOTP) as backup, and paper recovery codes.
  7. Each TV's latest country, its country history, and VPN signs (the address is never stored).
  8. Generated codes are readable in the panel (sealed to an admin key).
  9. The privacy text and earlier decisions may change where needed, through the legal release gate and counsel.
  10. The address is `joudy.lablo.net`.
  - **Engineering defaults (Omar can overrule):** reports in Cairo time with the week starting Sunday, both changeable in the panel's settings.
  - **Every production migration still needs his word**, each time. Claude never operates the panel against production. **Superseded for migrations** (2026-12-11 and 2026-12-12, "Definition of done" item 3): a migration needs his word only when it is destructive.
- [x] 94. **The admin panel (decision 21; spec `docs/design/admin-panel.md`).** **Done:** every part below is (checked in leg 668). About 27-34 legs. Starts after the steps 93 waited for (90b4, 90b5, 90c1, 90c2, 90e, 88). Each group is its own PR and follows the spec's "Verification" (per group, and its required tests, each able to fail on today's code) and "Assumptions to check in the legs". The CLI stays until the panel covers every command.
  - [x] 94a. **Base and login** (5-6 legs; done and live since leg 489): `apps/admin` (Next 16, own Vercel project), its boundary element (`test/lint-boundaries.test.ts`), the Access JWT check, the admin database, passkey + TOTP + recovery codes, sessions, step-up, audit, the `lablo_admin` role migration (NOLOGIN), CI's `admin` job added to `gate`, deploy. First check the spec's 94a assumptions (the lablo.net zone on Cloudflare; how roles are set up in production Neon). **Its code and tests can be built before Omar's setup; its deploy waits for his actions** (the Vercel project, DNS plus Cloudflare Access for `joudy.lablo.net`, the admin database, the `lablo_admin` password, enrolling his passkeys and TOTP): end that leg as needs-you then.
    - **The assumptions, checked (leg 479, 2026-12-11):**
      - **Cloudflare:** lablo.net's nameservers are Cloudflare's (`aragorn` and `vera.ns.cloudflare.com`). `joudy.lablo.net` doesn't resolve yet: the DNS record and the Access app are Omar's.
      - **Production Neon** (read only, `artifacts/479-tools/prod-roles.cjs`, gitignored): Postgres 17.12. The site logs in as `neondb_owner`, on both its direct and pooled URLs. That role has `CREATEROLE` and is a member of `neon_superuser`, which holds `pg_read_all_data` and `pg_write_all_data`. It owns all 17 tables. Database `neondb` grants CONNECT to PUBLIC. Roles: `cloud_admin`, `neon_service`, `neon_superuser`, `neondb_owner`, `token_roles`.
      - **What follows:**
        1. **The admin database is a separate Neon project**, not a second database in the site's project: `neondb_owner`, being in `neon_superuser`, can connect to every database of its own project.
        2. **`lablo_admin` is created by SQL in a migration**, run as `neondb_owner`. On Postgres 16+, the role that creates a role gets ADMIN on it, so Omar can later run `ALTER ROLE lablo_admin LOGIN PASSWORD …` as `neondb_owner`. **Never create it in Neon's console:** console roles join `neon_superuser`, which can write every table.
        3. **Roles are cluster-wide**, and local and CI servers hold several test databases. So `CREATE ROLE` sits in a `DO` block that skips a role that already exists.
    - **94a's parts** (leg 479; one PR for the whole group). The `plan-reviewer` pass (leg 479) found 11 gaps; each is folded into its part below as **Review:** lines.
    - [x] **94a1. The app's base and the Access check** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a2. The admin database and the `lablo_admin` role** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a3. Passkeys, TOTP, recovery codes and the setup token** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a4. Sessions, step-up, audit and the hardening** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a5. e2e, CI's `admin` job, the runbook and the PR** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94b. **Find and support desk** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94c. **TVs, countries, blocking and abuse** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94d. **Activation codes** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94e. **One price book** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94f. **Live config, home and reports** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94g. **Control room** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94h. **The rest** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).

### Phase 27: fewer server calls (Omar, 2026-12-13)
- [x] 97. **Sync pull and backup every 30 minutes, not 5** Done; details: [docs/relay-archive/phase-27-fewer-server-calls.md](docs/relay-archive/phase-27-fewer-server-calls.md).

### Phase 26: the UX pass (Omar, 2026-12-12)
- **Omar's decision (2026-12-12, a side session; relayed by inbox to leg 502):** he ran a UX audit of the TV app (store page, setup, watching, Settings, Help, profiles, trial and buying; English and Arabic; the desktop build against the mock), read 67 recommendations and chose **66 to build, S10 skipped** (hide a count of zero on the ready screen). His words: "send to relay to plan then add those". **Order:** "After the admin panel": step 96 starts once step 94 is done.
- **The spec:** [docs/design/ux-pass.md](docs/design/ux-pass.md) (leg 502; every item checked against the code at `e853ea8f`). Per item: today's code, the change, the expected result, the cons to guard against, the tests that fail today. Its "Rules for every part of step 96" apply to every part below, on top of standard done (phase 11). Grep the spec for an item id (`### W4.`) and read that entry only.
- **The audit's sources:** Lablo-docs `research/ux-audit-2026-12/` (the items Omar decided on in `decisions.html`, the findings in `report-A.md` … `report-E.md`).
- **Omar's questions:** the spec's "Omar's questions" (9, each with a recommended option) are in `Lablo-docs/omar-checklist.md` §2. A part whose question is still open when it starts builds the recommended option and says so in its progress row; the spec also lists the defaults Claude picked.
- **Waits on others:** S5, S6 and T5's wording on Omar's lawyer (built with draft text, `COUNSEL_PENDING` in `release:check`); V6 and every Arabic change on the native reviewer (step 46); W1, W9 and P4 on the TVs.
- [x] 96. **The UX pass (spec `docs/design/ux-pass.md`).** About 30-35 legs, 26 PRs. One PR per part, in this order (the spec's "The build order" table gives each part's needs and checks). Item ids go into the commit messages and progress rows. **Every part is merged and live (leg 641); only 96g5, the Samsung smoke, waits for a TV.**
  - [x] 96a. **main.js headroom** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96b. **One focus look** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96c. **The words** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96d. **Settings in sections** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96e. **A PIN without retyping the login** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96f. **Setup A: the source screen and the form** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96g. **Setup B: the end of setup** (U2, U10, S8, S9, S7). After 96e (U2 removes the setup's PIN step). A Samsung smoke of the new setup `[needs TV]`. **Done (leg 593):** PR #41 merged by the watcher (`117db4a7`, first CI run green); live: lablo.net serves the new build (new `/_next/static` chunks) with the site's mark byte-identical to before (the shapes now come from `@lablo/protocol/mark`), `/v1/health` ok. 96g5 (the Samsung smoke) stays open below.
    - **Split (leg 567, 2026-12-14):** five parts, built in this order, parked as one `96g.patch` (over `96abcdef.patch`) and one PR; each part re-parks it (`96abcdefg.patch` = all). Spec: `docs/design/ux-pass.md` U2 :166, U10 :175, S7 :184, S8 :193, S9 :202.
      - [x] 96g1. **U2 + U10, the done screens:** onboarding's done screen "Start watching" (`DONE_START` 0, primary, focused) and "Set a PIN now" (`done.setPin`, `DONE_SET_PIN` 1) when `asksPin`; `done.later` deleted; `done.pinNote` "You can lock channels with a PIN in {settings} › {parental}." (`settings.parental` moves to `en.ts`). **Beyond the spec (found leg 567):** Settings' two add screens show the same note and "Set a PIN"/"Later" (`pairing/pair-state.ts:96` `pairActions`, `settings/source-add.ts:42` `addActions`, labels `PairPage.tsx:35`, `SourceDialogs.tsx:134`), so they follow the same rule: "Done" first and focused, "Set a PIN now" second. A unit test: no `onboarding.*`, `done.*`, `loading.*`, `pair.*`, `restore.*` value says adult in any language (U10). e2e `parental-first-pin.spec.ts`, `e2e/onboard.ts` `toStartButton` and its users.
        - **Leg 567 (built, parked in `96g.patch`, 23 files over `96abcdef.patch`; `96abcdefg.patch` 242):** `DONE_START` 0 / `DONE_SET_PIN` 1 in `onboarding-state.ts`; `DoneScreen` always draws "Start watching" (primary) first, "Set a PIN now" (secondary, `action-1`) only with the prompt; the note takes `settings.title` and `settings.parental` (moved from `en-settings.ts` to `en.ts`; en-licence.test's source check agrees). Settings: `pairActions('done', _, true)` = `['close', 'set-pin']` (the `later` action gone; PairPage's `lead` = 0 when the first action is `close`), `addActions('done', true)` = `['done', 'pin']` ("Set a PIN now" secondary); both screens focus index 0, so OK on any done screen finishes. `SourceDialogs`' counts block is `source-add-result` now (it shared `source-add-done` with the Done button). Words ×4: `done.pinNote` (en "You can lock channels with a PIN in {settings} › {parental}.", ar "يمكنك قفل القنوات برمز سري من {settings} › {parental}.", fr "Vous pouvez verrouiller des chaînes avec un NIP dans …", es "Puede bloquear canales con un PIN en …"), `done.setPin` (en "Set a PIN now", ar "تعيين رمز سري الآن", fr "Définir un NIP maintenant", es "Crear un PIN ahora"). Tests: `catalogs.test.ts` (new describe: no setup key says adult in en/ar/fr/es; the note's two arguments; no `done.later`), `onboarding-state.test.ts`, `pair-state.test.ts` (new: OK on the done view closes with no pad), `pair-page.test.ts`, `source-add.test.ts`. e2e: `onboard.ts` `toStartButton` = focus on `done/actions/0`; `pairing-steps.ts` `closeDone(remote)` (no language: OK on `pair/actions/0`; 4 callers in `pairing(-api).spec.ts`); `parental-first-pin.spec.ts` (`pinNote(words)`, the button words and classes, "Start watching" right of "Set a PIN now" in Arabic, the walk to the pad goes RIGHT/LEFT first, the en-XA walk); `sources-manage.spec.ts` (Done primary, Set a PIN now secondary, OK closes); `sync-tvs-api.spec.ts` (to `done/actions/1` first). **Green:** lint, typecheck, whole `pnpm test` (605 files, 21,789 tests), `build:tv` (main.js 469.4/500, onboarding.js 22.1, settings.js 181.7/200 KB), chromium e2e parental-first-pin, sources-manage, pairing, onboarding, licence-never-online, licence-no-trial, m3u-upgrade, parental-phone 44/44; mutants 8/8 by their named tests (`artifacts/567/mutants.py`; M5 by sources-manage, M8 by parental-first-pin). Shots looked at: `parental-first-pin-done-ar` (Start watching on the right, primary), `parental-first-pin-pair-en`. **Not run locally (CI's e2e:web):** `pairing-api`, `licence-no-trial-api`, `sync-tvs-api`. Parked with `artifacts/567/park.sh` (F = HEAD + 96abcdef equals the parked one; HEAD + 96abcdefg and F + 96g both rebuild the tree).
        - **Native review (step 46):** `done.pinNote`, `done.setPin` in ar/fr/es. (The Arabic "›" between the two names renders as "›", as in the older `licence.codeElsewhere`; the reviewer may want "‹" or the word "ثم".)
      - [x] 96g2. **S8, errors that say what to do next:** `error.auth` words, the draft's `named`, `loading.titleYours`/`loading.failedYours`/`done.bodyYours`, `retryFirst(code)` in `load-text.ts` (focus and primary on onboarding's, Settings' and the pair page's failed screens).
        - **Leg 568 (built, parked in `96g.patch`, now 37 files over `96abcdef.patch`; `96abcdefg.patch` 250; copies in `artifacts/568/`):** `load-text.ts`: `retryFirst(code | 'refused')` (network, http, other, storage), `failedLead` (0 "Edit details"/"Show a new code", 1 "Try again"), `sourceText(t, 'loading'|'failed'|'done', name, named)`. `form.ts`: `SourceDraft.named?` (`false` only when no name was typed or sent; absent = named, so stored sources' drafts and old fixtures read as named) and `isNamed`; `checkForm` and `pairDraft` set it (an unnamed phone file too). Onboarding: `FailedView` (new, hook-free, exported) draws the lead primary, `onboarding-state` focuses `failedLead`; the done body has `data-testid="done-body"`. Settings: `addLead(view, code)` in `source-add.ts` (focus and primary; the refused view's "Edit details" is primary now), `AddForm.named`, `addTitle` in `SourceDialogs.tsx`: **beyond the spec**, the failed view's title moved into the page's h1 (`source-add-title`) and the hint holds only the error (it read "Couldn't add X The provider…" with no stop). Pair page: `pairLead(view, file, pin)` in `pair-state.ts` (focus and primary), `PairContent`/`Message`/`titleOf` take `named`. Words ×4: `error.auth` gets "Check them against your provider's message; capital letters matter." (ar "طابِقهما مع رسالة مزوّد الخدمة، مع مراعاة الأحرف الكبيرة والصغيرة.", fr "Comparez-les au message de votre fournisseur; les majuscules comptent.", es "Compárelos con el mensaje de su proveedor; las mayúsculas y minúsculas cuentan."), `loading.titleYours` (Adding your source / جارٍ إضافة مصدرك / Ajout de votre source / Agregando su fuente), `loading.failedYours` (Couldn't add your source / تعذّرت إضافة مصدرك / Impossible d'ajouter votre source / No se pudo agregar su fuente), `done.bodyYours` (Your source is ready. / تمت إضافة مصدرك. / Votre source est prête. / Ya puede usar su fuente.). Tests: `load-text.test.ts` (retryFirst per code, sourceText en/ar), `failed-view.test.ts` (new: titles, auth words, variants per code), `onboarding-state.test.ts` (focus per code, refused → 0), `form.test.ts`, `pair-draft.test.ts`, `pair-state.test.ts` (focus per code), `pair-page.test.ts` (one primary per view, "your source"), `source-add.test.ts` (focus, `named`, `addLead`, `addTitle`), `source-login.test.ts`, `helper-add/-requests.test.ts` (drafts carry `named`). e2e: `onboarding.spec.ts` (auth: words, action-0 primary, "your source" title; done "Your source is ready."; **new test** a link on port 9 → network: focus `loading/actions/1`, primary, "Couldn't add Den", OK retries), `config-blocklist`/`config-modes` (titles), `pairing.spec.ts` (Arabic auth words, an unnamed file's titles), `sources-manage.spec.ts` (Edit details primary, `source-add-title`), and e2e:web `pairing-api.spec.ts` (auth words, primary) and `backup-logins.spec.ts` (`refused` words). **Green:** lint, typecheck, whole `pnpm test` (606 files), `build:tv` (main.js 470.3/500, onboarding.js 22.3, settings.js 182.1/200 KB), chromium e2e onboarding, config-blocklist, config-modes, pairing, sources-manage (all pass). Shots looked at: `onboarding-ar-SA-failed`, `sources-add-failed-ar-SA`. **Not run:** mutants (the context check came first: the 96g PR leg lists and runs them: `failedLead` → always 0, `retryFirst` without `storage`, `isNamed` → always true, `addLead` failed → 0, `pairLead` failed → last), and e2e:web `pairing-api`, `backup-logins` (CI's `web` job).
        - **Native review (step 46):** `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` in ar/fr/es.
      - [x] 96g3. **S9, a moving bar:** `ProgressBar value={null}` indeterminate (transform/opacity, still under reduced motion), `LoadProgress.kept` → `loading.guideCount` (plural, six Arabic forms), `loading.slow`; onboarding, pair and Settings' add screens.
        - **Leg 569 (built, parked in `96g.patch`, now 46 files over `96abcdef.patch`; `96abcdefg.patch` 256; copies and `park.sh` in `artifacts/569/`):** `ProgressBar.value: number | null`: `null` adds `is-indeterminate`, no `aria-valuenow`, no width; CSS: a 30% fill centred by `margin: 0 auto`, `z-progress-pulse` (scaleX 0.4→1, opacity 0.5→1, 1.4 s), `animation: none` under `[data-tier='low']` (the app has no other reduced-motion switch). `LoadProgress.kept?` (guide phase only; absent elsewhere, so old fixtures need nothing): `engine-loader.ts` sums each guide's latest `EpgProgress.kept` by `epgSrc` (the first guide report carries `kept: 0`). `load-text.ts`: `phaseText(t, phase, items, kept = 0)` (guide: `loading.guideCount` once `kept > 0`), `loadFraction(progress)` (null with no length), `slowPhase` (download, guide). The three screens pass `loadFraction` (the pair page's bar passed 0 before; it has `testId="pair-progress"` now), show `loading.slow` under the status (`load-slow` in `onboarding__note`, `pair-slow` in a new muted `.pair__slow`, `source-add-slow` as `settings__hint sources__slow`), and put `data-kept` on the status. Words ×4: `loading.guideCount` (en "Loading the guide: {n, plural, one {# programme} other {# programmes}}", ar zero "لا برامج بعد" / one "برنامج واحد" / two "برنامجان" / few "# برامج" / many "# برنامجًا" / other "# برنامج", fr "Chargement du guide : … émission(s)" with U+00A0 before the colon, es "Cargando la guía: … programa(s)"), `loading.slow` (Big lists can take a minute. / قد تستغرق القوائم الكبيرة دقيقة. / Les grandes listes peuvent prendre une minute. / Las listas grandes pueden tardar un minuto.). Tests: `components.test.ts` (indeterminate; 0 stays determinate), `load-text.test.ts` (count en/ar, `loadFraction`, `slowPhase`), `engine-loader.test.ts` (two guides summed; `kept: 0`/`7` in the Xtream walk), `pair-page.test.ts` (null bar, slow line per phase, the count, `data-kept`); catalogs.test checks the plural forms by itself. e2e: new `e2e/load-looks.ts` (`recordLoad`/`loadSeen`: phases, bar looks `moving`/`filled`/`empty`, `slow`, the most programmes counted), used by `onboarding.spec.ts` (its mock now runs on the real clock, so the guide keeps programmes: `kept.n > 0` and the count's words), `sources-manage.spec.ts` and `pairing.spec.ts` (download:slow, guide:moving, guide:slow, never guide:empty). **Green:** lint, typecheck, whole `pnpm test` (606 files), `build:tv` (main.js 470.9/500, onboarding.js 22.4, settings.js 182.2/200 KB), chromium e2e onboarding, sources-manage, pairing 26/26; mutants 8/8 by their named tests (`artifacts/569/mutants.py`; M6 by onboarding.spec's count, M8 by sources-manage's `guide:empty`). Looked at (a throwaway spec holding `/xmltv.php`, deleted): en and ar guide phase (centred fill, the muted line under the status, mirrored in Arabic), `tier=low` computed `animation: none`. **Not pinned by a test:** Settings' programme count (its walk adds the same panel again, so the guide is stored and not due; the line is the shared `phaseText`).
        - **Native review (step 46):** `loading.guideCount`, `loading.slow` in ar/fr/es.
      - [x] 96g4. **S7, the mark and the step dots:** `packages/protocol/src/mark.ts` (web's `mark-shapes.ts` imports it), the mark + "Lablo" on the language screen, `StepDots` (5) on every onboarding screen; every `checkScreen` look, text-fit and engines shots change.
        - **Leg 570 (built, parked in `96g.patch`; copies, `park.sh` and `mutants.py` in `artifacts/570/`):** `@lablo/protocol/mark` (`MARK` shapes + `MARK_NAME` 'Lablo', pure data; package `exports` and eslint's entry-point list), `apps/web/src/ui/mark-shapes.ts` imports and re-exports `MARK` (its looks and `markSvg` stay). `onboarding-state.ts`: `SETUP_STEPS` = 5, `setupStep(screen)` (language 1, disclaimer 2, consent 3, done 5, everything else 4: source, form, loading/failed, pair, restore-code). `OnboardingApp.tsx`: `StepDots({ step })` (exported: five `onboarding__dot` spans, `is-done` before, `is-current` (a 40 px accent pill), `aria-hidden`, `data-testid="step-dots"`, `data-step`), drawn by `OnboardingScreen` as `<main>`'s first child from `setupStep(under)` (the exit dialog shows its root's step; the PIN pad has none); `BrandMark` (inline SVG from `MARK`, `currentColor` outline, `onboarding__mark-dot` filled with the accent, + "Lablo"; `dir="ltr"` and `translate={false}`: a lockup, unmirrored) first in `LanguageView`. CSS: `.onboarding` is a centred **column** now (the dots sit right over each panel; nothing moved to absolute), dots with `margin-left` (rtlcss mirrors; in flow, so Arabic's first dot is on the right), `.onboarding > .pair { flex: none }` (the pair page's `flex: 1` is for Settings' column: under the dots it would stretch), the mark 72 px with symmetric margins (nothing for rtlcss to flip). `test/ui-tokens.test.ts`: `.onboarding__dot.is-current` joins the small accent marks. Layout boxes (`e2e/onboarding.spec.ts` `layout()` and `tools/engines/src/onboarding.ts` `LAYOUT_BOXES`, kept equal by `test/engines-onboarding.test.ts`) add `.onboarding__steps, .onboarding__mark`. Tests: `language-view.test.ts` (the mark first, its shapes from protocol, `ltr`/untranslated; `setupStep` per screen; `StepDots` 1-5). e2e: `onboarding.spec.ts` `dots()`/`expectStep(page, n)` (five dots, the current one at n-1 filled with the computed `--color-accent`, above the panel's box): language 1 (+ the mark visible, "Lablo", above the first title; Arabic's dots right to left), disclaimer 2 (no mark), consent 3, source 4, form 4, done 5, the auth failure 4; `pairing.spec.ts` (onboarding's pair screen 4, dots above `pair`), `backup-code.spec.ts` (`toCodeScreen`: 4). **Green:** lint, typecheck, whole `pnpm test` (606 files; the tokens list fixed after), `build:tv` (main.js 470.9/500, onboarding.js 23.5 KB), chromium e2e onboarding 15/15, pairing + backup-code 7/7, text-fit en/ar/fr/es normal 4/4, `verify:engines` 13/13 on chrome68 (shot `onboarding-chrome68-tizen-ar-form`: the dots right to left there too); mutants 10/10 by their named checks (`artifacts/570/mutants.py`; M2, M8-M10 by the onboarding e2e). Shots looked at: `onboarding-ar-SA-language` (mark + Lablo, the current dot on the right), `onboarding-en-US-form` (dots centred over the left-aligned panel), `pair-file-loading-en`, text-fit `fr-normal-onboarding-types` (the tallest setup screen fits). **Not pinned:** `.onboarding > .pair { flex: none }` (with `flex: 1` the pair page's box fills the column and its content moves to the top; no test reads that).
      - [ ] 96g5. **The Samsung smoke of the new setup** `[needs TV]` (memory: never ask Omar to act at a TV).
      **Next part:** 96g5, the Samsung smoke `[needs TV]`: over `96abcdefg.patch` once the TV answers (memory `iptv-samsung-tv.md`), else after 96g's PR. 96g1-96g4 are built. (Leg 570, 01:50Z: the PC was on the home Wi-Fi, 192.168.4.x, and no host there answered on port 8001; the Samsung lives on Omar's phone hotspot.) **When 96g is whole:** after 96f's PR is merged, `git apply` `96g.patch`, re-run lint, typecheck, `pnpm test` and `build:tv` on the new main, commit, open the PR (the engines job runs if S7 changed the walks' shots), then tick 96g.
      **Leg 576 folded four stale tests into `96g.patch`** (found by 96i3's runs; `96abcdefg.patch`, `96abcdefgh.patch` and `96abcdefghi.patch` re-made with them, `96h.patch` unchanged; `artifacts/576/park.sh`): 96g1 put "Start watching" first on the done screen and "Set a PIN now" second, so three key walks that pressed RIGHT, OK for the old "Later" opened the PIN pad: `tv-bundle.spec.ts` (onboarding from file://, both platforms), `no-production.spec.ts`, `start-throttled.spec.ts` now press OK on "Start watching". 96g4's step dots move the form down, so the first field now reaches 17 px into the keyboard panel's gap and is lifted: `keyboard.spec.ts`'s "A field high on the screen stays where it is" now pins a smaller lift than the password field's (no lift above the gap stays unit-tested in `screen-keyboard.test.ts`). Green on the whole tree: tv-bundle + no-production 16/16, throttled start 1/1, keyboard 3/3.
    - **Leg 593:** applied over 96f (PR #40); lint, typecheck, `pnpm test` (606 files, 21,871 tests), `build:tv` (onboarding.js 23.5, settings.js 182.2/200 KB), chromium e2e backup-code, config-blocklist, config-modes, keyboard, no-production, onboarding, pairing, parental-first-pin, sources-manage, tv-bundle (58/58) and e2e:web backup-logins, pairing-api, sync-tvs-api (13/13) green; start-throttled, text-fit and the engines walks left to CI. 96g2's mutants (listed by leg 568, `artifacts/593/mutants.py`, one control) 5/5 killed by their named tests: M1 `failedLead` always 0 (load-text "retryFirst and failedLead", pair-state's add path), M2 `retryFirst` without `storage` (the storage rows of load-text, onboarding-state, pair-state, source-add), M3 `isNamed` always true (pair-draft, source-add's `named`), M4 `addLead` failed → 0 (source-add "says why a load failed…"), M5 `pairLead` failed → the last button (pair-state's add path per code). **96g5 stays open** as a `[needs TV]` sub-step (rule at "`[needs TV]` sub-steps" above): 96g is ticked without it.
  - [x] 96h. **The trial chip and its warnings** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96i. **The tip system and "What's new"** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96j. **The welcome tour, the prayer offer, the key hints** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96k. **Buy first, the offline lock, how to pay** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96l. **A second TV and the licence words** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96m. **"Your TVs" and what One covers** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96n. **The info bar, icon names, the sleep timer** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96o. **Live pause and rewind shown, Arabic "behind live", colour keys** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96p. **Home's buttons, search results, recent searches** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96q. **Home's "Get more from Lablo" and "Follow" on a programme** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96r. **Help as "how do I…", Help that does the step** Done; details: [docs/relay-archive/step-96-finished-parts.md](docs/relay-archive/step-96-finished-parts.md).
  - [x] 96s. **Settings hints, value cues, empty pages** (G2, G3, G4). The phone's catalogs change: lablo.net deploys on merge. **Done:** PR #53 merged 2026-12-15 (`eff3d16c`); live check in leg 622: the repo private, Vercel green, `/v1/health` 200, lablo.net/h's scripts say "Settings › Family helpers" twice and "Trusted phones" nowhere.
    - **Built in leg 618 (2026-12-15), not committed** (PR #52 was still open; a copy is `<rd>/96s.patch`). Typecheck and lint green, the settings and lazy unit tests green (54 files); the new behaviour has no tests of its own yet.
      - **G2, words:** the nine hints, `viewers.intro`, `remote.what` (E8) in en/ar/fr/es. "Trusted phones" is "Family helpers" / «مساعدو العائلة» / "Aide des proches" / "Ayudantes de la familia" on the TV and in the phone's `remote.helperFull` and `helper.tvs.forgetBody`. French keeps "téléphone de confiance" for a phone itself. The listing's and home page's "a family member's trusted phone" wait for 96z (K2).
      - **G3, chevrons:** `settings/stepped-value.tsx` (`steppedValue`), `valueEnds`/`endsOf`/`switchEnds`/`stepOf` in `player-settings.ts`, `prayerValueEnds`/`timeValueEnds` in `prayer-page.ts`, CSS `.settings__choice`/`.settings__step`. LEFT/RIGHT now step Parental's "Lock adult groups" (`press` in `parental-page.ts`: the PIN asked as for OK) and Backup's two switches (`backup-state.ts`: "Off" asks its question as OK does). With the pointer in use the back chevron hides and the other never dims (a click is OK, which only goes on).
      - **G4, empty pages:** `settings/empty-page.tsx` (`emptyPage`: the words in the middle over a button, test ids `<page>-none`, `-intro`, `-lead`), a zone `actions` on both pages (`REMINDERS_LEAD`, `HELPERS_LEAD`) and a `lead` signal. "Open the guide": the page and Settings close, then `nav.handle('GUIDE')` (Home closes itself first); hidden unless main's `guideReady` (the live list is ready). "Open Phone remote" opens over the page, which reads its phones again once it is back on top; the tip `helper-after-remote` is marked known there instead of shown (`afterClose`'s third argument in `lazy/tips-file.ts`).
    - **Leg 619 (2026-12-15), not committed either** (PR #52 failed its first CI and runs again; `<rd>/96s.patch` is the whole of 96s now, tests included):
      - **Unit tests written**, 58 files green under `settings`, `lazy`, `i18n` and `test/family-helper-words.test.ts` (new: the phone's two strings name the TV's row in four languages). `valueEnds`, `prayerValueEnds` and `timeValueEnds` are checked against the keys themselves, every row and value, both directions.
      - **Fixed on the way:** "Family helpers" whose second read fails (back from "Phone remote", or after a removal) left a button or a row to press that was off the screen; the zones empty now (`helpers-page.ts`, `read`).
      - **e2e written and green:** `reminders-page.spec.ts` (the button, the guide from the live list and from Home: Back from the guide lands on `live/channels/0`), `player-settings.spec.ts` (chevrons, 0.4 at the end, mirrored in Arabic, the pointer; three locales). Screenshots looked at: `settings-player-chevrons-ar`, `reminders-none-en`.
      - **e2e written, NOT run:** `phone-remote-api.spec.ts` (the empty page's button in the helper's question test; a new test "Family helpers with none", project `tv-helpers`: needs `build:web`), and `text-fit.spec.ts`'s one changed focus path.
    - **Leg 620 (2026-12-15): finished and committed (`2a219732`), the PR next.**
      - **text-fit** (four languages, both sizes) found three strings cut at Larger text: French "Ouvrir Télécommande par téléphone" (now "Ouvrir la télécommande"), Spanish `groups.intro` and `viewers.intro`; all shortened, with French `groups.intro` (30 px left of 1,728). The values that lost 64 px to their chevrons all fit. Shots looked at: helpers, player, backup, parental, prayer, prayer's time, groups, viewers, accessibility.
      - **e2e green:** 87 tests of the 22 specs the change touches (groups, viewers, backup, parental, prayer, licence, connection, settings, reminders, player settings, tips, help); on the phone 35 of 36, "Family helpers" with none included. The one failure (`helper-no-plaintext`, ar-SA) was the local relay's log store seconds behind with both projects on it: 4 of 4 alone, and its wait is 30 s now (the same wait in `relay-no-plaintext`).
      - **"Trusted phones"** is "Family helpers" in both store submissions, `web.md`, the comments and the test titles. The decision records (ADR-017, architecture.md) keep the old name as history.
      - **Mutants 52 of 52 killed** (`<rd>/mutants-96s.py`), each by its named test or one of the same rule. One survived first: the test for the TV's own picture modes used "Stretch", last in every list; it uses "Zoom" now. Two tests added for the next opening of both empty pages.
      - Typecheck, lint, the whole `pnpm test` (621 files), `test:web` (32), `build:tv`, `build:web` green. **Sizes (Tizen):** main.js 489.2 of 500 KB; **settings.js 190.2 of 200 KB (+3.0)**: 96t adds about 2 KB, so look at the size before 96u and after.
  - [x] 96t. **A simpler Prayer times page** (G5).
    - **Built in leg 621 (2026-12-15), not committed** (PR #53 was still in CI; `<rd>/96t.patch` is the whole of it, tests included). Done: the rows' new order with "Alert for all prayers" and "Calculation" (its own screen, `prayer-calc`), each prayer's line ending with its alert, the far-north rule by latitude, "No change", the no-city line, the city picker's suggestions, four languages; their unit tests, typecheck and lint green; `hijri`, `prayer-alerts` and `prayer-off` e2e moved to the new rows and green (7 of 7).
    - **Decided while building:**
      - From "Mixed", LEFT gives Off, OK and RIGHT give Notice (`nextValue` alone would have given Off for all three, so one OK would have wiped the alerts). Each prayer keeps its own pause or mute length.
      - The far-north row also shows below 48 degrees while a rule is stored: core applies a stored rule at every latitude, so hiding it would leave times moved by a setting nobody can see.
      - "Calculation"'s page says the five prayers' times above its rows (not in the spec): the method's effect was visible on the old page.
      - A Saudi TV's suggestions start with Jeddah, then Riyadh: that is the book's population order (the spec expected Riyadh first).
    - **Finished in leg 622 (2026-12-15):**
      - e2e: `prayer-settings.spec.ts` moved to the new rows, with "Alert for all prayers" (the five lines, "Mixed", one write), "Calculation"'s page and its times, and a second test on a Saudi TV (eight cities suggested, the first picked; Oslo's far-north rule, kept on show for Makkah); the text-fit walk with the new page, the longest method and a prayer's longest line (12 of 12; every new string fits one line at Larger text in four languages).
      - **Mutants 48 of 48 killed** (`<rd>/mutants-96t.py`), each by its named test.
      - Lint, typecheck, the whole `pnpm test` (621 files), `build:tv` green. **Sizes (Tizen):** main.js 489.3 of 500 KB; **settings.js 192.3 of 200 KB (+2.1)**; cities.js 114.3; the query worker 149.7 of 150 KB (unchanged: **96u's `startAs` needs room there first**).
      - docs/architecture.md, "Built in step 96t".
    - **Merged and live** (leg 623, 2026-12-15): PR #54, merge commit `1d2b791c`; repo private, Vercel green, health 200.
  - [x] 96u. **A PIN for adult profiles** (F2).
    - **Split in leg 623 (2026-12-15); one PR for all of it. 96u1 must not ship without 96u2 and 96u3**: without the switch a parent can't turn it off, and without 96u3 a parent who forgot the PIN is locked out of the app.
    - [x] 96u1. **The rule, the worker and the picker** (leg 623).
      - `asksAtStart(doc)` (`packages/data/src/viewers.ts`) is the one rule: a PIN, `parental.adults` not `false`, a readable kids viewer. `setViewer(id, pin?, chosen?)` applies it in the query worker (strict by default; the viewer already watching is kept without a write, so a full TV still starts); `who.ts` applies it on the tiles.
      - **Every path into an adult's session, its guard and its test:** the stored adult's tile and another adult's (the pad at once; `who.test.ts`, `who.spec.ts`); Back (stays on the tiles); a viewer gone, a switch or a read that fails (stays); the adult asked for gone while the pad is up (no PIN was checked: stays); startup.js not loaded (`startUnasked`, `lazy/startup-file.ts`: the first kids viewer, retried every 3 s while the worker fails); the header's and the lock card's "Who's watching?" (a plain start: asks); another TV turning the switch off or on (the sync register `adults`).
      - **Decided while building:** only the starts an adult's own session makes carry the one-shot mark (`?chosen=1` from Settings › Profiles on one ↔ several; `?restored=1` counts too: Settings' "Restore it" or a typed backup code). Parental's `restart` (Back on the pad after the TV was hidden) does **not**, against the spec: whoever presses Back there didn't give the PIN.
      - Not a start, so unchanged: the TV woken from standby with the app still open stays in the adult's session.
    - [x] 96u2. **The switch and who is watching** (leg 624).
      - **Parental control:** "Ask the PIN for adult profiles" under "Lock adult groups", only with a PIN and a kids profile (`parentalRows(pin, kids)`, the viewers read raw); OK or LEFT/RIGHT, the PIN once a visit; no screen reads again. `failed` is now the change that didn't take (`'adult' | 'adults' | 'group'`), so only its own row or "Locked groups" says so.
      - **Profiles:** `viewers.introPin` in place of the intro while `asksAtStart` (a full TV's line and a failure come first).
      - **The header (live and Home):** the circle of the viewer watching, as the picker's tile draws it (`live/viewer-badge.ts`: `badgeOf` reads the profile raw, `createViewerBadge` reads after the first paint, after each change on Profiles, and after a sync); a person until it is read. `viewerMark` moved there from `WhoApp.tsx`.
      - Tests: `parental-page`, `parental-view`, `viewers-page`, `viewers-view`, `viewer-badge`, `live-state`, `home-state`; e2e `parental-settings` (the switch off and on and the next start; the fit at Larger text in four languages), `viewers-page` (the line; the circle follows a colour with no start again), `who-switch` (the circle equals the picker's, live and Home).
      - Sizes (Tizen): main.js 491.9 of 500 KB (+1.1), settings.js 192.0 of 200 KB, startup.js 27.6, the query worker 149.9 of 150 KB (unchanged).
    - [x] 96u3. **"Forgot your PIN?" at the picker** (leg 625; `cc4375d6`, `b421163e`). Not in the spec: Settings, the only way to a new PIN, is an adult's, and every adult's start asks for it.
      - **The button** under the tiles, where a tile can ask the PIN (a PIN, and the start asks or the kids profile watched last): `who.ts` `WHO_FORGOT`, `loadCheck`. settings.js loads (`CHECK_LOADING`) and gives `openPinCheck` (`settings/PinCheckStart.tsx`): Settings' check (the login typed or from the phone, or the phone's file again) on the picker's navigator. Its match opens the pad for a new PIN; then the tiles and "PIN changed.".
      - **The eighth path that sets a PIN** (the seven: `docs/relay-archive/step-96-finished-parts.md:35`; all of them set it in an adult's session). The worker refuses it from a kids session unless `setPin(pin, proven)`; only `who.ts` passes `true`, only its `forgot` opens `choose`, only after the match. The `editProfile` handler can't pass it. Tests: `query-kids`, `tv-data-engine`, `who.test`.
      - **Nothing to check (decided here):** an adult's start asks no PIN while nothing on the TV can play (no source with its login or link, and no catalog: `QueryService.playable`), as before 96u, so a TV installed again without its logins isn't locked. Leaving a kids profile always asks. The picker's dialog then says: try an adult profile, else remove Lablo and install it again (`pinCheck.noneStart`, four languages). A free new PIN there was refused: it would sync to the home's other TVs.
      - So an adult's tile asks the worker first and opens the pad on its `pin` (96u1 opened it at once).
      - **Room:** core-js's `.at` and `RegExp.flags` left every bundle (`UNUSED_POLYFILLS`): fields with those names had pulled them in.
      - Checked: the whole `pnpm test` (622 files), typecheck, lint, `build:tv`; e2e who (new: en and ar at Larger text), who-switch, viewers-page, parental-login, -phone, -settings, -first-pin, kids (36 tests). The phone's match at the picker is not walked end to end (only that its screen opens and closes).
      - Sizes (Tizen): main.js 489.6 of 500 KB (-2.3), settings.js 192.7 of 200, startup.js 28.8, the query worker 148.7 of 150 (-1.2).
    - [x] 96u4. **Proved and sent** (leg 626).
      - **Mutants 126 of 126 killed** (`<rd>/mutants-96u.py`), each read. Tests added for what the list found bare: a source whose first load never finished is no catalog; the mark `chosen` through the engine, and one inside a source's own address; a pick after a viewer went; "Forgot your PIN?" before the viewer stored is known; settings.js not loading there (e2e, both languages); the phone's screen really drawn there; a failed call said on its own row; "Locked groups" silent on a switch's refusal; the header's circle after a sync (`sync-tvs-api` 81g4).
      - Not covered by a test: main's retry every 3 s when startup.js isn't loaded and the worker fails too (the unit test proves `startUnasked` rejects; the timer is main's).
      - `verify:engines --self-test` green (44 runs, 31 seeded failures caught); lint, typecheck, the whole `pnpm test` (622 files), and the e2e of the five specs touched (24), `sync-tvs-api` 81g4. Sizes as in 96u3.
      - architecture.md "Built in step 96u"; CLAUDE.md and tv-build.md say `.at()` has no polyfill.
    - **Merged and live** (leg 627, 2026-12-15): PR #55, merge commit `471eefa9`; repo private, Vercel green (both projects), health 200.
  - [x] 96v. **A kids profile in one flow, "+ Add" on Who's watching** (F1, F4).
    - **Built in legs 627 and 628 (2026-12-15), all committed** (`22423a73` data, `0dd93df1` app and e2e, then the PIN before a new kids profile's allow-list); the mutants, `verify:engines`, the docs and the PR are left.
    - **Built:**
      - Data: `add` takes `kind` (`kids` refused while no PIN is set); the query worker's `addViewer(id, name, colour, pin?)` asks the PIN itself with a PIN and a kids profile in the household, from a kids session and from an adult's, whatever "Ask the PIN for adult profiles" says.
      - Profiles: "Add a kids profile" under "Add a profile"; name, then the login check and a first PIN while none is set, then one `add`, then "What they can watch" by itself (also after "Set as kids"), after the PIN unless it was set in the same go (a kids profile starts with no PIN, so what it may open outlives the adult session); "Choose what {name} can watch. Nothing is allowed yet."; a kids row's line counts what is allowed.
      - Parental control: "Kids profile" above "Forgot your PIN?" (and under "Set a PIN"): opens Profiles on the kids profile or on "Add a kids profile"; Back reads the page again, the focus still on that row.
      - The picker: "+ Add" last while there are fewer than five profiles; the pad first (also right after an adult's own restart), then the name form (`startup/name-form.ts`, shared with Profiles), then the new tile with the focus.
      - The kids tip's words; four languages.
      - Against the spec: never six tiles or seven rows (an "Add" shows only while there is room), so no width or `VIEWER_ROWS` change.
    - Checked: typecheck, lint, the whole `pnpm test` (622 files), `build:tv`; e2e viewers-page, who (13), who-switch and parental-login. Sizes (Tizen): main.js 489.7 of 500 KB, settings.js 193.1 of 200, startup.js 31.6, the query worker 149.1 of 150.
    - **Leg 628:** Parental control's rows scroll with Larger text (five of six in view); the "+" on a focused "Add" circle reads (it was dark on dark, on Profiles too); e2e in en and ar with Larger text: the kids profile end to end, Parental control's row there and back, "+ Add" on the picker with and without the PIN, five profiles. Green: the whole `pnpm test` (before the last fix; `startup` alone after it), typecheck, lint, `build:tv`; e2e viewers-page, who (x3), parental-settings, -phone, -first-pin, -login, kids, text-fit, who-switch, and 81g4 of sync-tvs-api.
    - **Leg 629:** 122 mutants, all killed, after six test gaps were filled (the worker's PIN with the switch off, the page closed while the first PIN is set, the engine's `addViewer`, OK while an add is on its way, the picker not ready or gone, Settings' own row after Parental control's). `verify:engines --self-test` green (44 runs); the whole `pnpm test` (622 files), typecheck, lint; e2e who, viewers-page and parental-settings. architecture.md "Built in step 96v".
    - **Leg 631:** PR #56 merged (`192727c4`), the deploy and the health address green, the repo private. No part of it runs on lablo.net: the TV app ships with the next store build.
  - [x] 96w. **Who's watching introduced once, and avatars** (F5, F6). Avatars drawn in code (original shapes and initials), no outside artwork.
    - **Read and designed in leg 629, nothing built.** Avatars (F6) first, because the intro's tiles draw them too. Order: data, art, Profiles, picker, then F5.
    - **F6, data** (`viewers.ts`): `Viewer.avatar?: number` (0 to 15; absent: the letter), written in the reader (`viewersOf`'s main viewer and `readViewer`) and by a `ViewerChange` `{ op: 'avatar'; id; avatar: number | null }` (any viewer, as `colour`; `null` takes it off; the same one again changes nothing). One exported helper that sets or deletes the field serves the reader, the change and the sync.
    - **F6, sync** (`sync-viewers.ts`): `avatar` in `viewersValues`' item fields and in the `main` register, each only when set; `applyViewers` sets or deletes it on both. The query worker has 0.9 KB left (149.1 of 150): check its size first.
    - **F6, screens:** `startup/avatars.tsx` (16 inline SVGs, `currentColor`); "Picture" after "Colour" in the menu (the action lists pinned in `viewers-page.test.ts` change); a dialog as the colours' one, but a 4 x 4 grid zone with "None" first. Draw it in `WhoApp.tsx`'s tile and `ViewersPage.tsx`'s row, in place of `viewerMark`. The header (main.js) keeps the letter.
    - **F5:** the spec in `docs/design/ux-pass.md` stands; `createWho` ends at once with one viewer (`who.ts`, `if (list.length < 2) finish(profile)`), which is where the intro goes.
    - **Leg 630 (partial):** F6 built and green, then uncommitted until #56 merges (`<rd>/96w-f6.patch`); its mutants, engines run, docs, e2e who and sync-tvs-api are left. F5 is designed in the handover, not built.
    - **Omar, 2026-12-15 (leg 631):** he didn't like the plain pictures: "boy man women girl old people and some animals all colorful and funny", "keep the older ones". He was shown 16 faces drawn for Lablo (set A) beside Microsoft's Fluent Emoji (set B, MIT) and said "keep those and proceed": set A first (0 to 15), the 16 plain shapes after (16 to 31). `VIEWER_AVATARS` is 32.
    - **Leg 631 (partial), `9024f5b9`:** F6 with the new pictures (nine to a row, four rows, the wide dialog) and F5, the intro, both built. Green: the whole `pnpm test` (622 files), typecheck, lint, `build:tv` (main.js 490.1 of 500 KB, startup.js 47.1 of 200, the query worker 149.4 of 150); e2e viewers-page, who, tv-bundle, no-production.
    - **F5 as built:** main's `introDue` at onboarding's `finish` (one viewer, no mark `who-intro`, no lock); `createWho`'s `intro`; "Start watching" is the zone `start`; OK on "Me" renames; a second viewer makes it the usual picker; `tips.claim('who-intro')` takes the start's one tip. The dev server and the test copy need `?intro=on`; store builds always show it.
    - **Leg 632 (partial), `0382bea5`:** `e2e/who-intro.spec.ts` (en and ar, seven tests: the intro, "Me" renamed, "+ Add", the mark, Larger text, no tour in its start, the no-trial lock, two profiles), in part `e2e 2/4`; `playOnce` and `startAfterPlay` moved to `e2e/play-steps.ts`. The engine walks (onboarding, backup, code) take the step `who-intro`, measured by `WHO_BOXES`. The intro was looked at on screen in both languages: fine. Green: the whole `pnpm test` (622 files), typecheck, lint, `build:tv`, e2e who-intro and tips; `verify:engines` (all six walks pass; the self-test caught its 31 seeds before the code walk was fixed in the next commit: after "Not now" a store build shows no intro).
    - **Leg 633:** the rest. `start-throttled`, text-fit, `sync-tvs-api` (its walk through a profile's menu counts "Picture" now; pictures checked across two TVs), and the intro in French and Spanish. All 63 mutants killed, each by the check it was listed for, after two gaps were closed (D6: the focus grid's nine columns; E4: the first choice stays the letter). H9's first kill was false: the test pressed OK before the new tile was there, so it waits for the tile now. architecture.md "Built in step 96w".
  - [x] 96x. **The phone** (P1, P2, P3, P4). `verify:web`, `test:relay`, `load:relay`; P3 on a real phone; P4 `[needs TV]` on the LG, `[waits for Omar: question 8]` (build "Mute only on the LG" if unanswered).
    - **Leg 633 (partial): P1 built and green, uncommitted until PR #57 merges** (`<rd>/96x-p1.patch`). After a source added (`remoteShown`), the phone's end card says "Use this phone as the remote" above "Add another source", in four languages; `test/family-helper-words.test.ts` pins the TV's row name. Also there: a link drawn as a button ("Rate Lablo") has its words in the middle. Green: its unit tests, `build:web`, `apps/web/e2e/phone.spec.ts` (19); five mutants killed (`<rd>/mutants-96x.py`). The cards were looked at in French at 320 px and in Arabic.
    - **Leg 634 (partial): P3 built and proved; P2 built, its unit tests green.** P3: `/r` and `/h` name `/remote.webmanifest?lang=` (opens `/h`), icons `/remote-icon/192` and `/512`; `remote/install.ts` says what the browser offers: Android's button "Add to Home screen" (in the helper's done note and under `/h`'s TVs), the iPhone's how-to in Safari (in the helper's form, so before the TV is asked, and on `/h`). An iPhone's Home Screen app is expected to have its own storage, so there `/h`'s empty list and `/r` name only the typed code, with a way back. Chromium's own check finds nothing missing (`Page.getInstallabilityErrors`). 17 mutants killed; the screens were looked at in four languages. Apple's labels are from its iPhone guide, read through a summary. `[needs phone]`: the button on Android; on an iPhone, the icon's app, its storage, and a typed code in it.
    - **P2 as built (differs from the spec):** the key ends the edit as Back does (`close`, no new `KeyboardEnd`), then runs main's act (`setScreenKeyboardPhone`, asked at each opening; none under the gate or the licence's lock). With a phone here: no screen, and "Type on your phone" in the helper's mark (the app has no toast, and an alert would refuse the phone's text) until it types or 8 s pass. With none: the phone remote's screen, closed once a phone is taken or comes back.
    - **Leg 635 (partial): P2 proved** (`59ca8952`). main.js 490.6 of 500 KB on Tizen. e2e in en and ar: the key with no phone, Back on the code, a phone joining, the phone typing, the key with that phone here, no tip; none in onboarding or over the licence's lock. The gate's condition came out (the gate ends any edit, so no keyboard opens under it). 20 mutants killed. text-fit, themes, tips, city-picker and keyboard specs green; the key and the mark were looked at.
    - **P4 as designed and half built by leg 635 (uncommitted; a copy in `<rd>/96x-p4.patch`).** Where it differs from the spec, and why:
      - The TV's hello gains `sound` as a list of any short names, so a later TV's new button can't end an older phone's session; the phone shows the ones it knows. None on a helper's room.
      - Under an alert or a trust question the buttons work, as the TV's own volume keys do (the spec said `busy` "as keys", but a key under an alert is taken). Refused while Lablo is hidden or the gate shows.
      - `apps/tv/src/remote/phone-sound.ts`: Mute is the player's mute; a press while the sound is off, by anyone, brings it back; refused before anything played. The volume is `Platform.volume` (Samsung's `tvaudiocontrol`; absent on the LG, so Mute only there: question 8's default).
      - The phone's mute ends with the phone (its bye, another phone, the room's end), and while it is on the LG the mark says "Sound turned off from the phone": no key of the LG's remote would bring the player's own sound back.
      - Desktop: `?volume=own` gives a fake volume that logs each call to the console (for the e2e).
    - **P4 done in leg 636** (`428db391`): tests, e2e in en and ar, 32 mutants killed, the pad at 320 px and the mark looked at, ADR-017 and architecture.md. Two bugs its shared mute showed, fixed with it: a prayer alert's end turned off a mute the phone had put on since (the controller's `mutes` count), and a Samsung's `<video>` fallback stayed silent after the viewer's volume keys. **Left for 96x:** `verify:web`, `test:relay`, `load:relay`, the PR and its live check.
    - **P4 left, as leg 635 wrote it (all but the last line's runs and PR done):** its one type error (`apps/web/test/remote-pad.test.ts:55`, now `PadPress`) and the fixtures missing `sound`; unit tests (list in the handover); e2e; mutants `P4a…`; ADR-017's "Kinds" line; the relay worker's size. Then the whole unit suite, `verify:web`, `test:relay`, `load:relay`, architecture.md ("Built in step 96x") and the PR.
  - [x] 96y. **Consent and the no-trial lock** (S5, S6, T5). **Done:** PR #59 merged 2026-12-16 (`f56787ec`), deployed; live check in leg 640: the repo private, `/v1/health` ok, `/terms` says "has no free trial until you allow it on the TV" and `/privacy` "With your consent, Lablo uses" in English and in Arabic, no "at first start" left. The TV side ships with a store build, which waits for the lawyer. `[needs Omar: the lawyer's text]`, built with draft text; `[waits for Omar: question 1]` (build "Not now (no free trial)" on the button if unanswered). ADR-016 §A amended for S6.
    - **Legs 637 and 638:** S5, S6 and T5 built (leg 637) and committed with 96y1 (`e0c2dc75`, leg 638). **As parts of one leg each:**
      - [x] 96y1 (leg 638, `e0c2dc75`; what it found and fixed is under "as built"). **Prove S5 and T5:** e2e `onboarding.spec.ts` (about lines 245-272: the new words, no `consent-no` or `consent-privacy`), `licence-no-trial.spec.ts` (`action-1` reads `onboarding.notNowNoTrial` with a locking config), `telemetry.spec.ts`; text-fit's `onboarding-consent` and the lock card (five buttons) in four languages and Larger text; look at each screenshot. The old-engine walks read the consent's words, so grep them.
      - [x] 96y2 (leg 639). `licence-no-trial-api.spec.ts` has the walk below and a failed try before it (the server out of reach: nothing changes). 63 mutants killed (`<rd>/mutants-96y.py`), each by the check it was listed for; one line of `lock-card.ts` was dead code and is gone. main.js 491.5 of 500 KB on Tizen. **Not provable there:** the real server's config locks nobody, so "no fresh trial" is shown as the same `Trial` row with its first check's time unchanged; `locked` for a used-up ID is the unit tests'. **Prove S6:** e2e `licence-no-trial-api.spec.ts`: "Not now", locked, "Allow this TV's ID", the new row has `noTrial` false and the card lifts; the same `device=` after a reinstall gets no fresh trial; the profile's consent is `true` after. Then the mutants for all of 96y, `build:tv` sizes (main.js was 491.1 of 500 KB).
      - [x] 96y3 (leg 639: the papers; leg 640: the live check). The terms and the privacy policy no longer say "at first start" about this consent, in four languages. **Papers and PR:** ADR-016 section A (the master may be replaced once, by the device ID), architecture.md "Built in step 96y", `Lablo-docs/omar-checklist.md` §3 (the texts of `COUNSEL_PENDING`, the facts the plain consent dropped, the privacy policy's "at first start" in `legal-*.ts`), the PR.
    - **Found and fixed in 96y1:** (a) a licence run asked for before the config was read ("Check now" just after a start; there since step 72c) ran with no policy and answered `exempt`: the lock lifted for a moment, then came back with the answer and the focus lost. `licence-schedule.ts`'s `run()` now waits for the policy. (b) After a restart "Allow this TV's ID" came onto the lock card a moment late: the card has it from the kept reason `no-trial`. (c) With Larger text the licence buttons' second line touched the first (Spanish card, French page): `licence.css`. text-fit has a test of its own for a TV with no free trial, four languages, both sizes. **For the lawyer's list (96y3):** the Licence page shows "This TV's ID: XXX-XXX-XXX" (the one support asks for) right beside "Allow this TV's ID" and "The ID never leaves this TV": two different IDs under one name.
    - **96y as built, where it differs from the spec:** (1) the action goes by the kept seed (`canAllow`), not by the profile's "Not now": a restored profile can say Allow on a TV that refused. (2) The ID is read only after OK on "Allow" (never before consent), so a TV that gives none says so there. (3) Refused also while the seed holds a licence or a running pass, is blocked, or is past a token's hold. An ID that is itself blocked changes nothing. (4) While it is offered the Licence page has no "Make a Lablo code": a kept code ends the offer. **Known limit:** "Buy" makes a code too, so a purchase given up after that also ends it. (5) Never on a kids viewer's card.
  - [x] 96z. **The last words sweep and the store listing** (V5, K1, K2). Last, so the listing uses the final names. **Built in leg 640; merged (PR #60, `52b01655`), deployed and checked live in leg 641, in English and Arabic** (`https://lablo.net/?lang=en` says "A kids profile" and "a family helper can change favourites and some settings"; "kids viewer", "trusted phone" and "adult-looking" are nowhere; look at `?lang=ar`).
    - **Beyond the spec:** (1) the website's home page repeats the listings word for word (`home-words.test.ts`), so its phone, kids and languages lines changed with them, in four languages: lablo.net deploys on merge. (2) "A family member's trusted phone" is "a family helper" (what 96s left for here), and says what a helper can do. (3) The stores' reviewer guides (`lg-submission.md`, `samsung-submission.md`, `samsung-tester-notes.md`) said "Viewers" › "Add a viewer": they now use the app's "Profiles" › "Add a profile". (4) The first paragraph's trial sentence is a third thing to take out of a listing where the lock is off (`listing-en.md`, "The paid paragraph").
    - **Checked:** 21 mutants killed, each by the test it was listed for; text-fit in four languages at both sizes; the rail, the search filters, the guide sources page and the home page looked at. The French long description is 3,773 of 4,000 characters: the native reviewer has about 200 left.
  - **Omar's question 9 (the real-user test, 3 to 5 people):** recommended after 96g. It doesn't hold any part.

### Phase 28: the security audit (Omar, 2026-12-15)
- [x] 98. **A complete security audit (Omar, 2026-12-15, in leg 635's tab).** His words: "after you finish all planned legs successfully you should conduct a complete security audit and make sure the app is secure and protected from known attacks and from any abuse that would reset trial or fake activation code or consume more infrastructure than we planned in an abusive way". **Starts after 96z is merged and live.** Steps that wait for Omar or for a TV (`[needs Omar]`, `[needs TV]`) don't hold it.
  - **Rules for every part:** attacks run against the local stack (Docker's Postgres and Redis, `wrangler dev`, the fake vendors), never against production, a vendor or anyone's provider; production gets read-only checks of configuration and headers only. **Findings go to the private repo** (`Lablo-docs/security/audit-2026-12.md`), not here and not into PR titles: this repo is public while CI runs. Each finding: how it was done, what it gains, its severity, the fix, the test that fails without it. Critical and high ones are fixed in this step; the rest are fixed or listed for Omar with a recommendation.
  - [x] 98a. **The map.** Every way in: each route of `apps/web`, `apps/relay` and `apps/admin`, each worker and stored record on the TV, the signed config, webhooks, mail, CI and its secrets. For each: who may call it, what limits it, what it costs. Split 98b-98g from it. **Done in leg 641:** `Lablo-docs/security/audit-2026-12.md` (the rules, the work list, the findings) and `map-2026-12/` (five files). Read the audit file first; then only the map entries your part names.
  - [x] 98b. **Trial resets.** Reinstall, cleared storage, a changed or missing device ID, the TV's clock, a backup or sync restored onto another TV, a second profile, offline use, a replayed or edited licence answer, a changed country or platform, joining and leaving a household.
    - One leg for the runs, one for the fixes. Its list is under "98b" in the audit file.
    - **The runs: done in leg 650.** Results and designs: F23 to F26 in the audit file, the runs in `Lablo-docs/security/runs/`.
    - [x] 98b1. The TV's first start and its clock (`licence-state.ts`, `licence-service.ts`), and which answers a typed backup code brings (`profile.ts`, `backup-service.ts`): F23, F24, F25. One PR.
      - **Built in leg 651:** the first start is the earliest day the TV's clock was right, and until a server's time is known the clock counts from it by the running time (`firstStart`, `trustedNow`, `LICENCE_EPOCH_MS`); a typed backup code's restore keeps this TV's own answer about its ID, and after "Allow" here it keeps no code, so the other TV's backup stays its own (`putProfileFromCode`, `restoreCode`).
      - **Checked in leg 651:** 21 mutants killed (`artifacts/mutate98b1.py`), each at its named test; lint, typecheck, the unit suite (23,564), `build:tv`; the touched e2e: `licence-never-online` and `backup-code` (one new test each), `licence-time`, `licence-lock`, `licence-no-trial`, `licence-reinstall`, `licence`, `backup`, `backup-settings`, `tips`, and `licence-voucher-api` on the real API. The docs: ADR-016 §E "Step 98b1", architecture.md.
      - **Merged 2026-12-16** (PR #66, `0c1e4e51`; CI's `engines` ran the changed `backup.codeUpload` and `backup.restoreCode`). TV code only: lablo.net's health checked after the deploy, all up.
    - [x] 98b2. How long a TV runs without an answer. **Omar, 2026-12-16 (leg 658): "max free is trial period".** A TV that never reached lablo.net: the trial's days, as today. A TV once told that nothing locks here: locked the trial's days after its last contact, until it connects again (today it never locks). The audit file's F26 has the code's places.
      - **Built in leg 660:** where no rule locks the TV and no token holds, it is free for the trial's days from its last contact with our server, then the card that says Lablo needs the internet, until the next one (`licence-state.ts` `notLocking`, `lastContact`). Contact is a licence answer or a config fetched from lablo.net: main tells the next run (`contact`), the worker keeps it (`licence.contact`), and a config that lifts the card is told at once.
      - **Checked in leg 660:** 42 of 43 mutants killed (`artifacts/mutate98b2.py`), each at its named test; the one left changes nothing in the app. Lint, typecheck, the unit suite (23,613), `build:tv`; the touched e2e (`licence-never-online` with two new steps, `licence-time` unchanged, `licence-lock`, `licence-no-trial`, `licence-reinstall`, `licence`, `licence-reviewer`) and on the real API `licence-voucher-api`, `licence-no-trial-api`, `licence-reinstall-api`. The docs: ADR-016 §E "Step 98b2", architecture.md, runbook config.md.
      - **Merged 2026-12-16** (PR #72, `455a073a`). TV code only: lablo.net's health and config checked after the deploy.
  - [x] 98c. **Fake and shared activation codes.** (Done 2026-12-16: 98c1 and 98c2 are live; one question for Omar is parked in `omar-checklist.md` §2.) Guessing (codes, vouchers, typed pairing codes, TV IDs), forged or replayed tokens and webhooks (Paymentwall, Samsung Checkout), two redemptions at once, more TVs than the seats, a refunded or revoked code still working, codes made in the admin panel.
    - [x] 98c1. Codes and seats.
      - **Runs in leg 652** (results in the audit file: F27 to F30, "Looked at and left (98c1)"; the run file is `Lablo-docs/security/runs/98c1-codes.web.test.ts`). **Built in legs 652 and 653:**
        - `PAYMENTWALL_TEST_UNTIL` (`paymentwall.ts` `testPaymentsOpen`, `licence.ts`, `site-env.ts`): the last day a test purchase counts on Vercel, at most 14 days ahead. Not set anywhere; runbook web.md's Paymentwall item says how to open a test sale for a day;
        - a lost-code link works for 24 hours (`LOST_LINK_HOURS`), in the page, the mail, the privacy text x4 and the panel's retention page;
        - the watch lists a household or a TV only while it holds a licence that counts (`apps/web/admin/watch.ts`).
      - **Checked in leg 653:** 39 mutants killed (`artifacts/mutate98c1.py`), each at its named test; lint, typecheck, the unit suite, `test:web`, `test:admin`, `build:tv`; the web e2e `lost-code` and `legal`, the panel's walk. No migration.
      - **Merged and live 2026-12-16** (PR #67, `e4c8deb6`): on lablo.net the health check is all up, `/buy/lost` answers 200 and `/privacy` says the link works "once, for 24 hours".
    - [x] 98c2. Prices and refunds.
      - **Run and built in leg 654** (results in the audit file, F31 to F34; `e1407429`):
        - a Paymentwall payment is measured against the price book's price in its country as well as the product's floor (`price-book.ts` `leastUsd`, `paymentFloorUsd`; `licence.ts` `floorRefusal`);
        - a TV's QR sells at the price of the TV's country (`licence.ts` `householdCountry`; `sale.ts` `createOrder`, `qrHousehold`; `app/buy/page.tsx`);
        - a Samsung licence keeps its store country, and the daily job reads the invoices of the last 120 days there (`samsung-recheck.ts`). No migration.
      - **Checked in leg 655:** 58 of 59 mutants killed (`artifacts/mutate98c2.py`), each at its named test; the one left changes nothing (`bookPricesAt` skips an ended row itself). Four rules got a check the list showed missing. Lint, typecheck, the unit suite, `test:web`, `test:admin`; the web e2e that sell (`buy`, `price-book`, `licence`, and the TV's `licence-*-api` specs for the phone, the website, Paymentwall and the stores): two tests of `buy.spec.ts` now put the TV and the phone in different countries. The docs: runbooks web.md and admin.md, ADR-016's amendment, admin-panel.md.
      - **Merged and live 2026-12-16** (PR #68, `16186648`): on lablo.net the health check is all up, and `/buy` answers 404 while nothing is sold. One question for Omar is in `omar-checklist.md` §2.
    - [x] 98c3. **A refund at Samsung ends the licence by itself** (Omar, 2026-12-16, leg 658: "make automated"). The daily job that finds it (`apps/web/src/server/samsung-recheck.ts`) applies it as a refund at LG or the website does, still tells Omar, and the panel's red list no longer asks for the press. The panel gives a licence back after a refund marked by mistake. The audit file's F34.
      - **Built in leg 659:** the daily job ends a cancelled sale's licence and keeps its `samsung_cancelled` issue in one statement (`samsung-recheck.ts` `endCancelled`), pushes "Lablo: 2 sales refunded at Samsung. Their licences have ended." also when the run is cut short, and never ends again one given back. It also reads a purchase that was first refused, then applied. The red list has no such kind, and its "refunded here" leaves these out (`apps/web/admin/home.ts`). The household's and the TV's pages show the issue ("Payment issues").
      - **A mistake at Samsung:** one code from `/batches` for the buyer; for many, the SQL in web.md, "Samsung's cancellations" (Omar's word).
      - **Checked in leg 659:** 22 mutants killed (`artifacts/mutate98c3.py`), each at its named test; lint, typecheck, the unit suite (23,595), `test:web`, `test:admin`, the panel's walk. No migration.
      - **Merged and live 2026-12-16** (PR #71, `d6d7362f`): both Vercel deploys good, the health check all up, joudy.lablo.net answers Cloudflare's login.
  - [x] 98d. **Abusive use of our infrastructure.** Each public route's rate limit, per address and in all; body sizes; what one attacker can spend on Vercel, Neon, Upstash, R2, Resend and Cloudflare against each plan's limit; relay rooms and sockets held open; mail sent to strangers; backup and sync storage filled. What stops it, what it costs first, and an alert to Omar before a limit is reached.
    - **Taken first** (leg 641): lablo.net and the relay are public today, while no TV is locked and nothing is sold yet.
    - [x] 98d1. The calls: limits, mail, the firewall rule for Omar. **Built in leg 642 (`9582cbfe`):** each instance counts the limits itself before it asks Upstash (`layered-rate-limiter.ts`), 40 email sign-ups a day in all, our pages' own routes take our own pages' requests only; 38 mutants killed. It has a PR of its own (it grew past one with 98d2 and 98d3); the live check follows its merge. The firewall rule and the database plan are in `omar-checklist.md` §2. **Live since 2026-12-16** (PR #61): 4 of the live check's 5 parts passed; the fifth, no line `rate limiter: the shared one failed` in the website's Vercel log, is not checked, as this PC has no Vercel login.
    - [x] 98d2. What is stored and what cleans it, and the alert before a plan's limit. **Live since 2026-12-16** (PR #62, `dd54e0fb`): on lablo.net the health check is up, a telemetry post answers `stored`, a pairing 201. Left to look at, on a later day: the daily job's next run (06:00 UTC) has `stored` in `JobRun('daily').counts`.
      - **Built in leg 643, with the existing tests updated and green:** what a day keeps of telemetry and reports (`day-room.ts`, `trimTelemetry`), a day's totals with at most 200 keys a metric and the sales in their own transaction, sweeps that take a bounded number of rows and never refuse the caller (`sweep.ts`), new backups and new Lablo codes counted per address and day, and the warnings before a plan's limit (`stored.ts`, `call-meter.ts`, `warn-once.ts`).
      - **Leg 644 wrote its tests**, one for each rule, all green (unit suite, web suite, lint, typecheck). The call meter's shared count now stops at its last warning, a caller's day counts UTF-8 bytes, and the trim's bound is one of the daily job's limits (`telemetryBytes`). A full day's totals (40,000 events with 16 probes each, every name its own) take 1.1 s on this PC, of the 20 s a day has.
      - **Leg 645:** the 100 mutants run, all killed (one after its test was made to read the table in the day's last moment), the docs (runbook web.md "Near a plan's limit" and the daily job's numbers, architecture.md §3.2 "Retention"), and one look in Vercel's log added to `omar-checklist.md` §2. Cloudflare's budget alert was set already (US$10, 2026-12-09). The privacy text holds as it is: a pairing goes after an hour, a file 24 hours after its upload at the latest.
      - **Checked in leg 645:** lint, typecheck, the unit suite (23,473), the panel's (251), and the 65 tests of the web e2e specs it touches. Its PR ships alone; the live check follows its merge: health, one telemetry post and one pairing on lablo.net, and the daily job's next counts with `stored` in them.
      - **Last look, 2026-12-16 07:01 UTC** (leg 661, read-only): the daily job ran at 06:07 and its counts hold `stored` (database 10.5 MB, telemetry 0.1 MB, files 7 KB). 98d is ticked.
    - [x] 98d3. The relay: what an address may use in a day, a knock's own limit, and the TV's side of a knock. The design is in the audit file ("98d3. The relay", A to E), written in leg 645. It ends with the relay's own deploy (`wrangler deploy` from `apps/relay`) and, for Omar, the edge rules and the plan.
      - **Built in leg 646, green and not committed** (PR #62 was still open; a copy is the run folder's `98d3.patch`): a room's use of the day counted and told to its address (`use.ts`, `room.ts`, `cap.ts`), a limit for each knocker inside the door's (`door.ts`), and a knocked room left after 20 s with no helper taken in it (`helper-listener.ts`). A test for each rule: 179 unit tests of the relay, 25 of the listener, 23 on workerd; typecheck and lint of the touched files pass.
      - **Leg 647:** committed (`33642ba7`); 84 mutants killed, 3 of them on workerd (one after the failed open's test was made to read the units it gives back); three unit tests for the worker's way to the address's object; `load:relay` (100 rooms, a key's round trip p99 0.8 s), the unit suite (23,512), typecheck, lint, `build:tv` and the two e2e:web specs (38) pass; the docs are written; Omar's part is in `omar-checklist.md` §2 (the edge rule, the panel's rule, the plan).
      - **PR #63 is merged** (2026-12-16, `388659d6`); the website's deploy is healthy.
      - **Live since 2026-12-16** with 98d4 (leg 651): below.
    - [x] 98d4. The relay, second pass: what a join, a sit and a knock cost their own address, and a share for each room of a shared address. What to measure first and the ways to choose from are in the audit file (F16).
      - **Leg 648 measured and built it** (`01248101`): a refused join gets its socket and close code from the worker, and the object holds none (`http.ts` `seated`); a socket the object has closed is remembered, its frames count, and one that goes on ends the room and restarts the object (`closed.ts`); an object that could sleep isn't billed (Cloudflare's docs), so a 10 s slice costs nothing any more and the time awake counts only past 256 KiB forwarded without a sleep (`use.ts`, the room's alarm each 5 minutes); past its address's day a room goes on within a hundredth of it (`cap.ts` `told`, `roomShare`).
      - **Checked in leg 648:** lint, typecheck, the unit suite (23,537), `test:relay` (25, two of them new), `load:relay` (its flooder that goes on past its close now has its own room ended; the 100 rooms unchanged).
      - **Leg 649:** 63 mutants killed, 3 of them on workerd, each read at its test (two tests added first: a join, and the last leave, while the time counts); the docs (runbook relay.md "The numbers", "What stops each abuse" and "What abuse could cost"; ADR-017 "Built in step 98d4"; architecture.md); lint, typecheck, the unit suite (23,539). The plan question's numbers in `omar-checklist.md` §2 corrected.
      - **PR #64 holds that.** A review of its code added a second, small PR before the relay's deploy (leg 649): every frame is kept with the room's sockets, the rows of the alarm that looks are counted (2 units), a room that ends while its time counts starts its object again 5 s later, and a restart comes once, after the room's place is given back (`room.ts` `cut`, `finish`, `keepUse`; `use.ts` `USE_WATCH`, `USE_CUT`). 3 unit tests and one on workerd new, 14 mutants, the docs in the same change.
      - **PR #64 is merged** (2026-12-16, `fc359706`). The second part is committed, checked with lint, typecheck, the unit suite (23,542), `test:relay` and `load:relay` (its limits test now keeps inside one minute of the clock, as the local limiter counts).
      - **PR #65, the second part, is merged** (2026-12-16, `e52c92ee`); the website's deploy is healthy.
      - **The relay is deployed** (leg 651, version `a94718aa-cc56-4c79-b9f4-050476c35263`, with 98d3), and its live check passed, every line of the run folder's `live-relay.mts`. To roll back: the version of 2026-12-09, `c77467bc`.
  - [x] 98e. **Known attacks on the web and admin apps.** The OWASP Top 10 list: injection, XSS, CSRF, SSRF (our servers never fetch a user's URL), broken access control on every endpoint, sessions, headers and CSP, secrets in bundles and logs, dependencies with known holes.
    - [x] 98e1. The website. **Live since 2026-12-16** (PR #69, `177390ea`).
      - **Run and built in leg 656** (results in the audit file, F35 to F39):
        - a QR link to a Lablo code first asks "Does your TV show this code?" (`state.ts` view `confirm`, `PhonePage.tsx` `ConfirmView`, the `mine.*` words x4); every form of `/p` says the TV should be showing the code (`form.mine`);
        - sync answers a blocked TV and a frozen household 403 `blocked`, after the proof (`sync.ts` `refusedSeat`);
        - `/dev/mail` answers this machine's own names only (`dev-mail.ts` `toThisMachine`);
        - the email sign-up answers before it looks the address up, its work runs through `after()` (`subscribe.ts` `mailConfirmation`, `SignUpDeps`), and its note says what to do when no mail comes;
        - every path gets the site's security headers (`next.config.ts` `pageHeaders`, `/:path*` first).
      - **Checked in leg 657:** the tests three routes lacked, the proofs' tests with another stored TV's or household's real proof, `test/raw-html.test.ts` (no raw HTML and no code from text in the website, the panel, the TV app and the packages), and the focus on the heading after the question's "No". 61 of 62 mutants killed (`artifacts/mutate98e1.py`), four of them in the browser; the one left changes nothing (the sign-up's update itself needs an unconfirmed row), and one more was killed after a test of the sign-up's race was added. Lint, typecheck, the unit suite (23,585), `test:web` (845), `build:web`, and the web e2e: `phone`, `subscribe`, `site` (41), `lost-code`, `remind`, `buy`, `home`, `legal`, `remote-page-api` (118). The docs: runbook web.md, architecture.md §3.3 A and step 83c1, admin-panel.md.
      - **Live check** (leg 658), on lablo.net: health all up; the policy, `no-referrer` and `nosniff` on a page that isn't there and on `/v1/health`; `/dev/mail` 404; and with a throwaway pairing `/p` asks its question, and "No" shows the explanation with no field.
    - [x] 98e2. The panel, CI and the dependencies.
      - **Run and built in leg 658** (results in the audit file, F40 and "Looked at and left (98e2)"):
        - a typed code's try is counted before the code is looked at, so codes sent together share the same five (`factors.ts` `tryCode`);
        - `pnpm audit:shipped` fails for a known hole in a package that ships, in CI's lint part (`.github/scripts/audit-shipped.mjs`); ten packages raised by `overrides` in `pnpm-workspace.yaml`;
        - CI's actions are named by commit (`test/audit-shipped.test.ts` keeps it).
      - **Checked in leg 658:** 26 mutants killed (`artifacts/mutate98e2.py`; two after a test was added for each); lint, typecheck, the unit suite (23,595), `test:admin` (256), `test:web` (845), `test:relay` (26), `build:tv` (the LG package holds the same files, byte for byte), `build:web`, `build:admin`. The docs: runbook repo-guards.md "Known holes", admin-panel.md, CLAUDE.md.
      - **Merged and live 2026-12-16** (PR #70, `2af2f073`): both Vercel deploys good, lablo.net's health all up, joudy.lablo.net answers Cloudflare's login.
      - **vitest 4.1.12, built in leg 660:** Node's types are named in the seven packages whose tests use them (vitest 3 brought them along by itself), and `core`'s typecheck reads its shipped files a second time without them (`tsconfig.src.json`; a seeded `flat()` and `Buffer` are refused). One test's mock type follows the new one. No test changed what it checks.
      - **Checked in leg 660:** lint, typecheck, the unit suite (23,613), `test:web` (847), `test:admin` (256), `test:relay` (26, alone), `test:media` (45), `audit:shipped`; both TV builds are the same to the byte.
      - **PR #73 is merged** (2026-12-16, `55359793`), CI green. Health all up. Vercel posted no deploy for this merge (its check stayed `queued`): production runs `455a073a`'s build, and #73 changes nothing that ships. The next merge deploys both.
  - [x] 98f. **The TV app and the phone.** Hostile playlists, guides, logos and provider answers; what a phone or a helper may do; the crypto's use (keys, nonces, replays); the config's signature and rollback; what the TV stores in the clear.
    - [x] 98f1. Lists, guides and servers.
      - **Built in leg 661** (`a26a9c83`; results in the audit file, F41 to F44 and "Looked at and left (98f1)"; runs in `Lablo-docs/security/runs/98f1-*`):
        - `packages/data/src/download-limits.ts`: each answer's longest silence (3 min), waiting (20 min) and size (512 MB, as it came and as unpacked), a source's items (1,000,000), and a cancel that ends the wait; used by `ingest.ts` and `epg-ingest.ts`;
        - `gunzip.ts` opens packed bytes 32 KB at a time; `gunzip-sync.ts` opens a backup or a synced section up to 8 MB, and `sealDoc` seals no larger one;
        - one-pass readers: `parseXmlAttributes` (`xmltv.ts`), `trimEndOf` (`text.ts`, used by `xtream-url.ts`);
        - 20 guides a playlist, 64 header attributes, 20,000 categories a kind; a guide's channels within `MAX_DECLARED`, 16 names each, ids, times and icons capped; `EpgMatcher.again` skips offers that change nothing; programmes held for a later channel are copies.
      - **Checked in leg 661:** lint, typecheck, the unit suite (23,643, 30 of them new), `build:tv` (ingest worker 132.7 KB of 150, epg worker 81.4).
      - **Checked in leg 662:** 104 mutants killed (`artifacts/mutate98f1.py`, each kill read; six tests added while the list was written, and one made to see the TV's own work); the unit suite (23,651), lint, typecheck, `test:media` (45), 67 e2e tests (refresh, guides, the guide, matches, mapping, offset, catch-up, sources, onboarding, sync, backup, a full store, both built bundles). Docs: architecture.md §1.4 and §1.5, ADR-018.
      - **Speed, before and after** (300 MB guide, this PC): every channel read 3.84 s and 3.71 to 3.74 s, a tenth of them 1.93 s and 1.84 s, the full guide refresh 6.06 s and 5.44 to 5.61 s; through the app's own unpacking 2.96 s and 2.39 s, with 327 MB and 268 MB of memory.
      - **Merged and live 2026-12-16** (PR #74, `b90e32ba`), CI green. Both Vercel deploys good (so production also holds #73's), health all up, joudy.lablo.net answers Cloudflare's login. The TV's part goes with the app.
    - [x] 98f2. The phone, helpers, the PIN and the crypto. (Results in the audit file, F45 to F48 and "Looked at and left (98f2)"; runs in `Lablo-docs/security/runs/98f2-*`.)
      - **Built in leg 663** (`5e1d4dea`, `2177720e`, `44a1dd62`; not in a PR yet):
        - `packages/data/src/pin-tries.ts`: the count of wrong PINs and the wait are kept in `kv` (`pin.tries`) across a start; used by `QueryService.checkPin` and `setPin`;
        - a restore by a backup code leaves the family helpers out (`backup-service.ts`: `restoreCode`, and `restoreHeld` with no device ID); the typing screen (`restore.own`) and Settings' code (`backup.codeBody`) say whose code to use;
        - a helper allowed or removed starts the backup's upload (`main.tsx`, `linkedHelpers`);
        - the phone remote's typing box says when to type (`remote.typeOn`, `remote.typePassword`);
        - `profile.ts`: a loop for a `reduce`, whose polyfill took 1 KB of each data worker (the query worker is at 148.9 KB of 150).
      - **Checked in leg 663:** each data test red on the old code; lint, typecheck, the unit suite (23,671), `build:tv` (main.js 492.0 KB of 500 on Tizen).
      - **Built in leg 664** (`d4185432`, `f999c8e3` and the commit after it; not in a PR yet):
        - `backup-plain.ts`, `restoredDoc`: a restored document keeps the sources and guides that read, and a field a new profile has is there in its own shape; `QueryService.blocked` answers each address alone;
        - the phone page keeps two lines under the typing box below 400 px, so the pad doesn't move (`phone.css`); the Arabic `remote.typeOn` and the French `remote.typePassword` are shorter;
        - e2e: `backup` (a copy with entries that don't read, then Settings' two lists), `backup-code` (`restore-own` in the four languages, Larger text, the keyboard open), `parental` (wrong PINs and the wait across two reloads), `phone-remote-api` (a helper allowed, then removed, starts an upload), `remote-page-api` (the pad's place at 412, 390 and 320).
      - **Checked in leg 664:** lint, typecheck, the unit suite (23,703), `build:tv` (main.js 492.0 KB of 500, the query worker 148.9 of 150); e2e by name, all green: `backup`, `backup-code`, `backup-settings`, `parental`, `parental-settings`, `parental-first-pin`, `text-fit` (20 walks), the 17 helper tests, `remote-page-api` (61). Mutants: 46, all killed (`Lablo-docs/security/runs/mutate98f2.*`); one more was a redundant check, taken out.
      - **The docs, leg 665:** ADR-017 (the backup and the helpers, the door, the typing box's line), architecture.md (the count of wrong PINs, what a restored document keeps, the typed code), runbook web.md (the box).
      - **Merged and live 2026-12-16** (PR #75, `4c4a9ef8`), CI green on the first run. Vercel's deploy good, health all up, `/r` and `/h` answer and the page's scripts carry the typing box's new line, the repo private again. No migration. The TV's part goes with the app.
  - [x] 98g. **The fixes, proved, and a one-page report for Omar:** what was tried, what was found, what was fixed, what stays and why. A finding that needs his money, a vendor setting or a product decision is a question to him. **The report starts with Vercel's firewall steps** from `omar-checklist.md` §2 (Omar, 2026-12-16: he wants them once all the work is finished; don't ask before). **Done in leg 665:** `Lablo-docs/security/report-2026-12.md`; the saved runs tried again on the finished code (the audit file, "98g. The report"); two questions in `omar-checklist.md` §2, first entry.
- [ ] 99. **Two small TV pieces (leg 665), one PR.** Needs neither Omar nor a TV to build; the TV look joins the TV checks.
  - [x] 99a. **A content policy for the TV app:** which places its page may load scripts, styles, workers, pictures and media from. Providers' pictures, guides and streams come from any address, over http too; the workers are Blob URLs; the store builds run from `file://`, and Samsung and LG inject code of their own. Start from what the built page loads (`pnpm build:tv`, then `apps/tv/index.html` and the build in `docs/runbooks/tv-build.md`). **Done when:** both built bundles play, refresh and restore under it in Playwright and on Chromium 68 (`verify:engines --self-test`), and a test fails if the policy is loosened. Before LG's payment form is switched on (75b), it is tried on both TVs: a wrong one is a black screen there.
    - **Partial, leg 666. Built:** `tools/build/src/content-policy.ts` (the list and why each place is on it; pinned whole in its test), put first in `<head>` by `renderIndexHtml` on both platforms, the store build and the test copy; the lab and the vectors page have none. `e2e/content-policy.spec.ts` (7, in CI's `e2e 1/4`): the built pages carry it; 16 tries it refuses, each by its own directive; pictures over http and from a playlist; both store builds add a playlist, play, back up and restore by a code with nothing refused. `RemoteDriver` takes a start page, so a built bundle walks onboarding with the shared helpers.
    - **Two facts:** AVPlay's `<object>` with no address is checked as the page's own, so a Samsung needs `object-src 'self'` (the spec shows `'none'` refusing it). Paymentwall's script evaluates its answers and writes its own handler and `style` attributes, so a webOS build with a project key gets a wider policy by itself (`paymentwall`); never tried against their real script.
    - **Checked:** lint, typecheck, the unit suite (23,711), `build:tv`, `tv-bundle` (14, before `blob:` left `media-src`), the new spec.
    - **Finished in leg 667:** every walk on Chromium 68 fails on a refusal (`formatRefusal`, `watchErrors`: 68 reports one only in the `Log` domain), and the hello run adds what only a TV's own player loads (`PLAYER_LOADS`): AVPlay's bare `<object>`, allowed on 68 under `'self'` and refused under `'none'`, and an rtsp stream. New `seed-policy-too-tight`. Two of the harness's own inline styles were refused and changed: the gallery's bidi probe, and `seed-pair-qr-mirrored`, now a rule in app.css.
    - **Checked:** `verify:engines --self-test` (46 runs, 33 seeded failures caught), lint, typecheck, the unit suite (23,721), `build:tv`, the eight named specs (62). **Mutants:** 36 in the unit tests, 15 policies in the built pages against the spec, and the build's Paymentwall switch: 52 killed, each by its named test. **Docs:** tv-build.md "The content policy", old-engines.md, architecture.md "Built in step 99a", a line on 75b.
    - **Merged 2026-12-16** (PR #76 with 99b, `8febf00e`), CI green on the first run. Nothing on lablo.net changes: Vercel's deploy good, health 200, the repo private again. The TV's part goes with the app.
  - [x] 99b. **The backup code's field opens the app's keyboard on its Latin page** on an Arabic TV too: the code is Latin letters and digits (`startLayout`, `packages/ui/src/focus/keyboard-layouts.ts:124`; the field is in `apps/tv/src/onboarding/RestoreCodePage.tsx`). Look for other fields of the same kind (the Lablo code, an activation code). Unit and e2e (`backup-code`).
    - **Done in leg 666** (`264c058f`): a text field that always reads left to right (`dir="ltr"`) opens on the Latin page; those are the backup code, the Lablo code, a new TV's code and the voucher. The Arabic page stays one press away. Unit tests, and `backup-code` in the four languages. A username still opens on the Arabic page on an Arabic TV, as before (`keyboard.spec.ts` pins it).
  - [ ] 99c. **[needs TV]** The content policy on the Samsung and the LG, before any store package: the app starts, a channel shows its picture and sound (AVPlay on the Samsung), `webapis.js` loads (the model shows in About), and the DevTools console says nothing was refused. Again on the LG with Paymentwall's real screens (75b).
    - **Omar, 2026-12-16 (leg 669): the relay may use his TVs again, "lg is on".** The LG's half now; the Samsung's when he says it is on.
    - **The LG's half passed (leg 670, 2026-12-16), after one fix.** The first build was a black screen: webOS gives the app an origin of its own, so `'self'` named none of its files. The policy now says `'self' file:` for scripts, styles, fonts and the Samsung's `<object>`; with it, nothing was refused in a walk of the whole app (results.md "From the LG TV (2026-12-16, leg 670)"). `e2e/content-policy.spec.ts` starts both builds where `'self'` matches nothing: red on the old build with the LG's own refusals.
    - **The LG's store country (left from 94c1 and 94c4):** the TV answers, so `platform-webos` has `storeCountry` (`smartServiceCountryCode2`, asked at each check). The server, its table and the privacy text took it already.
    - **Left:** the Samsung's half, and the LG again with Paymentwall's real screens (75b). The licence pages on a TV wait for the sale's rule in the production config: until then a TV is `exempt` and shows none of them.
    - **Omar, 2026-12-18 (his own side session, leg 670's question "which TV next"): "tv next both but not now".** Both TVs: the Samsung's checks from `docs/runbooks/tv-session.md` part 1, then part 2, then 80i (the two TVs linked). **Not now:** the TV work waits until he says the TVs are on. Don't start the 8 h LG soak, and don't ask him again which TV. The TV items hold nothing in Phase 29.

### Phase 29: Android: TVs, phones and tablets (decision 22)
- **Decision 22 (Omar, 2026-12-16, a planning session on the main checkout, "Tableau app Android 9+ support"; his answers by AskUserQuestion, the plan approved there).** The plan is **[docs/PLAN-3.md](docs/PLAN-3.md): each part's detail and "Done when" are there, under the same number; read your part there before starting.**
  1. One Android release (Android 9 and later) for TVs and boxes, phones and tablets together.
  2. Payment inside the app through Google; a Lablo code from another device also unlocks it.
  3. Google Play, plus the same app as a download on lablo.net.
  4. A phone or tablet counts as a device like a TV: One = 1 device, Home = up to 5 of any kind.
  5. Bought with Google, new phone, code lost: the licence moves to a new code, at most 3 times a year.
  6. Very cheap boxes are not targeted: under 2 GB of memory isn't supported, tested or tuned for.
- **Started 2026-12-18 (leg 671), on Omar's word of 2026-12-16** ("When u finish all legal relay legs or u pause for questions start android"): the legal run's 18 PRs (#78 to #95) are merged and it now waits for Omar and the lawyer, so the app has its changes from the legal run. Leg 671 merged main (`7ca33b70`) and corrected PLAN-3's file and line references. (It was on hold before: "Don't start relay after legal stops, we might need to update the app according to legal fundings".) Open `[needs TV]` steps keep their place for when a TV is on.
- **One open PR in this repo at a time, across this run and the legal run** (PLAN-3 §5): before the flip to public, read `C:/Users/Omarm/.claude/relay/*/pr.json`.
- **Nothing about legal risk, store takedowns or security findings here** (the repo is public while CI runs): those are in Lablo-docs, `research/09-android.md`.
- [ ] 100. **Ground.** First, because it protects the Samsung and LG launch.
  - [x] 100a. The TVs accept platform names they don't know; `android` in the shared lists; then tag `tv-1.1-rc1`.
    - **Done in leg 671 (2026-12-18): PR #96 merged (`2cae6123`), deployed (both Vercel projects green), tag `tv-1.1-rc1` on the merge commit (`v1` untouched).** Live: `/v1/health` 200; `/v1/config` served through the server's strict schema (v1, no kill rule, no licence rule yet). `@lablo/protocol`'s config schemas come from one builder (`docSchemas`): `configDocSchema` (strict, `platform`) for sign-config, the panel and the server; `tvConfigDocSchema` (`platformName`, any 1 to 16 lowercase letters) for the TV's config check. `android` joined `PLATFORMS`, `LICENCE_PLATFORMS`, `RELAY_TV_PLATFORMS`, `minVersion`, telemetry's engines (`exo`), `PlatformId`, `ConfigPlatform`, `PlayerEngine.kind` and the stats panel's names. The website's store links keep the TVs' two (`StorePlatform`) until 100b; the helper page names an Android device in four languages. A production server answers a licence request only for `PRODUCTION_PLATFORMS` (`tizen`, `webos`; `android` joins at 104c), as it refuses `browser`. Proof: `test/config-worker-bundle.test.ts`' new test answered `bad-doc` on the code before and `fresh` with the rule for everyone applied after; tvConfigDoc samples on the TV's check page. Production's `StoreSubmission` read once (2026-12-18): 0 rows, so no store build is out. Sizes (Samsung, against PR #95's CI): main.js 499.8 KB both, the config worker +0.2 KB (104.7), licence +0.1, pair −0.9.
  - [x] 100b. "android" and "google" on the server and the panel (three CHECKs widened, before the merge).
    - **Done in leg 671 (2026-12-18): PR #97 merged (`f2fe7a49`), both Vercel projects deployed it.** The two migrations went to production after CI was green and before arming (`prisma migrate deploy`, each database had only its new one pending); read back by query: `PriceBook_channel` and `PortalTask_channel` with `google`, `StoreSubmission_platform` with `android`, still no row in the three tables. Live: health 200, lablo.net still "Under construction" (the Android button shows only once `LABLO_STORE_ANDROID` is set). The local proof of "publishes an android rule": the panel's walk saves one into the draft (`verify:admin` green). The website: `LABLO_STORE_ANDROID` (`store-pages.ts`, `SITE_ENV`, web.md's env table), the landing page's Android button only once its address is set (no "Coming soon"), "Rate Lablo" for an Android device, the button's words in four languages. The panel: the control room's rules and forced update take every `PLATFORMS` name (`isPlatform` in `control-draft.ts`, the form's choices, the page's lists), the release tracker's `STORE_PLATFORMS`, `MAKERS`, the settings page's Android link switch. **Migrations** (each only widens a CHECK, with a `reverse.sql`): main `20261230100000_google_channel` (`PriceBook_channel`, `PortalTask_channel` take `google`), admin `20261223100000_android_platform` (`StoreSubmission_platform` takes `android`); `database.web.test.ts` was red on `PriceBook_channel` before the main one. The panel's walk saves a rule for Android. 10 of 10 mutants killed. Production before (2026-12-18, read-only): the three CHECKs without the new names, no row in the three tables. Tools: `artifacts/671-tools/prod-migrate-100b.sh "<production.env>" <wt> status|deploy` (both databases; the admin one through `ADMIN_MIGRATE_URL`), `prod-checks-100b.cjs` (the CHECKs and rows, read-only), `wait-ci.sh <N> <checks>`.
  - [ ] 100c. Android tools on D:, the shell and its proof on emulators, ADR-020.
    - **Partial, leg 672 (2026-12-18).** Done:
      - **Tools on D:** (`D:/tools/android/`, nothing on C:): JDK 17.0.21 (Temurin), the SDK (platform-tools, emulator, `platforms;android-36`, `build-tools;36.0.0`, images `android-28;android-tv;x86` and `android-36;google_apis;x86_64`), Gradle 9.9.4; the build pins AGP 9.5.3 (built-in Kotlin) and `androidx.webkit` 1.18.0. **WHPX is usable** (`emulator -accel-check`). `artifacts/672-android/env.sh` sets every path (`JAVA_HOME`, `ANDROID_SDK_ROOT`, `ANDROID_AVD_HOME`, `ANDROID_USER_HOME`, `GRADLE_USER_HOME`); source it first. Emulators `lablo-tv28` (1920 × 1080, 320 dpi, boots in 35 s headless) and `lablo-phone36`. Smart App Control let everything run.
      - **The proof shell, `platforms/android/`:** `net.lablo.player` (debug `.dev`), minSdk 28, targetSdk 36; one activity, a WebView over a `SurfaceView`; pages from assets at `https://appassets.androidplatform.net/assets/` (WebViewAssetLoader); the native route `/net/?u=` (HttpURLConnection for now; OkHttp in 101d); console to logcat; a `LabloShell` bridge (`sinceCreate`, `webViewPackage`). Build from that folder with `./gradlew.bat assembleDebug` (a `-p` path with spaces breaks `gradlew.bat`). `artifacts/672-android/probe-run.sh <serial> [seconds]` installs it, runs `adb reverse tcp:8080`, opens `probe/index.html` and prints the `PROBE` lines (needs `pnpm mock` running).
      - **The probe's answers** are in `docs/spikes/results.md` ("Android: the shell's probe"): the API 28 TV image has **WebView 66.0.3359.158**; a Blob worker's fetch and XHR reach the interceptor; a 304 passes as `X-Lablo-Status: 304` (a raw 304 is refused); IndexedDB in a Blob worker; the 1920-wide page at dpr 2; secure context with `crypto.subtle`; start 0.63–0.75 s; the remote's keys (map by `key`: colour keys have `keyCode` 0, Channel Up/Down are 33/34).
      - **Left, in order:** (1) **video through the page:** a `SurfaceView` under the transparent WebView showed black, and a translucent window crashed the emulator's software GL (`swiftshader_indirect`); try `-gpu host` (with a window), or Media3's `PlayerView`, then decide the layering. (2) **The API 36 phone emulator** needs 7.2 GB free on D: and there were 6.2 GB (SDK 8.4 GB, the TV emulator 2.4 GB): parked in `Lablo-docs/omar-checklist.md` §2 (Android item, point 7); unanswered, run the phone half in CI (101b). (3) **The emulator never reaches lablo.net** (step 95h): the name blocked in the emulator's DNS (`-dns-server` to a local resolver, or the hosts file on the writable TV image), and a check that fails if it resolves. (4) **The Lab in the shell:** `dist/tv-lab/webos` copied into `app/src/main/assets/web/` (gitignored), lab server `http://127.0.0.1:8080` over `adb reverse` (the shell allows mixed content for this proof only); S0–S3, S7 and S10 into results.md. (5) **ADR-020:** the shell, the network route (`/net/?u=`, `X-Lablo-Status`, redirects followed natively, cleartext allowed for providers), the bridge. (6) The PR (it also carries `9121a67e`, the 100d tick and this; no CI job builds Android until 101b).
  - [x] 100d. Three looks for the touch screens on a private page. `[waits for Omar: which look]`, default the first at 102e.
    - **Done in leg 672 (2026-12-18): the page is Omar's private Design canvas https://claude.ai/artifact/J1UPAwH6zRS6GedUt6kLTp** (slug `89bc3b6d-7f18-4aa4-9912-56b433c4fe67`; read it with the artifacts `read_file`, paths `project/Look{A,B,C}-{phone,tablet}.dc.html`). An intro board and six boards: each look's six screens (setup, channels, player, guide, settings, licence) on a phone (360 dp) and a tablet (1024 × 640 dp, landscape), English and Arabic rows, the TV's dark tokens (`packages/ui/src/styles/tokens.css`), Noto Sans and Noto Sans Arabic (what Lablo Sans is made from), Western digits. **A, Tabs below:** five bottom tabs, lists first; tablet: side rail, two panes, the grid guide, settings with the themes. **B, The picture stays:** the picture docked above every tab, tap or swipe to zap, settings and licence as sheets; tablet: picture on the left two thirds, side pane. **C, Like the TV:** top tab pills, rows of tiles, the TV's info bar with the colour keys as buttons, the grid guide; the TV's focus fill marks what is chosen. The question is in `Lablo-docs/omar-checklist.md` §2, the Android item, point 3 (A recommended: the most channels per screen). **102e and 103 read his answer there first; unanswered at 102e, build A.** No code changed, so no PR.
- [ ] 101. **Lablo on Android TV.**
  - [ ] 101a. The build.
  - [ ] 101b. CI: `android` and `android-emulator`, before any Kotlin feature merges.
  - [ ] 101c. The adapter: keys, Back, lifecycle, device facts, typing.
  - [ ] 101d. The network route.
  - [ ] 101e. The player: open, stop, errors.
  - [ ] 101f. The player: tracks, subtitles, fit, preview, stats, radio.
  - [ ] 101g. AC3, E-AC3 and MP2 sound.
  - [ ] 101h. The whole emulator walk, API 28 and 36.
  - [ ] 101i. Google's TV checklist, runbook android.md.
  - [ ] 101j. `[needs device]` Omar's box.
- [ ] 102. **The shared code made drivable by touch; no change on the TVs.**
  - [ ] 102a. `createApp`, part 1: the wiring and the live screen's views.
  - [ ] 102b. `createApp`, part 2: every other view and lazy `Screen`.
  - [ ] 102c. Player commands.
  - [ ] 102d. Windows that follow a scroll.
  - [ ] 102e. The touch kit and the `touch` Playwright project.
- [ ] 103. **The touch screens,** in the look Omar picked, four languages.
  - [ ] 103a. Setup.
  - [ ] 103b. Tabs and Live.
  - [ ] 103c. Player, portrait.
  - [ ] 103d. Player, landscape.
  - [ ] 103e. Guide.
  - [ ] 103f. Home, movies, series, details, resume.
  - [ ] 103g. Search, favourites, who's watching, PIN, alerts, tips, the gate.
  - [ ] 103h. Settings: sources, guides, player, appearance, language.
  - [ ] 103i. Settings: lists, channel editing and matching, profiles, parental.
  - [ ] 103j. Settings: backup, sync, helpers, reminders, prayer, help, About, checks, reports.
  - [ ] 103k. Licence.
  - [ ] 103l. Words.
  - [ ] 103m. Phone shell, the phone's emulator walk, then `[needs device]` Omar's phone.
- [ ] 104. **Paying on Android.**
  - [ ] 104a. Room for phones behind one address.
  - [ ] 104b. Server: talking to Google.
  - [ ] 104c. Server: the purchase.
  - [ ] 104d. Sales, refunds, panel.
  - [ ] 104e. Server: moving a licence (a migration, before the merge).
  - [ ] 104f. The app: buying.
  - [ ] 104g. The app: moving.
  - [ ] 104h. The two copies: Play and website.
- [ ] 105. **Release.**
  - [ ] 105a. lablo.net: the home page, the download page, the texts.
  - [ ] 105b. The security pass on what is new.
  - [ ] 105c. The store pack and `release:check`.
  - [ ] 105d. `[needs Omar]` Play Console.

## Omar's parallel track (not relay steps; see PLAN.md section 7)
- **Week 0–1:**
  - Decide the publishing company.
  - Test devices: you have one LG TV. Note its model and year for step 16. The Samsung route (used TV / remote lab / beta testers) is decided at step 16, using step 15's comparison.
  - Open Samsung Seller Office and submit the Partner application (Samsung Gulf). Open LG Seller Lounge.
  - "Lablo" trademark clearance in the US, CA, AE and SA. Domains.
- **Week 2–4:** counsel for ToS, privacy (PDPL, PIPEDA, Quebec Law 25) and DMCA policy; register the DMCA agent.
- **Before step 16:** install Tizen Studio and create the Samsung certificate (runbook from step 15).

**Phase 2 checklist** (2026-11-28; docs/PLAN-2.md §8 and §9; each handover repeats the open items):
| By | Item |
|---|---|
| now | Rotate the lionz provider password. Back up the Samsung `author.p12` in two places. |
| 1 Dec | Submit the Samsung Partner application (Samsung Gulf). Purchase on Samsung depends on it. |
| 3 Dec | Send the two store tickets (PLAN-2 §9): the trial-then-lock rule, the payment route, and licences bought elsewhere. Step 70a drafts them. |
| 5 Dec | Set up the publishing company. Brief counsel: ToS and privacy for a paid app, the 14-day refund policy, the DMCA agent. |
| 10 Dec | Step 34: the domain, Vercel, Neon, R2, Upstash, Cloudflare Workers and an email provider. The config key ceremony and the licence-signing key, each backed up in two places. |
| 12 Dec | Samsung DPI: the bank account and registration number. A Paymentwall merchant account. Trademark clearance (US, CA, AE, SA). |
| 20 Dec | The public test server. The beta route per store and 10–30 testers. Native reviewers for Arabic, French (Canada) and Spanish (US). |
| 5 Jan | Counsel's text. Prices per country in both stores. Test buyers and a test card for the reviewers. |

## Progress log
| Session | Date | Step | Result | Commit |
|---|---|---|---|---|
| 604 | 2026-12-14 | 96n | PR #48 merged by the watcher (7e6c395d); Vercel success, `/v1/health` ok, repo private; 96n4 and 96n ticked | (this commit) |
| 604 | 2026-12-14 | 96o1 | W9 committed (built and green in leg 603) | a005453f |
| 604 | 2026-12-14 | 96o2 | 96o2a: the live seek bar (state, keys, screen, Help › keys), 5 unit tests, media e2e en+ar (media spec 28/28); 96o2b (the tip) left | partial |
| 605 | 2026-12-14 | 96o2 | 96o2b: the `catchup-keys` key strip (◀ Rewind · OK Pause, drawn keys, above the bar) when the bar opens onto the live timeline; protocol id + answer `shown`; unit tests, W1 media e2e en+ar, tips strip e2e; lint, typecheck, `pnpm test`, `build:tv` green (main.js 485.8 KB Tizen); 96o2 ticked | 174d1d3f |
| 606 | 2026-12-14 | 96o3 | W2: the colour key's mark a 4 px bar under the label (outlined on focus), the `colour-keys` strip when the focus rests on a marked bar button, the guide's key line in its header, Help's yellow split; unit tests, colour-keys + detector e2e (en/ar/en-XA); lint, typecheck, `pnpm test`, `build:tv` green (main.js 487.0 KB Tizen) | e2ae9854 |
| 607 | 2026-12-15 | 96o4 | touched e2e green one at a time (text-fit 8 walks, media 27/28 then 28); the key strip now follows the bar's size (the media W1 ar flake: 48 px gap); `backToLive` keys test; mutants 28/29 killed (M22 equivalent); lint, typecheck, `pnpm test` (22,625), `build:tv`, engines self-test green; 96o's PR | (this commit) |
| 609 | 2026-12-15 | 96o | PR #49 merged by the watcher (`6b9efea5`); live: Vercel success on the merge commit, health ok, repo private; 96o ticked | 5785cd3d |
| 608/609 | 2026-12-15 | 96p1 | W6: Home's header has the live header's buttons (shared `HeaderButtons`), UP from the first shelf; built in leg 608, committed in 609 after #49: home e2e 6/6, whole `pnpm test` (22,637) and typecheck green (engines-onboarding's source probe moved to `HeaderButtons.tsx`) | 5785cd3d |
| 609 | 2026-12-15 | 96p2 | W7: a search channel tile has its number (chno, else `Live.placeOf` + 1) and the programme on now (one `nowNext` at rest), names keep a tag ("Lablo Sports T… HD", `Tile` `keepEnd`); unit tests, e2e search/channel-edits/grid/search-from/kids/home/throttled, text-fit ar/fr large; lint, typecheck, `pnpm test`, `build:tv` green (main.js 489.8 KB Tizen); mutants M20–M36 written | (this commit) |
| 610 | 2026-12-15 | 96p3 | partial: W8 recent searches built (data field, edits, backup strip, kids refused; Search's `recent` zone, words, unit tests green) but uncommitted: the query worker is 61 bytes over (153,661 of 153,600); copy in `<rd>/96p3.patch`; what is left is under 96p3 | (none) |
| 611 | 2026-12-15 | 96p3 | done: the query worker under budget (one loop over the optional lists in viewers.ts: 153,328 of 153,600), 16 px under the category's line, e2e recent walk (search ×2) and text-fit ar/fr Larger text with five 60-character searches; mutants M37–M58 written for 96p4 | (this commit) |
| 611 | 2026-12-15 | 94f6, 96p4 | 94f6 live-checked on production (daily run ok at 06:07 UTC), **94f done**; 96p4: checks, engines self-test (44 runs) and 58 mutants green, the PR for 96p opened | (this commit) |
| 612 | 2026-12-15 | 96p4, 96p | PR #50 merged by the watcher and checked live: **96p done** | `f02afebf` |
| 612 | 2026-12-15 | 96q1 | done: 96q split into three; Home's "Get more from Lablo" shelf built, unit and Home e2e green; text-fit, engines and mutants in 96q3; main.js Tizen 494.8 of 500 KB | `586fb9df` |
| 613 | 2026-12-15 | 96q2, 96q3 | 96q2 done ("Follow" on a programme's details); 96q3 partial: text-fit, themes, kids and the prayer tile's walk green, two cut labels fixed; mutants, engines and the PR left; main.js Tizen 495.4 of 500 KB | this commit |
| 614 | 2026-12-15 | 96q3, 96r0 | partial: 96q's 34 mutants killed, engines green, PR #51 opened; its CI found the French button row wrapping, fixed and armed again; 96r split in four, 96r0 (search.js, main.js 488.4 KB) built and green but uncommitted until the PR merges | `8d921acc`, `524df055` |
| 615 | 2026-12-15 | 96q3, 96r0, 96r1 | PR #51 merged and checked live (96q done); 96r0 committed; 96r1 done: Help's ten topics in four languages, its list scrolls, long pages turn in parts (the keys' page was cut off with Larger text) | `e8d76794`, `4e42ac42` |
| 616 | 2026-12-15 | 96r2 | done: three Help topics do their step, the connection check sends a report, the error card has "Help" over the player | `b2f90434` |
| 617 | 2026-12-15 | 96r3 | partial: the two missing e2e checks and one for the lock over Search written, 46 mutants killed, engines green, the PR for 96r opened | this commit |
| 618 | 2026-12-15 | 96s | partial: G2, G3 and G4 built, their tests, e2e and mutants left; not committed while PR #52 waits for CI (`<rd>/96s.patch`) | not committed |
| 619 | 2026-12-15 | 96r3, 96s | partial: PR #52's first CI failed on a file order that differs on Linux (`en-licence.test.ts`), fixed and armed again; 96s's unit tests and two of its e2e specs written and green, the rest of its e2e, mutants and checks left (`<rd>/96s.patch`) | `df899e79`, 96s not committed |
| 620 | 2026-12-15 | 96r, 96s | PR #52 merged and checked live (96r done); 96s finished: three strings cut at Larger text shortened, its e2e, 52 mutants, builds and engines green, its PR opened; the plan archived (391 to 232 KB) | `2a219732`, `52f15017` |
| 621 | 2026-12-15 | 96t | partial: the simpler Prayer times page built with its unit tests and three of its e2e specs green; the rest of its e2e, mutants, builds and the PR left (`<rd>/96t.patch`); PR #53 still in CI | 96t not committed |
| 622 | 2026-12-15 | 96s | PR #53 merged and checked live | `eff3d16c` |
| 622 | 2026-12-15 | 96t | finished: its e2e, 48 mutants, builds and engines; its PR opened | `441647ae` |
| 623 | 2026-12-15 | 96t | PR #54 merged and checked live | `1d2b791c` |
| 623 | 2026-12-15 | 96u1 | the PIN for every adult's start: the rule, the worker, the picker and the start without it; 96u split in four | `adcaa6e3` |
| 624 | 2026-12-15 | 96u2 | the switch on Parental control, the line on Profiles, the viewer's circle in the live and Home headers; four languages, unit and e2e | `ff33f117` |
| 625 | 2026-12-15 | 96u3 | "Forgot your PIN?" under "Who's watching?": the login check on the picker, the worker's `proven`, no PIN while nothing can play; two polyfills out of every bundle | `cc4375d6`, `b421163e` |
| 626 | 2026-12-15 | 96u4 | 96u proved: 126 mutants, the old-engine check, tests for the gaps found, architecture.md; the PR | this commit |
| 627 | 2026-12-15 | 96v | partial: PR #55 (96u) merged and live; 96v's data half committed, its app half built and uncommitted (Parental control's six rows don't fit at Larger text yet) | this commit |
| 628 | 2026-12-15 | 96v | partial: the app half, its e2e and the sync spec committed; a new kids profile's allow-list asks the PIN; mutants, engines, docs and the PR left | `0dd93df1` and the fix after it |
| 629 | 2026-12-15 | 96v, 96w | partial: 96v's 122 mutants, engines run and docs done, PR #56 armed; 96w designed, nothing built | `0138ba10` |
| 630 | 2026-12-15 | 96w | partial: PR #56's CI failure fixed; F6 built, uncommitted | `7ff78925` |
| 631 | 2026-12-15 | 96v, 96w | 96v done: PR #56 merged and deployed. 96w partial: Omar's colourful pictures and the intro built and committed; the intro's e2e, the engine walks, mutants, docs and the PR left | `9024f5b9` |
| 632 | 2026-12-15 | 96w | partial: the intro's e2e and the engine walks done; mutants listed, not run; docs and the PR left | `0382bea5` |
| 633 | 2026-12-15 | 96w, 96x | 96w: 63 mutants, the last e2e runs and docs done, its PR armed. 96x: P1 built, uncommitted | `dbc03efc` |
| 634 | 2026-12-15 | 96w, 96x | 96w merged (PR #57, `f08c5e95`), deployed, the site answers. 96x: P1 and P3 done, P2 built with its unit tests, partial | this leg's commits |
| 635 | 2026-12-15 | 96x | partial: P2 proved (e2e in two languages, 20 mutants); P4 (sound buttons) designed and its code written, not green yet, uncommitted (`<rd>/96x-p4.patch`); step 98, the security audit, added by Omar | `59ca8952`, this commit |
| 636 | 2026-12-15 | 96x | P4 (the phone's sound buttons) done: tests, e2e in two languages, 32 mutants killed, two mute bugs fixed, docs; 96x's PR opened | `428db391` |
| 637 | 2026-12-15 | 96y | partial: S5, S6, T5 built with unit tests, uncommitted while PR #58 is open; split into 96y1-96y3 | - |
| 638 | 2026-12-16 | 96x, 96y1 | 96x merged (PR #58, `b7f8ea56`), deployed, live check passed (the remote page, its manifest in two languages, health). **96y1 done**: consent, lock card, Allow screen and Licence page proved in e2e and text-fit and looked at in four languages; three defects found and fixed, one of them old (a lock that lifted for a moment) | `e0c2dc75` |
| 639 | 2026-12-16 | 96y2, 96y3 | 96y2 done: the ID allowed later proved against the real API, 63 mutants killed, the TV builds within budget. 96y3: ADR-016, architecture.md, the lawyer's list and the legal text done; 96y's PR opened | this leg's commits |
| 640 | 2026-12-16 | 96y, 96z | 96y merged (PR #59, `f56787ec`), deployed, live check passed. 96z built: one name per thing (V5), the listings and the home page in the app's final words (K1, K2), 21 mutants killed; 96z's PR opened | this leg's commits |
| 641 | 2026-12-16 | 96z, 98a | 96z merged (PR #60, `52b01655`), deployed, live check passed: step 96 is ticked (96g5 waits for a TV). **98a done**: the map and the work list are in Lablo-docs; 98b-98f split into parts, 98d first | this leg's commits |
| 642 | 2026-12-16 | 98d1 | Built, 38 mutants killed, the touched e2e green (67 web, 15 TV), its own PR opened. Two items for Omar in the checklist: Vercel's firewall rule, the database's plan | `9582cbfe`, this leg's commits |
| 643 | 2026-12-16 | 98d2 | partial: the code is built and the existing tests are green (web suite, unit suite, lint, typecheck); the new tests, mutants and docs are left. PR #61 (98d1) merged, its live check is next | this leg's commits |
| 644 | 2026-12-16 | 98d2 | partial: a test for each rule, all green; a full day's totals timed (1.1 s); the mutant list written, not run; the docs are left | this leg's commits |
| 645 | 2026-12-16 | 98d2 | partial: the 100 mutants killed, the docs written, PR #62 open and armed; its live check is left. 98d3 designed (audit file), not built | `6e4e3b2b`, `a65817d5` |
| 646 | 2026-12-16 | 98d3 | partial: the relay's limits and the TV's side are built with their tests, green, not committed while PR #62 is open; mutants, docs, PR, deploy and Omar's part are left | `98d3.patch` (run folder) |
| 647 | 2026-12-16 | 98d2 | done: PR #62 merged and deployed; live check passed (health, telemetry `stored`, pairing 201) | `dd54e0fb` |
| 647 | 2026-12-16 | 98d3 | partial: committed, 84 mutants killed, docs written, PR #63 open and armed; its merge, the relay's deploy and the live check are left. 98d4 added | `33642ba7`, `0cbbb0e4` |
| 648 | 2026-12-16 | 98d3 | partial: PR #63 merged, the website's deploy healthy; the relay's deploy waits for 98d4 | `388659d6` |
| 648 | 2026-12-16 | 98d4 | partial: measured on local workerd, built with its tests, green and committed; mutants, load run, docs, PR and the relay's deploy are left | `01248101` |
| 649 | 2026-12-16 | 98d4 | partial: 63 mutants killed, docs written, PR #64 merged; a second part (every frame kept, the look's rows, the restart after an end) committed and green; its PR, the relay's deploy and the live check are left | `fc359706`, this row's commit |
| 650 | 2026-12-16 | 98d4, 98b | partial: 98d4's second part is PR #65, armed; 98b's runs done and its fixes designed (98b1), two questions for Omar (98b2); the relay's deploy waits for the merge | this row's commit |
| 651 | 2026-12-16 | 98d3, 98d4 | done: PR #65 merged (`e52c92ee`), the relay deployed (`a94718aa`), its live check passed. 98d stays open for 98d2's last look (after 06:00 UTC) | this row's commit |
| 651 | 2026-12-16 | 98b1 | partial: built, 21 mutants killed, the touched e2e green, docs written; its PR is open and armed, the merge is left | this row's commit |
| 652 | 2026-12-16 | 98c1 | partial: the runs done against the local site, the code for three rules written, not tested and not committed (`98c1.patch`); one question for Omar (`omar-checklist.md` §2). PR #66 still on CI | this row's commit |
| 653 | 2026-12-16 | 98b1 | done: PR #66 merged (`0c1e4e51`), lablo.net's health all up after the deploy | this row's commit |
| 653 | 2026-12-16 | 98c1 | partial: built and checked, 39 mutants killed, docs written; its PR is open and armed, the merge and the live check are left | this row's commit |
| 654 | 2026-12-16 | 98c2 | partial: the runs done against the local site, the code and its tests written and green, not committed (`98c2.patch`); mutants, docs and PR are left; one question for Omar. PR #67 was merging at the end | this row's commit |
| 655 | 2026-12-16 | 98c1, 98c2 | 98c1 done: PR #67 live (health, `/buy/lost`, `/privacy`). 98c2 partial: 58 of 59 mutants killed (one changes nothing), four checks and two e2e tests added, the docs written, PR #68 open and armed; its merge and live check are left | `e1407429`, `dedf0a45` |
| 656 | 2026-12-16 | 98e1 | partial: the runs done against the local site, the code and most of its tests written and green, not committed (`98e1.patch`); four tests, the web e2e, mutants, docs and PR are left. PR #68 was still in CI at the end | this row's commit |
| 657 | 2026-12-16 | 98c2, 98e1 | 98c2 and 98c done: PR #68 live (health, `/buy` 404). 98e1 partial: the missing tests, the web e2e, 61 of 62 mutants (one changes nothing) and the docs done; its PR is open and armed, the merge and the live check are left | this row's commit |
| 658 | 2026-12-16 | 98e1, 98e2 | 98e1 done: PR #69 live (headers, `/dev/mail` 404, the question on `/p`). 98e2 partial: the panel tried and its code tries counted first, `audit:shipped` in CI, actions by commit, ten packages raised, the history scanned twice; 26 mutants killed; PR #70 open and armed. Vitest 4 left (a patch in the run folder). Omar answered four questions: steps 98b2 and 98c3 | `748f8535`, `773dcac2`, `9cf76c0b` |
| 659 | 2026-12-16 | 98e2, 98c3, 98b2 | 98e2's PR #70 merged (`2af2f073`), live look passed (vitest 4 is left). **98c3 done:** a sale refunded at Samsung ends its licence by itself; its PR is armed. 98b2 partial: the rule as a patch in the run folder, its design changed (a fetched config counts as contact) | this row's commit |
| 660 | 2026-12-16 | 98c3, 98b2, 98e2 | 98c3's PR #71 merged (`d6d7362f`), live look passed. **98b2 done:** where nothing locks, a TV runs the trial's days from its last contact with us, a fetched config included; PR #72 merged (`455a073a`), 98b is ticked. **98e2 done:** vitest 4.1.12, its PR armed; 98e is ticked | this row's commit |
| 661 | 2026-12-16 | 98e2, 98d, 98f1 | PR #73 merged (`55359793`), health all up, no Vercel deploy posted for it (nothing in it ships). 98d2's last look passed: 98d is ticked. **98f1 partial:** the limits and the one-pass readers are built with their tests, all green; the mutants, the bench, the docs and the PR are left | `a26a9c83` |
| 662 | 2026-12-16 | 98f1 | **98f1 checked, its PR #74 open and armed:** 104 mutants, the bench before and after, `test:media`, 67 e2e tests, the docs. Vercel's check of #73 is still `queued`. | `0558ea3a` |
| 663 | 2026-12-16 | 98f1, 98f2 | **98f1 merged and live** (PR #74; both Vercel deploys good). **98f2 partial:** the PIN's count kept across a start, no helpers by a backup code, the backup follows a helper's change, two notes about whose code and whose TV; 179 odd profiles started in the app. Left: the source list's reader, e2e, mutants, docs, the PR. | `5e1d4dea`, `2177720e`, `44a1dd62` |
| 664 | 2026-12-16 | 98f2 | **Partial:** the restored document's reader, the blocklist's answer per address, the phone page's steady pad; the e2e of everything built in 663; 46 mutants killed; lint, typecheck, 23,703 unit tests, `build:tv` green. Left: the docs and the PR | d4185432, f999c8e3 |
| 665 | 2026-12-16 | 98f2, 98g | 98f2's docs; its PR #75 open and armed. **98g done:** the audit's saved runs tried again on the finished code, and the one-page report for Omar (private repo). Step 99 added: two small TV pieces | `e4ce8231` |
| 666 | 2026-12-16 | 98, 99 | **98f2, 98f and 98 done:** PR #75 merged and live. **99b done. 99a partial:** the policy is in both builds, with its unit tests and e2e on the store builds. Left: the old engine's run, mutants, docs, the PR | `264c058f`, `f8a13223` |
| 667 | 2026-12-16 | 99a | **99a finished, its PR #76 (with 99b) open and armed:** the walks on Chromium 68 fail on a refusal, `seed-policy-too-tight`, AVPlay's object probed on 68, 52 mutants killed, the docs. `verify:engines --self-test` 46 runs. Tick 99a once it is merged; then only TV checks and Omar's items are left | `7f5426b7`, `a61b3a24` |
| 668 | 2026-12-16 | 99, TV checks | While PR #76's CI ran: the finished parents 68, 82, 83, 94 (94a) and 95 ticked. **The open TV checks in one order:** `docs/runbooks/tv-session.md`, 99c first, with a reader for what the policy refuses (`artifacts/668-tools/policy-log.mjs`, tried on the built page with and without a seeded refusal) and a fresh signed Samsung package (the one on disk was from 8 December). Omar is asked whether the relay may use his TVs again (`omar-checklist.md` §2) | this commit |
| 669 | 2026-12-16 | 99 | **Stopped for Omar (needs-you):** may the relay use his TVs again, and the two questions of the audit's report. PR #76 armed and still in CI (`engines` and the policy's own spec passed). The LG package rebuilt from the PR's code, so both TVs' packages are current for 99c. Once the PR is merged: tick 99a | `1dd1f321` |
| 669 | 2026-12-16 | 99, Omar's answers | **PR #76 merged, 99a ticked.** Omar in the leg's tab: "lg is on" (the LG's half of 99c is next); Workers Paid "after publishing to stores" (noted at 34 and 47); the backup code's screen keeps its warning, no extra question. The LG answers (`ares-device` through pnpm: tv-session.md corrected) | this commit |
| 670 | 2026-12-16 | 99c (the LG) | **The content policy passes on the LG after a fix** (`file:` beside `'self'`: without it the app was a black screen there), with a spec that catches it on a desktop. **The LG's store country is read** (`storeCountry` in `platform-webos`). 13 mutants killed; `verify:engines --self-test` 46 runs as expected, 33 seeded failures caught. The fixed build is on Omar's LG. 99c stays open for the Samsung | this commit |
| – | 2026-12-16 | 100 to 105, planned | **Phase 29 (Android) added: decision 22 and docs/PLAN-3.md,** from a planning session on the main checkout: five decisions, three research reports, two `plan-reviewer` passes (21 findings, all in). On hold until Omar starts it, after the app has its changes from the legal run; 100a first | this commit |
| 671 | 2026-12-18 | 100a | **Android starts (Omar's word of 2026-12-16).** Main merged (the legal run's #78 to #95), PLAN-3's references corrected (Samsung's main.js now has about 0.2 KB of room, not 8.5). **The TVs take a config with rules for platforms they don't know:** one schema builder, strict for writers and the server, any name on the TV; `android` in the shared lists. The bundled config worker's new test: `bad-doc` before, `fresh` after; a production server answers licence requests only for the TVs until 104c; 14 of 14 mutants killed; lint, typecheck, 25,346 unit tests, `build:tv`, 32 TV and 45 web e2e green. Production's `StoreSubmission`: 0 rows. Leg 670's answer (both TVs, not now) written at 99c and 80i. PR next; the tag `tv-1.1-rc1` after its merge | this commit |
| 671 | 2026-12-18 | 100a merged | **PR #96 merged and deployed; 100a ticked.** Tag `tv-1.1-rc1` on `2cae6123`. Live: health 200, the config served through the strict schema. A second commit in the PR: a production server answers licence requests only for `tizen` and `webos` until Android sells (104c) | `2cae6123` |
| 671 | 2026-12-18 | 100b | **Built, its PR next.** `android` on the website (its link only once set, four languages) and in the panel (control room, release tracker, settings); two migrations that only widen three CHECKs (main: `google` channels; admin: `android` submissions), each with a `reverse.sql`. 10 of 10 mutants killed; lint, typecheck, 25,348 unit tests, the touched web and panel tests, 36 web e2e green. Production read before (0 rows in the three tables). Its migrations go to production after CI is green and before arming | this commit |
| 671 | 2026-12-18 | 100b merged | **PR #97 merged and deployed; 100b ticked.** The two migrations applied to production after CI was green and before arming; the three CHECKs read back with `google` and `android`, no row touched. Live: health 200, both Vercel projects green on `f2fe7a49`, lablo.net still closed | `f2fe7a49` |
| 672 | 2026-12-18 | 100d | **The three looks are on Omar's private page; 100d ticked, his pick waits.** A Design canvas with an intro board and six boards (A Tabs below, B The picture stays, C Like the TV; six screens each; phone and tablet; English and Arabic; the TV's colours and themes). The question, with A recommended, is in `Lablo-docs/omar-checklist.md` §2 (pushed `cd0a47f`); unanswered at 102e, the relay builds A. No code changed | this commit |
| 672 | 2026-12-18 | 100c | **Partial.** Android tools on D: (JDK 17, SDK, two emulator images, Gradle 9.9.4; WHPX usable); the proof shell `platforms/android/` (WebView over a surface, assets under the app's own https address, the native route `/net/?u=`, a bridge) builds and runs on the API 28 TV emulator, whose WebView is 66.0.3359.158. Proven there: a Blob worker's fetch and XHR reach the interceptor; a 304 passes as `X-Lablo-Status`; IndexedDB in a Blob worker; the 1920-wide page; secure context; the remote's keys (map by `key`). Not yet: video through the page (the emulator's software GL crashed on a translucent window), the phone emulator (needs 7.2 GB on D:, 6.2 free: parked for Omar), the lablo.net DNS block, the Lab's spikes, ADR-020, the PR | this commit |
