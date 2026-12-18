import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Navigator } from '@lablo/ui';
import type { LegalDoc, LegalDocId, LegalText } from '@lablo/protocol/legal-common';
import type { LegalLanguage } from './legal-text';
import { legalText } from './legal-text';

/**
 * A legal document read on the TV, one section to a page, with "Previous", "Next" and "Close" (the
 * section's heading is the page's title, "Page 2 of 6" under it). Settings' "About Lablo" opens it
 * (settings.js), and so does the agreement at setup (onboarding.js, with its own copy of this file).
 */
export const DOC_SCREEN = 'about-doc';

/** The page's buttons, in order. */
export const DOC_BUTTONS = ['previous', 'next', 'close'] as const;

/** A document by name: the terms, the privacy policy, or the terms until their last change. */
export type DocName = LegalDocId | 'before';

const NO_DOC: LegalDoc = { title: '', sections: [] };

export function docOf(text: LegalText, name: DocName): LegalDoc {
  return name === 'before' ? (text.before ?? NO_DOC) : text.docs[name];
}

export interface DocPages {
  /** The document on the open page. */
  readonly doc: ReadonlySignal<DocName>;
  /** Its section on show, from 0. */
  readonly page: ReadonlySignal<number>;
  /** The pages of a document. */
  pages(doc: DocName): number;
  /** Opens a document on its first page. */
  open(doc: DocName): void;
}

/** `language`: the one on show, whose text has come (`loadLegal`). */
export function createDocPages(nav: () => Navigator, language: () => LegalLanguage): DocPages {
  const doc = signal<DocName>('terms');
  const page = signal(0);
  const pages = (name: DocName): number => docOf(legalText(language()), name).sections.length;
  return {
    doc,
    page,
    pages,
    open(name) {
      doc.value = name;
      page.value = 0;
      // It opens on Next, never on Previous (dimmed on the first page): Close for a single page (step 96b, V1).
      const screen = nav().push({
        id: DOC_SCREEN,
        zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: DOC_BUTTONS.length }],
        onSelect: (focus) => {
          // The two arrows stop at the ends (their buttons are drawn dimmed there).
          if (focus.index === 0) {
            if (page.peek() > 0) page.value = page.peek() - 1;
          } else if (focus.index === 1) {
            if (page.peek() < pages(doc.peek()) - 1) page.value = page.peek() + 1;
          } else nav().pop();
        },
      });
      screen.focus('actions', pages(name) > 1 ? 1 : 2);
    },
  };
}
