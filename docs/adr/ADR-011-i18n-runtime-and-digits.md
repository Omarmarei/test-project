# ADR-011: The i18n runtime, our own formats, and Western digits in Arabic

- **Status:** Accepted. Omar confirmed Western digits everywhere on 2026-11-04 (relay leg 34), choosing it over Arabic-Indic per CLDR and over a user setting. The default stays reversible; see "Reversing the digit default".
- **Date:** 2026-11-03
- **Amends:** docs/architecture.md §1.2 (i18n runtime in `ui`, plural rules in `core`); implemented in RELAY step 12a (`packages/core/src/plural.ts`, `packages/ui/src/i18n/{message,format,runtime}.ts`, `apps/tv/src/i18n`)
- **Amended:** 2026-11-28 (RELAY step 61d): catalogs other than English load on demand, one file per language (below, "Catalogs on demand").
- **Amended:** 2026-12-01 (RELAY step 74a1): English words that only a lazy file reads live in that file (below, "A lazy file's English words").

## Context
v1 ships English and Arabic (RTL) from day one, on TV engines as old as Chromium 53 (2018 webOS 4).
- **`Intl.PluralRules` is missing on Chromium 53.** Arabic has six plural forms (zero, one, two, few, many, other), so a "plural" helper with two branches is wrong for most Arabic counts.
- **The TVs' ICU data is old and may be cut down.** Chromium 53's CLDR (about version 29) gave `ar-SA` the Islamic (Umm al-Qura) calendar by default; current CLDR gives it the Gregorian one. TV builds may also leave locales out of ICU. What `Intl.DateTimeFormat('ar-SA')` prints on a 2018 TV can't be tested without the TV.
- **Digits.** CLDR's defaults give Arabic-Indic digits (٠١٢٣) to ar-SA, ar-KW, ar-QA, ar-BH and ar-OM, and Western digits (0123) to ar-AE and plain `ar` (CLDR 42 and later). The plan doesn't choose. On our screens, several numbers are not ours to format: the provider's channel numbers (`tvg-chno`), the digits typed on the remote, years and episode numbers inside provider titles. They are all Western.
- A channel name from the provider inside one of our sentences ("Play {name}?") can reorder the punctuation around it when its direction differs from the UI's (a Latin name ending in a digit inside an Arabic sentence).

## Decision
**Plural rules in `core`** (`pluralCategory`, `PLURAL_CATEGORIES`): CLDR's English and Arabic rules written out. A test compares them with Node's full-ICU `Intl.PluralRules` on 0–10,000, negatives and fractions.

**Messages: a small ICU MessageFormat subset** (`parseMessage`, `formatMessage` in `ui`): `{name}`, `{n, number}`, `{n, plural, =N {…} one {…} … other {…}}` with `#`, and `{x, select, … other {…}}`. No apostrophe quoting. It fits `pseudoLocalize`'s brace rule, so en-XA accents only the message text. Each message is parsed once per locale; a message that fails to parse shows as written instead of throwing. A missing argument shows as `{name}`.

**Catalogs are the app's, as TypeScript** (`apps/tv/src/i18n/en.ts`, `ar.ts`): English is the source and the fallback, its keys are the `MessageKey` type, and `ar.ts` is a `Record<MessageKey, string>`, so tsc rejects a missing Arabic key. Tests check that both languages parse with the same arguments, that every plural gives each category its language has (all six in Arabic), that Arabic messages contain no Latin words of their own, and that no message leaves a placeholder unfilled in en, ar or en-XA. Both catalogs shipped in main.js; with two languages, loading on demand wasn't worth it. *(Superseded on 2026-11-28: the Arabic catalog had grown to 50.8 KB of main.js, and phase 2 adds languages; see "Catalogs on demand".)*

