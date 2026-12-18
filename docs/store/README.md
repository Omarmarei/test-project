# Store documents (RELAY step 44)

The submission pack of PLAN.md §7, drafted from what the app does today. Store accounts, counsel's legal text, the real screenshots and the test server are Omar's (steps 46, 47); the domain and the production server are live (step 34). These files are what goes into them.

| File | For | Status |
|---|---|---|
| `listing-en.md`, `listing-ar.md` | Name, descriptions, keywords, disclaimer, age-rating answers (both stores) | Draft. Arabic needs the native review (step 46) |
| `listing-fr.md`, `listing-es.md` | The same in Quebec French (the Canada listing) and US Spanish (the US page's Spanish), line for line with `listing-en.md` | Draft (step 84g). The native reviewers' pass (84h). Step 85b added the paid paragraph to all four (only where the lock is on; `listing-en.md`, "The paid paragraph"), pinned by `test/store-listings.test.ts` |
| `screenshots.md` | Shot list, rules, capture method | Method only; images are made at step 47 |
| `lg-submission.md` | LG UX scenario + self-checklist answers | Draft; re-map to LG's current checklist at step 47 |
| `samsung-submission.md` | UI Description outline (for the PPTX), package fields, self-checks | Draft; PPTX built at step 47 |
| `samsung-tester-notes.md` | Test info for both stores, with the licence's vouchers and Samsung's test buyer (step 85b) | Template; its angle-bracket values go in the store's form only, never here (`release:check` refuses a copy that lost one, or any voucher-shaped code in `docs/store/`) |
| `test-server.md` | Public test server runbook | `[needs Omar]`, nothing done |
| `Lablo-docs/store/payments-questions.md` | The two tickets on paid features (Samsung Checkout, LG and Paymentwall), ready to paste; the answers go under them | Ready (step 70a). Omar sends them by 3 Dec |
| `beta.md` | Step 46's closed beta: how testers get a build on LG and Samsung (from the stores' own pages), the invitation (en/ar), the feedback questions, what Lablo collects meanwhile, Omar's checklist | Draft (step 52). The route per store is Omar's choice; the Arabic needs the native read (step 46) |

## Listing lines that depend on other steps
- **Accessibility paragraph** (larger text, captions, the pointer): the same for both stores. The Voice Guide goes into Samsung's form, and into LG's only once heard on an LG (`listing-en.md`, "Phase 2's features and the length").
- **Countries and listing languages:** `lg-submission.md` (US, Canada, the GCC; which listing goes with which country) and `samsung-submission.md` (the US first; Canada and the GCC after the Partner contract). A store's countries are never more than the signed config opens (`offer`).
- **Privacy/terms links:** the domain is live (lablo.net, step 34); they need counsel's text (`LEGAL_DRAFT` false) and the site published (Omar's word). `pnpm build:tv --release` refuses until then.
- **The paid paragraph** (trial, licence, 5 TVs, refund): only for a store and country where the signed config locks Lablo; no price in any listing (`listing-en.md`, "The paid paragraph").
- **Search tags, rating, categories:** re-check against each store's form when it is opened; store fields change.

## Rules that never change
No provider, broadcaster or league names; no real logos in any screenshot; no "free" (Lablo is paid, PLAN-2 §2), "free channels", "unlimited" or "codes" as search words, because we serve none of them (the listings may name the app's own "Lablo code"); no link to anyone's panel; the line "Lablo provides no content" stays in every listing. Real credentials never go in this repo.
