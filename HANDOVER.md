# Lablo IPTV: relay leg 443 opening prompt (written 2026-12-10 ~15:50 Cairo by leg 442)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`.

**The run was paused after leg 442 for side session iptv-34** (Omar's word, ~12:50 UTC 2026-12-10), which merged **PR #429** (`48b428e`, on Omar's word) and then `origin/main` into this branch (`1b5667d`, typecheck and `pnpm test` 555 files green). What changed for you (runbook: `docs/runbooks/repo-guards.md`):
- **Private docs moved** to the private repo `Omarmarei/Lablo-docs`, cloned at `D:/Claude Code PlayGround/Lablo-docs` (an additional directory of the session, with Read/Edit/Write allowed): `omar-checklist.md`, `research/` and `store/payments-questions.md`, leg 442's latest versions. Edit them there, commit with the no-reply address and push its `main` directly (no CI, no PR). In this repo write `Lablo-docs/<path>`; `.gitignore` refuses the old paths. RELAY.md and this file already point there.
- **Every push is scanned** by the pre-push hook (`.githooks/pre-push`, on for every worktree of this clone, with the production secrets file): a new IP address, a personal email, a key or a non-no-reply author refuses the push. Values already on `main` pass. Fix the commit (a LAN address as `192.168.1.x`); never `--no-verify`; a value public on purpose goes in `.github/secrets-scan-allow.txt`.
- **CI has two new jobs**, `secrets` and `gate` (13 Actions checks plus Vercel's 2). **`main`'s ruleset** (enforced while public): pull requests only, merge commits only, no force-push, and `gate` must pass. `gate` fails when any job failed or was cancelled (PR #429's run: the known `config-blocklist-play.spec.ts:161` Arabic flake, green on `gh run rerun <run> --failed`).
- **Repo settings:** pull requests by collaborators only; Issues and Wiki off; squash and rebase merges off; secret scanning and push protection on while public.

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` at `daa8d58`: never move or delete it.
- Everything that waits on Omar is in [Lablo-docs/omar-checklist.md](https://github.com/Omarmarei/Lablo-docs/blob/main/omar-checklist.md) (local clone `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`): link it, don't copy it.
- **Your step: 89h** (step 89, the website's look "Afterglow", decision 19), then the **third PR** (89g+89h), which merges only on Omar's word. RELAY.md: search "89h. **The whole site checked" (one line), and read the 89g1/89g2 blocks above it only where 89h needs them.

## What leg 442 did
- **89g1's last gates green:** `build:web`, e2e:web `tv-helpers` 16/16 and `tv` phone-remote-api 15/15, the `/h` shots looked at. Unticked until Omar's merge.
- **89g2 built and green** (`dc1d211`, pushed while private). All in `apps/web/src/phone/phone.css`, no TSX change:
  - the tabs one pill track (the chosen tab a light pill), "Done" in the soft accent, pill keys, a 248 px glass disc with 64 px round arrows and an 84 px glowing OK, one static glow (`.phone__pad::before`), colour keys from the `--color-key-*` tokens, 48 px digits, rows and `/h`'s TV frames as panels, hover states;
  - **deviations with reasons** (in RELAY's 89g2 block): 48 px tabs (not 44), one weight for all tabs, a 16 px field text (iOS zoom), the digits kept as a 3×4 keypad;
  - `e2e/remote-page-api.spec.ts`: `tabsShare` measures inside the track's hairline and padding (the reason is in RELAY), plus a new `padLooks` check (en and ar, 412 and 320);
  - **green:** eslint, typecheck, `pnpm test` 554 files, `build:web`, e2e:web remote 59, phone 110, tv-helpers 18, tv 15; mutation 15/15 plus a passing control (`artifacts/442-tools/`);
  - `web-design-guidelines` found two missing hovers (OK and the colour keys), both fixed.
- **Samsung's ticket answer recorded** (relayed by leg 440's tab on Omar's behalf):
  - the verbatim nine answers and their check are in `Lablo-docs/store/payments-questions.md` under "Answers". Answer 5's DEV host `checkoutapi-dev…` is NXDOMAIN (leg 442 repeated the lookup); the code keeps `sbox-checkoutapi`;
  - `Lablo-docs/omar-checklist.md`: both answers received 2026-12-10; Omar posts a follow-up on the reopened ticket (Q3, and the DEV host).
- **PR #428** (peer iptv-97's docs-only pricing study, `Lablo-docs/research/06-pricing.md`) was **merged on Omar's word** as `e653130` on `main`; it reached this branch with iptv-34's merge of `origin/main` (and the file itself now lives in Lablo-docs).
- **Git:** `<wt>` is clean at iptv-34's handover commit, on top of `1b5667d` (main merged in) and leg 442's `dc1d211`; pushed. The repo is **PRIVATE**. No PR of ours is open.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status --short` is empty; `log --oneline -3` shows this handover's commit and `1b5667d` (main merged in);
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE;
   - `git -C "D:/Claude Code PlayGround/Lablo-docs" status --short` is empty;
   - before pnpm or node tools: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
2. **89h** (RELAY's one line):
   - `web-design-guidelines` over all of `apps/web/src`;
   - `ui-ux-pro-max`'s quick reference, sections 1–3;
   - the pages' weight against the spec's baseline (`docs/design/site-redesign.md`);
   - the four copied token blocks gone (phone.css' block already names the tokens since 89g1; grep for `#07090D`/`#0C1118`-style copies in the other CSS files);
   - runbook `docs/runbooks/web.md`'s and `docs/architecture.md`'s notes.
3. **Merge `origin/main`** into the branch (`git -C "<wt>" merge origin/main`, a merge commit).
4. **The third PR** (89g+89h), as in "CI and the merge" below.

## Decisions taken (don't re-argue)
- **Leg 442:**
  - the digits stay 1–9 in three rows and 0 under 8 (step 78b1), not the artboard's two rows of five;
  - the tabs are 48 px and all one weight;
  - the glow sits on the pad's `::before`, the pad `isolation: isolate` (`backdrop-filter` makes the disc its own stacking context).
- **Leg 441:**
  - frameless phone views;
  - the root is `site phone`;
  - the pills share the brand's line at 412;
  - the brand on the phone pages is not a link.
- **Leg 440:**
  - a step-89 sub-step in a PR stays unticked until Omar's merge and the live check;
  - the legal pages keep the document's own "Contact:" line.
- **Leg 438:** no "Draft for counsel" on the website; the TV keeps it.
- **Leg 436 accepted deviations:** sentence case; `outline: none` on a focus-taking title; no `overscroll-behavior` and no safe-area padding.
- **Decision 19:** "Afterglow" in three PRs. #426 and #427 are merged; 89g+89h is the third, merged on Omar's word only. **Vercel skips PR previews:** give him screenshot paths.
- **Decision 20 (2026-12-10):** One and Home, paid once (RELAY "Phase 23", step 90 after step 89). The study's suggestions aren't his decisions.
- **Decision 18:**
  - every merge to `main` deploys production;
  - migrations stay additive and each needs his word;
  - free tiers until the first paid sale; Frankfurt; Paymentwall alone; info@lablo.net.
- **Domains:** `lablo.net`; the relay is `https://relay.lablo.net`. Never use or mention lablo.stream.

## Gotchas
- **Context:** leg 442 hit the check at 279k. Look at shots through `artifacts/440-tools/crops.py <out> <top> <bottom> <shots…>` (tops of tall pages; a top of 2200–2600 px shows a phone's first screen at DPR 2.6), not the full sheets.
- **Shot sheets:** `artifacts/442-tools/sheets.py <shots> <out> [group…]` has groups g1-pad … g5-helper.
- **CSS weight against base.css:** the two files load in no fixed order. A rule that must beat `.site …` needs two classes.
- **The remote's specs live in the root `e2e/`:**
  - e2e:web's `remote` project runs remote-page-api;
  - `tv-helpers` and `tv` run phone-remote-api;
  - pass project names as `--project=<name>`, with file names after.
- **The `phone` project runs all of `apps/web/e2e` at Pixel 7** (110 tests, under a minute).
- **Mutation:**
  - a spec-only mutant runs on the last CSS mutant's build, so read each kill's own failing line;
  - save clean copies before a background run (`artifacts/442-tools/backup.py`);
  - `build:web` after the last mutant (done by leg 442).
- **Desktop shots:** copy `artifacts/440-tools/zz-desktop-440.spec.ts` into `apps/web/e2e/`, run it, then delete it. **Never commit it.**
- **No `jq` in Git Bash:** use `gh … --jq`.
- **`SiteFooter` never goes into a `'use client'` page.**
- **Production has no `LABLO_WEB_PRICES` and no `LABLO_STORE_*`:** `/buy` is a 404 there.
- **Words:** a new word needs a key in four languages through `t()`; French needs U+00A0 before a colon.
- **Before every commit:**
  - the whole `pnpm test` and `pnpm typecheck` pass;
  - eslint on the touched files;
  - rights-names after `git add`;
  - check `git diff --cached --name-only`.
- **Known flakes:**
  - XX:59 text-fit;
  - player-media.spec.ts:937, live-preview.spec.ts:235, search-throttled.spec.ts:217, config-blocklist-play.spec.ts:161;
  - under load: phone-remote-api.spec.ts:2203, remote-page-api.spec.ts:2449, and **licence-phone-api.spec.ts:107** (onboarding's backup lookup past 5 s beside other specs; passes alone).
- **Still true:**
  - never end a reply on a status line without a tool call (or a background task running);
  - never run prettier;
  - `git commit -F`;
  - never call Paymentwall for real;
  - no `cd X && …` compounds.
- **The LG:** it goes to standby without warning. Mute Lablo after every launch. Run ares tools as `pnpm --dir "<wt>/tools/device" exec ares-*`.
- **Secret files:** `D:\My Secrets\Lablo\production.env` and `vercel.env`. Read them only in commands that print names and shapes.

## CI and the merge (the third PR, after 89h)
- **Since PR #429** the hook has scanned every push already; `gate` is the check that decides the merge.
1. **Scan first:** `node "<wt>/.github/scripts/secrets-scan.mjs" --remotes --not origin/main` (every remote branch's commits not on `main`; no output and exit 0 = clean). It passes what `main` already holds; anything it prints is new: fix it as `docs/runbooks/repo-guards.md` says.
2. **Open the PR:**
   - push while private;
   - flip the repo public alone in its Bash call;
   - `gh pr create --body-file`;
   - confirm the Actions checks plus Vercel's 2;
   - poll with `gh pr checks <N> --json name,bucket --jq …`.
3. **When CI is green:**
   - check that no peer run is queued (`gh run list -R Omarmarei/Lablo --limit 5`);
   - flip private, alone in its call;
   - end the leg as needs-you with the screenshot paths and the 3 riskiest changes.
4. **Merge only on his word:**
   - `gh pr merge <N> -R Omarmarei/Lablo --merge`, alone in its call;
   - `gh api repos/Omarmarei/Lablo/commits/<sha>/status` (about 40–66 s);
   - check `/p`, `/r`, `/h` and the home page live on lablo.net.
5. **After the merge:**
   - fetch, then `merge --ff-only origin/main`;
   - tick 89g1, 89g2, 89h and 89g;
   - commit and push while private.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- **Merges:** IPTV PRs merge on green CI without Omar, **except step 89's**, which wait for his word.
- **Production:** any migration, production data write or SQL write needs his word.

## Carry-forward reminders for Omar
- **Secrets:** the Lablo secrets from 9 Dec were not rotated; he accepted the risk. Remind him in one line until he says "rotated" or "stop reminding".
- **Samsung follow-up:** he posts it on the reopened ticket (Q3 yes/no with Checkout present; confirm `sbox-checkoutapi` as DEV). Record its answer in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open: it needs a TV that stays awake (lost twice to the LG's standby).
- **Pricing (decision 20) is step 90.** He enters the prices in Samsung DPI, Paymentwall and production's `LABLO_WEB_PRICES`. The study's suggestions wait for his answers when step 90 needs them.
- **Step 89:**
  - the mark is provisional until he gives a logo;
  - the French and Spanish words are drafts for the reviewers;
  - Vercel skips PR previews (his setting).
- **"Get reminders by email" on the TV** still needs a Lablo code, which means a Paymentwall purchase.
- **Waiting on others:** Paymentwall's reply. When it answers, ask whether it covers LG apps sold in the US and the Gulf.
- **His next manual items** (omar-checklist):
  - brief the lawyer;
  - the Samsung Partner application and DPI bank details once the registration number arrives;
  - French and Spanish reviewers;
  - beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with the spend limits, Neon Launch if needed.
- **The config expires on 2027-06-07.**
- **The cap is 500:** leg 443 is next, 58 left.