**Formats are ours, not `Intl`'s** (`format.ts`): numbers (grouping, at most 3 fraction digits), percent, 12/24-hour times, weekday and month names, a guide's day ("Tue, Nov 3" / "Tue 3 Nov" / "الثلاثاء، 3 نوفمبر"), a full date, and playback durations ("1:13:12"). The same output on every TV and in tests. Gregorian calendar, the TV's own time zone (a `Date`'s local fields). Per locale:
- **The catalog and the direction** come from the language: Arabic is RTL, everything else gets the English catalog left to right (so a Hebrew TV doesn't get English text laid out right to left).
- **Hour cycle:** 24-hour for en-GB and en-IE, 12-hour for the rest of English and for Arabic (ص/م), as CLDR. Canadian English writes a.m./p.m. A 24-hour time keeps two-digit hours ("08:05"), so a guide's column lines up.
- **Date order:** day first for Arabic and for en-GB, en-IE, en-AE, en-AU, en-NZ, en-IN and en-ZA; month first otherwise.
- **The region** comes from the locale tag, else from the TV's country.
- A test compares numbers, percents, times, names and dates with Node's ICU for en-US, en-CA, en-GB, ar-AE and ar-SA (Western and Arabic-Indic digits), ignoring only ICU's bidi marks and narrow spaces.

**Arabic uses Western digits by default** (`DEFAULT_DIGITS = 'latn'`), with the Latin percent sign. Arabic-Indic digits are implemented (`digits: 'arab'`: ٠١٢٣, ٬ and ٫ separators, ٪) and tested, ready for a setting.
- Why: a channel row or the info bar would otherwise mix two digit forms (the provider's channel number "101" next to our time "٨:٠٥"). The remote's digits are Western, and so are most numbers inside provider titles. The GCC's big streaming apps (Shahid, OSN+, Netflix in Arabic) show Western digits in their Arabic UIs.
- Channel numbers and other provider data are never reshaped, in either mode.

**The provider's text is isolated in our sentences.** Every text argument goes in between FIRST STRONG ISOLATE (U+2068) and POP DIRECTIONAL ISOLATE (U+2069), as Mozilla's Fluent does for every placeable. Numbers aren't isolated. Components still put `dir="auto"` and `translate="no"` on provider text they show on its own (step 11b). Step 12b added marks around the isolate for the TVs' engines (below).

### Isolation on the TVs' engines (step 12b, 2026-11-03)
The old-engine harness measured it: **Chromium 53, 56 and 68 draw FSI/PDI at zero width but ignore them for bidi.** In an RTL line, a count after a Latin name ending in a digit joined the name's run (`MBC 1 · 240`, rule W7), and a name starting with a digit split, the same as with no isolates. Current Chromium isolates correctly. Those TVs (webOS 4–5, Tizen 4–5.5, 2018–2020) are much of the GCC's installed base.

They do honour LRM and RLM. So core's `isolateText(text, around)` writes `outer + inner + FSI + text + PDI + inner + outer`:
- `inner` is the text's first-strong direction, the one FSI would pick: the text's own leading and trailing digits and punctuation stay with it.
- `outer` is the sentence's direction: what follows sees a strong character of the sentence, not the text's last one.
- The marks must be outside the isolate: with the inner mark inside it, Chromium 53 still split a leading digit.

The harness checks both lines on every engine, each against a control without isolation that must show the problem, and e2e runs the same probe in current Chromium. Elements (`<bdi>`, `dir="auto"`) also isolate on Chromium 53, but `t()` returns strings, and the components take string labels.

## Consequences
- Adding a language means a catalog, its plural rule in `core`, and its names and formats in `format.ts`. That is the price of not trusting the TVs' ICU.
- Main's own code grew by about 9 KB (the runtime, the formats and the catalogs; Arabic text is `\uXXXX`-escaped by terser's `ascii_only`). No new core-js polyfill: `split` and `new RegExp` were avoided because their polyfills cost about 2 KB and 7 KB.
- Each text argument carries six invisible characters. Tests and code that compare text use core's `stripIsolates`, which also removes LRM and RLM (the provider's own included).
- e2e tests that read text must expect the isolation around names (`isolated()` in `e2e/gallery.spec.ts` calls `isolateText`).

### Catalogs on demand (RELAY step 61d, 2026-11-28)
**Context.** Step 61a's retarget to Chromium 68 freed 26.0 KB of main.js, less than the 30 KB phase 2 asked for (main.js 470.6 of 500 KB on Tizen). The Arabic catalog was 50.8 KB of it (UTF-8, terser's `ascii_only` off since step 32d3a), parsed at every start, though a viewer reads one language. Step 84 adds French and Spanish.

