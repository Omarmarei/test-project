import type { StartupFile } from '../startup/startup';

/**
 * Main's loader of startup.js (RELAY step 81c1): the start's own screens ("Looking for your
 * backup", "Welcome back"), a lazy file the build writes from apps/tv/src/startup/startup.ts. Its
 * `import()` lives here, in main, because a lazy file may depend only on main
 * (tools/build/src/amd-loader.ts).
 *
 * No loading screen: the start's spinner stays up while it loads. A load that fails rejects, and
 * the start goes on without the file's screens (main.tsx's fallbacks).
 */
export function loadStartup(): Promise<StartupFile> {
  return import('../startup/startup').then((file) => file.openStartup());
}
