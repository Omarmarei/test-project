import type { Navigator } from '@lablo/ui';
import type { LegalDocId } from '@lablo/protocol/legal-common';
import type { DocPages } from '../legal/doc-page';
import { createDocPages } from '../legal/doc-page';
import type { LegalLanguage } from '../legal/legal-text';

/**
 * Settings › "About Lablo" (RELAY step 40d): a list of three rows (what Lablo is and its version,
 * the terms of use, the privacy policy). The first opens a short page with "Close"; the other two
 * open the document one section to a page (../legal/doc-page.ts). Back closes a page, then the list.
 *
 * The words are @lablo/protocol's legal text (one source with the web pages), a file for each
 * language (../legal/legal-files.ts), never in main.js or settings.js: the list opens once the
 * file is in (`texts`), and a press whose file doesn't load opens nothing.
 *
 * Main-safe code as the settings are: no `trim`, `.sort(`, regex or object spread.
 */

export const ABOUT_SCREEN = 'about';
export const ABOUT_INFO_SCREEN = 'about-info';

export type AboutRow = 'info' | LegalDocId;

/** The list's rows in order. */
export const ABOUT_ROWS: readonly AboutRow[] = ['info', 'terms', 'privacy'];

export interface AboutOptions {
  readonly nav: Navigator;
  /** Loads the legal text in the language on show; without it the text is in already. */
  readonly texts?: () => Promise<unknown>;
  /** The language on show (default English). */
  readonly language?: () => LegalLanguage;
  /** The app's version (main's `__APP_VERSION__`); without it the info page shows none. */
  readonly version?: string;
  /** The TV ID support asks for (step 94c4: main's licence view's); without it the info page shows none. */
  readonly tvId?: () => string | undefined;
}

export interface AboutPage {
  readonly version: string | null;
  /** The TV ID now (null: none yet); a signal read inside, so a paint follows it. */
  tvId(): string | null;
  /** The document pages. */
  readonly docs: DocPages;
  /** Opens the list. */
  open(): void;
}

export function createAboutPage(options: AboutOptions): AboutPage {
  const { nav } = options;
  const docs = createDocPages(() => nav, options.language ?? (() => 'en'));
  const openInfo = (): void => {
    nav.push({ id: ABOUT_INFO_SCREEN, zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 1 }], onSelect: () => nav.pop() });
  };
  const show = (): void => {
    nav.push({
      id: ABOUT_SCREEN,
      zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: ABOUT_ROWS.length }],
      onSelect: (focus) => {
        const row = ABOUT_ROWS[focus.index];
        if (row === 'info') openInfo();
        else if (row !== undefined) docs.open(row);
      },
    });
  };
  return {
    version: options.version === undefined ? null : options.version,
    tvId() {
      const id = options.tvId === undefined ? undefined : options.tvId();
      return id === undefined ? null : id;
    },
    docs,
    open(): void {
      const texts = options.texts;
      if (texts === undefined) {
        show();
        return;
      }
      const from = nav.top;
      texts().then(
        () => {
          if (nav.top === from) show();
        },
        (error: unknown) => console.warn('The legal text did not load', error),
      );
    },
  };
}