**Decision.**
- **English stays in main.js:** the source, the fallback and the first start's. Every other language is a lazy file of its own (ADR-014's loader): `ar.js` now, `fr.js` and `es.js` with step 84. A viewer loads only theirs. en-XA is made from English at runtime.
- **`loadLanguage(language)`** (`apps/tv/src/i18n/index.ts`, `createLanguages`) loads a language's file once (a second call while it loads waits for it) and answers the language that will show: the one asked, or `en` when the file failed or took longer than the lazy files' 15 s. A failed file is asked for again next time; one that comes after the limit is still kept.
- **`appI18n` never paints a language whose catalog isn't in:** it gives English in the same region instead (`ar-SA` → `en-SA`, left to right). The runtime's `Catalogs.ar` is optional, its keys falling back to English, as a safety net.
- **Every root that sets `<html lang dir>` waits for its catalog before it paints in that language**, behind the spinner it already shows: the live screen (the profile's language, else the TV's; on Settings › Language's switch the old language stays painted until the file is in), onboarding and the backup look-up (both always load Arabic too: onboarding's first screen shows both languages, and "Welcome back" is in a language known only after the restore), the gate, and the developer galleries.
- **A failed load shows the app in English** in the TV's region: no "Try again", since at the start there is no screen under it and English is a working app.

**Consequences.**
- main.js 470.6 → 420.8 KB on Tizen and 456.9 → 407.0 KB on webOS; `ar.js` 50.9 KB of its 200 KB lazy budget.
- An Arabic TV's first screen waits for one more local file (a few tens of ms from the TV's storage), in parallel with nothing: the profile read comes first. The first start always loads `ar.js` (onboarding's bilingual first screen).
- Unit tests see every catalog (`test/vitest-setup.ts` registers Arabic in `apps/tv/src/i18n/loaded.ts`); the loading is tested with fake files and timers, and `e2e/tv-bundle.spec.ts` starts the store build on an Arabic TV with and without `ar.js`.

### A lazy file's English words (RELAY step 74a1, 2026-12-01)
**Context.** main.js was at 494.0 of 500 KB on Tizen, with steps 74–76 still to add the licence's Buy screen, the voucher entry and two stores' words. 87 of English's 88 `licence.*`/`lock.*` words (about 5.5 KB) were read only by licence.js's screens; main read only the live header's countdown (`licence.chip`).

**Decision.**
- **English comes in parts.** Main's (`apps/tv/src/i18n/en.ts`) is in main.js. licence.js's (`en-licence.ts`, `EN_LICENCE`) is in licence.js: `APP_LAZY` lists the file with `apps/tv/src/licence/screens/`, so the build fails if main.js holds it.
- **licence.js adds its words when it opens** (`openLicence` calls `addEnglish(EN_LICENCE)` before making anything). main's host shows the loading screen until then, so none of its screens paints without its words.
- **`addEnglish`** (`loaded.ts`) makes a new `LOADED.en` with both parts. Main's catalog stays as written. A runtime made before finds the words through its fallback to `LOADED.en`.
- **`MessageKey`** is main's keys plus `LicenceKey`, by a type-only import (erased: `onlyRemoveTypeImports`). Arabic keeps every key in `ar.ts`: ar.js is a lazy file already, so moving its licence words would shrink ar.js, not main.js.
- **A source test decides the parts** (`en-licence.test.ts`): it finds each key's quoted literal in the app's sources (no tests, no catalogs). Every licence.js key is read only under `licence/screens/`, and at least once. No key of main's is read by licence.js alone. The parts share no key, and together they hold Arabic's keys.
- **From here every licence word (steps 74–76) goes in `en-licence.ts`.** Another lazy file's words can follow the same pattern: a part beside the catalog, its `APP_LAZY` line, an `addEnglish` call when it opens, and its rule in the source test.
- **remote.js followed it (step 78a1):** the phone remote's words (`remote.*`) are in `en-remote.ts` (`EN_REMOTE`, `RemoteKey`), added by `openRemote`; the source test's rule is `apps/tv/src/remote/`. Settings' row (`settings.remote`, `settings.remoteHint`) stays in main's part, since settings.js reads it.
- **search.js and "Welcome back" followed it (step 102c, for the player's commands' room):** the search screen's words are in `en-search.ts` (`EN_SEARCH`, `SearchKey`), added by `openSearch`, `APP_LAZY` lists the file with search.js; the header's button (`search.open`) and the title (`search.title`, which Help reads too) stay in main's part. "Welcome back"'s (`backup.welcome*`, `apps/tv/src/backup/BackupStartApp.tsx`, a startup.js source) joined startup.js's `en-viewers.ts`; its "Continue" stays in main's, as onboarding.js reads it too. The source test learns both files (`SEARCH_FILES`, `STARTUP_FILES`). Samsung's main.js 1,172 bytes smaller with the commands in (498.7 KB).
- **prayer.js's cards followed (step 102d3a, for the screen sizes' room):** the prayer alerts' card words (`prayerAlert.*`) are in `en-prayer.ts` (`EN_PRAYER`, `PrayerKey`), added by `openPrayer`; `APP_LAZY` lists the file with prayer.js. The prayers' names (`prayer.*`, which Settings reads too) and Ramadan's countdowns stay in main's part. The source test learns prayer.js's files (`PRAYER_FILES`). Samsung's main.js 525 bytes smaller.
- **Words two lazy files share (step 102d3b, for the guide's and movies' sizes):** the source form's fields (`field.*` but `field.name`, which the favourites panel reads), its hint and buttons (`onboarding.typeHint`, `onboarding.add`, `loading.edit`), `settings.backup` and the restore's results (`backup.restoreConfirm/Failed/Newer/Other`) are read by setup (onboarding.js) and Settings (settings.js) alone. They are a lazy file of their own, en-forms.js (`en-forms.ts`, `EN_FORMS`, `FormsKey`), which tv-views.tsx asks for beside each of the two and adds before it opens, as en-settings.js beside settings.js. The source test has a describe of its own (both files' readers allowed). Samsung's main.js about 0.8 KB smaller.
- **The touch app's own words (step 103b1):** a word only the touch app shows (the tab bar's "Library", `touch.library`, and "Search", `touch.search`) is in `en-touch.ts` (`EN_TOUCH`, `TouchKey`), added by touch.js's `openTouch`; `ANDROID_LAZY` lists the file with touch.js, so a TV's main.js never holds it. The tab bar's other names are main's (`home.title`, `live.title`, `guide.title`). The search tab got its own word in step 103b3: the TV's `search.open` (French "Rechercher") was cut in a 360 px phone's bold tab on CI's Linux fonts, so a cramped touch label gets a shorter `touch.*` word rather than a shorter TV word. The source test reads `touch/` as touch.js's.

