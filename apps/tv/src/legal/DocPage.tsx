import type { VNode } from 'preact';
import type { FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, pseudoLocalize, useZone } from '@lablo/ui';
import type { LegalText } from '@lablo/protocol/legal-common';
import { LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK } from '@lablo/protocol/legal-common';
import type { AppI18n } from '../i18n';
import type { DocName, DocPages } from './doc-page';
import { docOf } from './doc-page';
import { legalText } from './legal-text';
import './doc.css';

/**
 * A legal document's page as drawn (RELAY step 40d): a section's heading, its paragraphs, "Page 2 of
 * 6", then "Previous", "Next" and "Close". The words are the app's language's legal text
 * (`legalText`), en-XA through `pseudoLocalize`, as the catalogs are, but the contact address is
 * left as it is. While the text is a draft (`LEGAL_DRAFT`) every page carries the draft mark, in the
 * text's language. settings.js and onboarding.js each have a copy (tools/build/src/bundle.ts's
 * `LAZY_COPIES`).
 */

/** The legal text in the app's language. */
export function textOf(i18n: AppI18n): LegalText {
  return legalText(i18n.locale.language);
}

/** `text` as the pseudo-locale shows it, or as it is. */
export function local(i18n: AppI18n, text: string): string {
  return i18n.locale.pseudo ? pseudoLocalize(text) : text;
}

/** A paragraph's pieces: the contact address stands alone (left to right, never translated). */
export function paragraphPieces(i18n: AppI18n, text: string): ReadonlyArray<{ readonly text: string; readonly address: boolean }> {
  const at = text.indexOf(LEGAL_CONTACT);
  if (at < 0) return [{ text: local(i18n, text), address: false }];
  const pieces: Array<{ text: string; address: boolean }> = [];
  if (at > 0) pieces.push({ text: local(i18n, text.slice(0, at)), address: false });
  pieces.push({ text: LEGAL_CONTACT, address: true });
  const after = text.slice(at + LEGAL_CONTACT.length);
  if (after.length > 0) pieces.push({ text: local(i18n, after), address: false });
  return pieces;
}

/** A paragraph as drawn. */
export function paragraphView(i18n: AppI18n, text: string, n: number): VNode {
  const pieces = paragraphPieces(i18n, text);
  return (
    <p key={n} class="help__p">
      {pieces.map((piece, i) =>
        piece.address ? (
          <span key={i} class="help__address" dir="ltr" translate={false}>
            {piece.text}
          </span>
        ) : (
          <span key={i}>{piece.text}</span>
        ),
      )}
    </p>
  );
}

/** The draft's mark, while the text is one. */
export function draftView(i18n: AppI18n, text: LegalText): VNode | null {
  return LEGAL_DRAFT ? (
    <p class="about__draft" data-testid="about-draft">
      {local(i18n, LEGAL_DRAFT_MARK[text.lang])}
    </p>
  ) : null;
}

/** A document's page as drawn, hook-free. */
export function DocView({ i18n, doc, page, pages, button }: { i18n: AppI18n; doc: DocName; page: number; pages: number; button: (index: number) => ItemBinding }) {
  const legal = textOf(i18n);
  const chrome = legal.chrome;
  const text = docOf(legal, doc);
  const section = text.sections[page];
  return (
    <div class="settings__page help" data-testid="about-doc" data-doc={doc} data-page={page}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="about-doc-title">
          {local(i18n, text.title)}
        </h1>
      </header>
      <div class="help__body">
        {draftView(i18n, legal)}
        <p class="about__heading" data-testid="about-heading">
          {section === undefined ? '' : local(i18n, section.heading)}
        </p>
        {section === undefined ? null : section.paragraphs.map((paragraph, n) => paragraphView(i18n, paragraph, n))}
        <p class="about__page" data-testid="about-page-of">
          {local(i18n, chrome.pageOf(page + 1, pages))}
        </p>
      </div>
      <div class="help__buttons">
        <Button label={local(i18n, chrome.previous)} disabled={page === 0} {...button(0)} testId="about-previous" />
        <Button label={local(i18n, chrome.next)} disabled={page === pages - 1} {...button(1)} testId="about-next" />
        <Button label={local(i18n, chrome.close)} variant="primary" {...button(2)} testId="about-close" />
      </div>
    </div>
  );
}

export function DocPage({ i18n, binding, docs }: { i18n: AppI18n; binding: FocusBinding; docs: DocPages }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  const doc = docs.doc.value;
  return <DocView i18n={i18n} doc={doc} page={docs.page.value} pages={docs.pages(doc)} button={(i) => buttons.item(i)} />;
}
