# Store documents (RELAY step 44)

The submission pack of PLAN.md §7, drafted from what the app does today. Store accounts, the domain, counsel's legal text, the real screenshots and the test server are Omar's (steps 34, 46, 47); these files are what goes into them.

| File | For | Status |
|---|---|---|
| `listing-en.md`, `listing-ar.md` | Name, descriptions, keywords, disclaimer, age-rating answers (both stores) | Draft. Arabic needs the native review (step 46) |
| `listing-fr.md`, `listing-es.md` | The same in Quebec French (the Canada listing) and US Spanish (the US page's Spanish), line for line with `listing-en.md` | Draft (step 84g). The native reviewers' pass (84h); no "free" (step 85b adds the paid lines to all four) |
| `screenshots.md` | Shot list, rules, capture method | Method only; images are made at step 47 |
| `lg-submission.md` | LG UX scenario + self-checklist answers | Draft; re-map to LG's current checklist at step 47 |
| `samsung-submission.md` | UI Description outline (for the PPTX), package fields, self-checks | Draft; PPTX built at step 47 |
| `samsung-tester-notes.md` | Test info for both stores | Template; credentials filled from the live server |
| `test-server.md` | Public test server runbook | `[needs Omar]`, nothing done |
| `payments-questions.md` | The two tickets on paid features (Samsung Checkout, LG and Paymentwall), ready to paste; the answers go under them | Ready (step 70a). Omar sends them by 3 Dec |
| `beta.md` | Step 46's closed beta: how testers get a build on LG and Samsung (from the stores' own pages), the invitation (en/ar), the feedback questions, what Lablo collects meanwhile, Omar's checklist | Draft (step 52). The route per store is Omar's choice; the Arabic needs the native read (step 46) |

## Listing lines that depend on other steps
- **Accessibility paragraph** (Voice Guide, captions, larger text): true only after step 43 ships it. Cut or edit the paragraph in every language if 43 slips.
- **Countries and listing languages:** `lg-submission.md` (US, Canada, the GCC; which listing goes with which country) and `samsung-submission.md` (the US first; Canada and the GCC after the Partner contract).
- **Privacy/terms links:** need the domain (step 34) and counsel's text (`LEGAL_DRAFT` false). `pnpm build:tv --release` refuses until then.
- **Search tags, rating, categories:** re-check against each store's form when it is opened; store fields change.

## Rules that never change
No provider, broadcaster or league names; no real logos in any screenshot; no "free channels", "unlimited" or "codes"; no link to anyone's panel; the line "Lablo provides no content" stays in every listing. Real credentials never go in this repo.