**Consequences.**
- main.js 494.0 → 488.7 KB on Tizen and 478.4 → 473.1 KB on webOS; licence.js 31.7 → 37.1 KB of its 200 KB. No core-js module came in (per-file probe).
- A runtime that asked for a licence.js key before the file loaded would keep showing the key (its parse cache). No screen does: main reads none of those keys, and the source test keeps it so.
- Tests and e2e that read licence words use `ENGLISH` (`apps/tv/src/i18n/english.ts`: both parts, never imported by the app). `test/vitest-setup.ts` adds licence.js's words as it registers Arabic; `apps/tv/src/lazy/licence-file.test.ts` loads the real licence.js with main's English only and checks that the words come in.

### Four languages (RELAY step 84a1, 2026-12-07)
**Decision.** `Language` is `'en' | 'ar' | 'fr' | 'es'`, the same list as core's `PluralLanguage`. A tag's first subtag picks it (`fr-CA` → `fr`), and any other language reads English.
- **Plurals:** French and Spanish use `one`, `many` and `other`. French's `one` covers a whole part of 0 or 1. Spanish's `one` is exactly 1. `many` is a whole number of millions in both.
- **One set of formats each, whatever the TV's region:** CLDR's fr-CA and es-US, Lablo's markets. French writes `1 234,5`, `35 %` and `20 h 05`, with no-break spaces so a number or a time never wraps. Spanish writes `1,234.5` and `8:05 p.m.`; dates `mar, 3 de nov` and `martes, 3 de noviembre de 2026`. The TV's own 12/24-hour override still applies.
- `test/i18n-cldr.test.ts` compares both with Node's ICU, the spaces made plain on both sides. `format.test.ts` pins the no-break spaces.
- **The picked language's locale is `pickedLocale`** (`apps/tv/src/i18n/index.ts`): the TV's own locale when the pick is the TV's language, else the pick in the TV's region (`languageTag`). The live screen, onboarding and "Welcome back" use it. The old "switch to the other of two languages" would have shown Arabic on a French TV whose viewer picked English; `switchedTag` is left only for the gallery.
- **French and Spanish have no files until steps 84c and 84d:** `loadLanguage('fr')` answers `en` at once, and `appI18n` paints English in the TV's region (fr-CA → en-CA).

**Consequences.** main.js grew about 1.3 KB on Tizen (to 479.3 of 500 KB), for the names and signs. Spots that take `'en' | 'ar'` map French and Spanish to English until their own sub-steps: Help (84e1) and the phone helper's language (84c).

