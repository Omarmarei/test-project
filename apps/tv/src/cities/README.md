# The city list (RELAY step 69c1)

The cities a viewer picks for prayer times. They ship in `cities.js`, a lazy file the TV app loads on
the first ask (`apps/tv/src/lazy/cities-file.ts`).

## Licence

City names and coordinates: GeoNames (geonames.org), CC BY 4.0, filtered and changed by Lablo;
provided as is.

- **Source:** GeoNames' daily dumps `cities15000.zip` and `alternateNamesV2.zip`
  (https://download.geonames.org/export/dump/), of the date `cities-data.ts` states.
- **Licence:** Creative Commons Attribution 4.0 International
  (https://creativecommons.org/licenses/by/4.0/). GeoNames provides the data "as is", without
  warranty.
- **Changed by Lablo:** only some cities are kept (below); coordinates are rounded to hundredths of
  a degree; Arabic names are chosen, stripped of tashkeel, corrected, or written where GeoNames has
  none (`tools/cities/src/hand.ts`); some English names are changed and spellings added for search;
  a city is filed under another country (Jerusalem, which GeoNames files under Israel, under
  Palestine: `hand.ts`'s `add`, step 78y2).

About's info page and the terms carry the same credit, with the licence's address (step 69c2:
`GEONAMES_CREDIT` in `packages/protocol/src/legal.ts`; CC BY 4.0 §3(a): the creator, the licence, its
link, the disclaimer, and that the data was changed).

## What is in it

`pnpm cities` (`tools/cities/`) writes `cities-data.ts`; never edit it by hand. It keeps:

- the Arab countries' towns of 15,000 people or more (SA AE KW QA BH OM YE, EG SD LY TN DZ MA MR,
  JO LB SY PS IQ), with an Arabic name: GeoNames' own, or for a town of 50,000 or more without one,
  Lablo's;
- the US's and Canada's cities of 50,000 or more, with their state or province;
- Europe's of 250,000 or more (the EU's large members, the UK, Norway, Switzerland, the Balkans,
  Türkiye);
- every capital there;
- Jerusalem, under Palestine as «القدس» / Jerusalem (GeoNames' row 281184, its point and
  population; GeoNames files it under Israel, and East Jerusalem under Palestine only as a city
  section);

and leaves out city sections, settlements, destroyed places and groups of places (GeoNames' `PPLX`,
`STLMT`, `PPLW`, `PPLQ`, `PPLH`, `PPLS`), and the towns `hand.ts` excludes.

- `city-book.ts`: the data's shape, its parsing, the folding and the search.
- `countries.ts`: each country's names in English and Arabic and its default prayer method.
- `cities.ts`: `cities.js`'s entry.
