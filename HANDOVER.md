# Lablo IPTV: relay leg 641 opening prompt (leg 640, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **96y is merged (PR #59, `f56787ec`), deployed and checked live.** Ticked.
- **PR #60 (96z) is open and armed at `ae544e64`** (`--min-checks 20 --private-after --deploy-status --health-url`). The repo is public until the watcher merges it. State: `relay.py pr --run iptv-20261101-214120`.
- The handover commit after `ae544e64` is local only. Push nothing until #60 is merged. The worktree is clean.

## Next, in order
1. **When #60's notice says merged:** bring the worktree up to date (`origin/main`), then the live check:
   - `https://lablo.net/v1/health` answers;
   - `https://lablo.net/?lang=en` says "A kids profile" and "a family helper can change favourites and some settings"; "kids viewer", "trusted phone" and "adult-looking" are nowhere; look at `?lang=ar` too («مساعدي العائلة», «ملفات شخصية»).
   - Then tick 96z in RELAY.md (its line says what to check), and step 96 itself if nothing but `[needs TV]` is left under it (96g5 is one).
   - **If it failed:** read the failed job's log, fix, scan, flip public, push, arm again.
2. **Step 98, the security audit** (RELAY.md lines 1333-1343: Omar's words, the rules, parts 98a-98g). It starts once 96z is live. While CI runs, 98a can be read for, since it writes only to Lablo-docs.
   - **98a, the map, is the next leg's work.** Nothing of it exists yet: `D:/Claude Code PlayGround/Lablo-docs/security/` has to be made, with `audit-2026-12.md` in it.
   - Its size: 43 `route.ts` files under `apps/web/src/app`, 4 under `apps/admin/src`, the relay's `worker.ts`, `http.ts`, `join.ts`, `door.ts`, `room.ts`, `limits.ts`, `cap.ts`; plus server actions and pages that write, the TV's workers and stored records, the signed config, webhooks, mail, CI.
   - Read first: `docs/runbooks/web.md`, `licence.md`, `relay.md`, `admin.md` (the limits each already states), ADR-016, ADR-017, ADR-018. Explore agents can list the routes by group (who may call it, its limit, its body cap, what it costs), three at a time; check their claims against the code before they go into the map.
   - Split 98b-98g into legs from the map, in RELAY.md, in neutral words: **no finding goes into this repo, a commit message or a PR title.**

## For Omar
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (Lablo-docs `omar-checklist.md` §3, "The consent in plain words"): the texts, and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's new listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía". The French long description is 3,773 of Samsung's 4,000 characters.
- His older items: `git show bf94c12b:HANDOVER.md`.