### The languages as a list (RELAY step 84a2, 2026-12-07)
**Decision.** The TV loads the languages it shows, and no others. `LANGUAGES` (`apps/tv/src/onboarding/onboarding-state.ts`) is the list offered; a language joins it only in the step that adds its catalog (84c, 84d).
- **Onboarding's first screen loads no catalog.** Its titles are `CHOOSE_LANGUAGE` in main (each language's own "Choose your language", beside `LANGUAGE_NAMES`): every offered language's, the TV's language first when it is offered, each with its `lang` and never translated. `onboarding.chooseLanguage` left the catalogs.
- **Each start loads the TV's language** (onboarding, the backup look-up), plus a pick an earlier start saved, instead of always Arabic.
- **A pick waits for its file** (`OnboardingOptions.catalogs`) before the disclaimer, so that screen never paints in the language before and can't be accepted unseen. A file that fails shows English; the saved pick asks for it again at the next start. A newer pick, Back or `dispose` while it loads drops it.
- **"Welcome back" waits for the restored language's file** (`BackupStartOptions.catalogs`): the look-up's screen stays until then. After Settings' "Restore it", main loads the profile's language beside startup.js, so "Welcome back" paints at once.
- Settings reads the page's language among `LANGUAGES` (`offeredLanguage`). The gallery's button steps through `LANGUAGES` (`stepLanguage`, in the TV's region), and `otherLanguage` and `switchedTag` are gone.

**Consequences.** An English TV's viewer who picks Arabic waits for ar.js (83 KB, a local file) before the disclaimer; an OK pressed meanwhile picks Arabic again. One e2e (onboarding's relaunch) now waits for the disclaimer between its keys. main.js grew 0.5 KB on Tizen (479.8 of 500 KB).

