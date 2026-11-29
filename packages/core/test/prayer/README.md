# Prayer-time test data (RELAY step 69a)

`packages/core/src/prayer-times.test.ts` reads these files.

## Published tables (from adhan-js)

Copied unchanged from adhan-js's `Shared/Times/` folder on its `develop` branch
(https://github.com/batoulapps/adhan-js/tree/develop/Shared/Times), renamed to kebab case:

| File here | adhan-js file | Method | Its source |
|---|---|---|---|
| `makkah-umm-al-qura.json` | `Makkah-UmmAlQura.json` | Umm al-Qura | ummulqura.org.sa |
| `dubai-dubai.json` | `Dubai-Gulf.json` | Dubai | awqaf.gov.ae |
| `kuwait-city-kuwait.json` | `Kuwait City-Kuwait.json` | Kuwait | a Kuwait prayer-times app |
| `doha-qatar.json` | `Doha-Qatar.json` | Qatar | islam.gov.qa |

Each file's `source` lines quote the authority's table. Its `times` are that table adjusted by at
most one minute (two where the file says `"variance": 2`), as the lines' `+1`/`-1` marks show.
The test allows the file's `variance` plus one minute, because our times are not rounded.

adhan-js's other files are left out: Ankara (Turkey's method), Singapore, Tehran (methods Lablo
doesn't offer) and London (the Moonsighting Committee's seasonal twilight, which Lablo doesn't
compute).

## A cross-check against another implementation

`adhan-js-computed.json` holds adhan-js 4.4.6's own output (the npm `adhan` package, rounding
off, cut to the second) for the methods with no published table above (MWL, ISNA, Egypt,
Karachi), both Asr schools and the three high-latitude rules, at seven places on twelve dates of
2026. It is another program's answer, not an authority's table: it checks the maths, not the
methods. adhan-js uses Jean Meeus's solar formulas, Lablo praytimes.org's shorter ones.

## Licence

adhan-js is under the MIT licence:

> The MIT License (MIT)
>
> Copyright (c) 2016 Batoul Apps
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
