import type { YourDataFile } from '../your-data/yourdata';

/**
 * Main's loader of yourdata.js (legal run, Task 11): Settings › "Your data". Its `import()` lives
 * here, in main, because a lazy file may depend only on main (tools/build/src/amd-loader.ts);
 * settings.js asks it the first time the row opens.
 */
export const loadYourData = (): Promise<YourDataFile> => import('../your-data/yourdata').then((file) => file.openYourData());