### French (RELAY step 84c, 2026-12-07)
**Decision.** French is offered: `LANGUAGES` is `['en', 'ar', 'fr']`, and the phone helper carries it too (`RELAY_APP_LANGS`, helper-prefs' `relayLang`).
- **The catalog is `fr.ts`, in the lazy file fr.js** (`APP_LAZY`). The loaders are one list, `LANGUAGE_FILES` (`apps/tv/src/i18n/language-files.ts`), which `index.ts` passes to `createLanguages`. Spanish joins it in 84d.
- **Quebec French, written as a draft.** Formal "vous". Quebec's words: courriel, NIP, jumeler, téléverser. The TV is "télé" (feminine) throughout, shorter than "téléviseur". OQLF typography: « » with U+00A0 inside, U+00A0 before `:` and `%`, no space before `; ! ?`. Agents drafted it in three parts, and a native reviewer checks it in 84h.
- **The draft can't ship.** `export const CATALOG_DRAFT = true;` marks it. `tools/build/src/catalog-gate.ts` (`DRAFTED_CATALOGS`) refuses `build:tv --release`, and `release:check` lists it, until the reviewer's pass sets the flag to false. 84d adds es.ts to the list.
- **Lablo Lab carries Arabic alone.** The lab is one file, so every catalog loader is inlined there: fr.js took it to 526.1 of 500 KB. `LAB_SWAPS` (`tools/build/src/bundle.ts`) swaps `language-files.ts` for `language-files.lab.ts` in the lab build. A French pick shows English there, as any language with no file does.
- **The Buy screen's "the payment screens are in English" line** shows for every language but English, since Paymentwall's screens are English only.

**Consequences.** fr.js is 67.0 of its 200 KB; main.js 480.4 of 500 KB on Tizen (+0.6: the third title and name); the lab 459.0. A third language moves the remote's paths: in the right-to-left dialog, LEFT from Arabic reaches French, and the gallery's button goes English → Arabic → French → English. catalogs.test checks French's keys, arguments, `one`/`many`/`other` plurals, fr-CA placeholders, typography and words; `e2e/language.spec.ts` starts a fr-CA TV in French.

### Spanish (RELAY step 84d, 2026-12-07)
**Decision.** Spanish is offered, the last of the four: `LANGUAGES` is `['en', 'ar', 'fr', 'es']`, and so is the phone helper's `RELAY_APP_LANGS`. helper-prefs' `relayLang` now passes the language through; its type keeps the two lists in step.
- **The catalog is `es.ts`, in the lazy file es.js** (`APP_LAZY`), loaded through `LANGUAGE_FILES` like ar and fr. `language-files.lab.ts` stays Arabic alone.
- **US Latin American Spanish, written as a draft** for US Hispanic viewers. Formal "usted". Latin American words: presionar, correo electrónico, PIN, vincular, subir/descargar. The TV is "televisor" (masculine) throughout, and Live TV is "TV en vivo". Catch-up is "diferido", Settings "Configuración", Back "Atrás". Every question opens with ¿ and every exclamation with ¡; quotes are “ ”; no U+00A0. Plurals give `one`, `many` (exact millions, "1,000,000 de canales") and `other`; es-US groups digits with commas. Agents drafted it in three parts, and a native reviewer checks it in 84h.
- **The draft can't ship:** es.ts carries `CATALOG_DRAFT = true` and is in `DRAFTED_CATALOGS`, so `build:tv --release` and `release:check` name both catalogs.

**Consequences.** es.js is 65.7 of its 200 KB; main.js 480.5 of 500 KB on Tizen (+0.1); the lab unchanged at 459.0. A fourth language moves the remote's paths again: in the right-to-left dialog, LEFT from Arabic reaches French, then Spanish, and the gallery's button goes English → Arabic → French → Spanish → English. catalogs.test checks Spanish's keys, arguments, plurals, es-US placeholders and counts, typography and words (no tú forms, "email" or "pulse"; "televisor"); `e2e/language.spec.ts` starts an es-US TV in Spanish.

### Help and legal text by language (RELAY step 84e1, 2026-12-07)
**Decision.** Settings › "Help" and "About Lablo"'s terms and privacy policy ride each language's own file, as its catalog does, and settings.js holds none of either. Help came first (leg 386), the legal text second (leg 387, below).
- **One file per language:** `apps/tv/src/i18n/help-<language>.ts` (`englishHelp`, `arabicHelp`, `frenchHelp`, `spanishHelp`), each a function of the catalog's names (`HelpNames`) in help-text.ts's shape. Each catalog file re-exports its help (`ar.ts`, `fr.ts`, `es.ts`); English's is re-exported by `en-settings.ts`. `APP_LAZY` holds each in its file.
- **`HELP` keeps them** (`apps/tv/src/i18n/loaded.ts`, beside `LOADED`): `LANGUAGE_FILES`' loaders set it as the catalog arrives, and main's `settings` loader sets English with `addEnglish`. `helpTopic` reads the page's language and falls back to English, as the catalogs do.
- **French and Spanish help are drafts** (agents, leg 385), in `DRAFTED_CATALOGS` with their own `CATALOG_DRAFT`. French: « » and `:` with U+00A0. Spanish: “ ”. Codes stay untranslated; Info, Prev, Guide, Audio, Subtitles and CH+/CH− stay as the remote prints them.
- **Lablo Lab carries no help:** it has no Settings, so its Arabic loader takes the catalog alone and the help is tree-shaken out.

**Consequences.** settings.js 194.9 → 187.4 KB of 200 (Tizen); en-settings.js 25.4 → 28.7, ar.js 83.0 → 87.4, fr.js 71.1, es.js 65.7 → 69.5; main.js 480.6 (+0.1); the lab unchanged at 459.0. help-page.test checks fr and es blocks, codes, quotes and typography; `e2e/help.spec.ts` walks every page in fr-CA and es-US too (each inside the safe area); `e2e/tv-bundle.spec.ts` checks each help line sits in its own file alone.

**The legal half (leg 387).** `packages/protocol/src/legal.ts` is split, and the web keeps its imports:
- **`legal-common.ts`** imports nothing: the types, `LEGAL_DRAFT` and `LEGAL_DRAFT_MARK`, the contact address, the retention numbers, the licence's and the relay rooms' numbers (step 85a1: copies, each pinned to its constant in legal.test.ts) and `LEGAL_FACTS` (the facts the texts quote). settings.js holds only this part.
- **`legal-en.ts` and `legal-ar.ts`** hold each language's documents and chrome (GeoNames' credit included) as one function of the facts (`englishLegal`, `arabicLegal`), importing only types. A module shared by two lazy files would be a chunk of its own, which the TV's loader can't load: the build refuses it.
- **`legal.ts`** re-exports the common part and puts both languages together (`LEGAL_DOCS`, `LEGAL_CHROME`, `legalDoc`) for the web pages and the tests. No TV file holds it.
- **On the TV, `LEGAL`** (loaded.ts, beside `HELP`) keeps each language's function: English from en-settings.js (main's `settings` loader), Arabic from ar.js (`LANGUAGE_FILES`' loader, `withTexts`). `legalText(language)` (settings/legal-text.ts) reads the page's language with English as the fallback; French and Spanish read English's until counsel's text arrives (84e3; since then their own drafts, below). The text names its language (`lang`), and the draft's mark follows it. Lablo Lab keeps no legal text.
- **The release gate** (`tools/build/src/legal-gate.ts`) reads the flag in legal-common.ts and looks for counsel's placeholders in every `legal*.ts` but the tests, so 84e3's French and Spanish files are covered when they land.

**Consequences (legal half).** settings.js 187.4 → 173.6 KB of 200 (Tizen; with help, 194.9 → 173.6 for the step); en-settings.js 28.7 → 34.6, ar.js 87.4 → 96.1; main.js 480.7; the lab unchanged at 459.0. legal.test checks each file's imports and that each text is written from the facts; about-page.test checks the page's language, the English fallback, the mark and the page count; `e2e/about.spec.ts` walks a French TV too (English text, French Settings); `e2e/tv-bundle.spec.ts` checks each language's legal line sits in its own file alone.

### The website in four languages (RELAY step 84e2, 2026-12-07)
**Decision.** apps/web speaks the TV's four languages: home, buy, legal, phone (`/p`, `/h`), remote (`/r`) and the email updates' pages.
- **`LANGS`** (`apps/web/src/phone/lang.ts`) is `['en', 'ar', 'fr', 'es']`. `?lang=` picks the language; without it, the first of the four in `Accept-Language` by its weights (`de-DE,fr;q=0.5` gives French); else English. A test pins `LANGS` to the TV's `RELAY_APP_LANGS`, and the TV's `pageLang` (the link a TV makes to the buy page) to the same four (`PAGE_LANGS`).
- **`LOCALES`** formats each language's prices and dates as the TV does: `en`, `ar-u-nu-latn` (Latin digits), `fr-CA` (`19,99 $ US`, with U+00A0) and `es-US` (`$19.99`). `priceText` and the helper page's "added" date read it.
- **The catalogs** `catalog-fr.ts` and `catalog-es.ts` (417 keys each) were drafted by agents (`artifacts/web-kit/`, gitignored) in the TV's French and Spanish (Quebec French, US Latin American Spanish; the TV's words where the site says the same thing). Each carries `CATALOG_DRAFT = true` and sits in `DRAFTED_CATALOGS`, so a TV release waits for their review too: the buy page and the phone remote are the TV's. The confirmation mail's words (`CONFIRM_MAIL_WORDS`) and Paymentwall's product names (`SALE_PRODUCT_NAMES`) in fr and es are drafts with no flag; omar-checklist §2 names them for the reviewer.
- **The language switch shows the other three**, each in its own name, `lang`, `dir` and `hreflang` (`phone/LangSwitch.tsx`): links on the plain pages (`LangLinks`: home, buy, legal, a `<nav>`), buttons on the phone and remote pages, which keep their state (`LangButtons`, a `role="group"`). Its name is `lang.switch` ("Language"). Each choice's test id is `<group>-<lang>`. The email updates' pages have none: their language comes from the mail's link. The four groups wrap (`display: flex; flex-wrap: wrap; gap`) so a 320 px phone keeps them on screen.
- **Legal text by language: `legalLangOf`** (`legal/legal-lang.ts`, a module of its own so the buy page doesn't take legal.css). French and Spanish read English's terms and privacy policy until counsel's text arrives (84e3; since then their own drafts, below, and no page marks a legal part `lang="en"`). Their legal page has `lang="en"` on its root (`data-lang` keeps the page's language, which its links carry on); the home page's quotes and the home and buy pages' legal links say `lang="en"` too.

