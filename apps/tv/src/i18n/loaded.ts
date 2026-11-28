import type { MessageKey } from './en';
import { EN } from './en';

type AppCatalog = Readonly<Record<MessageKey, string>>;

/**
 * The catalogs the app has now (RELAY step 61d): English always (main.js holds it: the source,
 * the fallback, the first start's), every other language once its file has loaded
 * (`loadLanguage` in ./index.ts; ar.js). Kept apart from ./index.ts, with nothing but the
 * catalogs to import (not even @lablo/ui's types: the root project type-checks test/ without
 * JSX), so a test setup can register a catalog at almost no cost (test/vitest-setup.ts).
 */
export const LOADED: { readonly en: AppCatalog; ar?: AppCatalog } = { en: EN };
