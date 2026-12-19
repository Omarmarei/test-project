import { createYourDataPage } from './your-data';
import { yourDataHost } from './your-data-host';
import { YourDataPageScreen } from './YourDataPage';

/**
 * yourdata.js's entry (legal run, Task 11): Settings › "Your data", a lazy file of its own because
 * settings.js has no room for it (its QR encoder above all). Main keeps the `import()`
 * (apps/tv/src/main.tsx's `yourData`, step 102b), which settings.js asks the first time the row opens.
 */
export interface YourDataFile {
  readonly createYourDataPage: typeof createYourDataPage;
  readonly yourDataHost: typeof yourDataHost;
  readonly YourDataPageScreen: typeof YourDataPageScreen;
}

export function openYourData(): YourDataFile {
  return { createYourDataPage, yourDataHost, YourDataPageScreen };
}