**Consequences.** Every page's client script carries the four catalogs (`CATALOGS`): the shared chunk is 187 KB raw, 52 KB gzipped, of which French and Spanish are about 60 KB of source. The website has no size budget; splitting the catalogs per language is the fix if one is set. phone-catalog.test checks fr and es keys, placeholders, plurals and typography (OQLF spacing, ¿ ¡); buy.test the fr-CA and es-US prices; subscribe.web.test each language's mail line by line. e2e:web reads every page in fr and es, each view fitting at 412 and 320 px (home, buy with a TV's `?h=` views, legal, phone, subscribe, the remote's pad); the legal paragraphs break a long address (`overflow-wrap: break-word`), which spilt 6 px at 320 px in every language. The remote page's other views (the box, search, lineup, edits, helper) are checked in fr and es by unit tests only: RELAY 84f.

### Legal text in French and Spanish (RELAY step 84e3, 2026-12-07)
**Decision.** The terms of use and the privacy policy exist in French and Spanish, drafted in leg 391 from the English (the same sections and paragraphs, the same facts), each a draft for counsel with its own mark (`LEGAL_DRAFT_MARK.fr` "Ébauche pour révision juridique", `.es` "Borrador para revisión legal"). The TV's About and the web's `/terms` and `/privacy` read them; counsel reviews them with the rest (omar-checklist §3), and the native reviewers with the catalogs (84h).
- **Files:** `packages/protocol/src/legal-fr.ts` (`frenchLegal`) and `legal-es.ts` (`spanishLegal`) in legal-en.ts's shape, importing only types; `LegalLang` is the four; `legal.ts` puts the four together and exports `LEGAL_LANGS`. Subpath exports and the eslint allow-list name both.
- **Words:** the TV's own, so a text quotes what the screen says: Quebec French ("télé", "jumelage", "soutien", "Paramètres", « Envoyer un rapport au soutien »), US Spanish ("televisor", "credenciales", "vinculación", "soporte", "Configuración", “Enviar un informe a soporte”). "Email updates" is the website's « Nouvelles par courriel » / "Novedades por correo". French follows OQLF typography (U+00A0 inside « » and before `:`, and between a number and its unit; the typographic apostrophe).
- **A label's colon** is the text's own (`LegalChrome.colon`): French's is U+00A0 then `:`. The web's "Last updated" and "Contact" lines use it.
- **On the TV,** fr.ts and es.ts re-export their text and their loaders pass it to `withTexts`, whose `legal` is now required (every language file brings one). `APP_LAZY` holds legal-fr.ts in fr.js and legal-es.ts in es.js. `legalText` needed no change: a French TV reads English's only until fr.js has come.
- **On the web,** `legalLangOf` returns the page's language: no page marks its legal parts `lang="en"` any more. It stays the one place a page asks, so a site language added before its legal text stops the build there.
- **The release gate** (`legal-gate.ts`' `DRAFT_PHRASES`) now knows each language's placeholders and marks ("avant le lancement", "texte final", "antes del lanzamiento", "texto final", and Arabic's «قبل الإطلاق» and «النص النهائي», which it had missed since step 40d), matched whatever their case.

**Consequences.** fr.js 71.1 → 78.6 KB of 200 and es.js 69.5 → 76.4 (Tizen); settings.js 173.7, main.js 480.7, unchanged in effect. legal.test checks all four: the same sections and paragraph counts, each section under the TV page's 620 characters (French's "No warranty" needed two sentences tightened), no line shared between languages, each title its About row's name, the facts, and French and Spanish typography. about-page.test checks the rows, buttons and the support button's quote against each catalog; `e2e/about.spec.ts` walks a French and a Spanish TV in their own text; `e2e/tv-bundle.spec.ts` finds each language's legal line in its own file alone; the web's legal-page.test and e2e read each language's own text.

### The legal text in files of its own (2026-12-17)
**Decision.** Each language's terms, privacy policy and key points are a lazy file of their own (`legal-en.js`, `legal-ar.js`, `legal-fr.js`, `legal-es.js`), no longer part of ar.js, fr.js, es.js and en-settings.js. This replaces where steps 84e1 and 84e3 put them.
- **Why:** setup shows the terms before "I agree", in English too, and setup has no Settings file; the full text will be several times longer; and every Arabic, French or Spanish start loaded it for nothing.
- **How:** `apps/tv/src/legal/legal-files.ts`'s `loadLegal(language)` puts the file into `LEGAL`. Setup waits for it with the language's catalog: with no terms to show nothing can be agreed to, so the pick stays and the next press asks again. Settings' "About Lablo" waits for it too. A TV that is asked at its start and whose file doesn't load starts as before, and is asked at the next start.
- **The documents' page** (`apps/tv/src/legal/DocPage.tsx`, with its CSS in `doc.css`) is settings.js's, and onboarding.js has a copy (`LAZY_COPIES`), as ADR-014 does for other shared parts.

**Consequences.** ar.js and the others are smaller by their text; the four files are 18 to 28 KB, and drafts of the full length measured 128 KB of 200 in Arabic.

### Reversing the digit default
Set `DEFAULT_DIGITS = 'arab'` in `packages/ui/src/i18n/format.ts`, or pass `{ digits: 'arab' }` from a settings screen through `resolveLocale`. Nothing else changes: the formatters, tests and fonts (U+0660–066C are in the Arabic subset) already handle it.
