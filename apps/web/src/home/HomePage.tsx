/**
 * The landing page `/` (RELAY step 83a): what Lablo is, how it works, the stores' links and the
 * privacy note, in the site's four languages (each quoting the legal text in its own since step
 * 84e3; a part quoted in another language would be marked with its `lang`). A plain page, as the
 * legal ones: no cookie, nothing loaded from another host, and no script of its own but the email updates' sign-up (`SubscribeForm`,
 * step 83c2), which posts to this origin only. What Lablo is and the privacy note are legal.ts's own
 * sentences (one source with the TV's "About Lablo" and `/terms`, `/privacy`), so the page makes no
 * claim of its own for counsel. A store with no page yet (`storePages`: none before step 34) shows
 * its TV with "Coming soon" and no link.
 */
import type { ReactNode } from 'react';
import type { Platform } from '@lablo/protocol';
import type { LegalLang } from '@lablo/protocol/legal';
import { EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { legalLangOf } from '../legal/legal-lang';
import { legalPath } from '../legal/LegalPage';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { LangLinks } from '../phone/LangSwitch';
import type { StorePages } from '../server/store-pages';
import { SubscribeForm } from './SubscribeForm';
import './home.css';

/** The stores in the order the page lists them, with the TV's name. */
const STORES: readonly { readonly platform: Platform; readonly name: MessageKey }[] = [
  { platform: 'tizen', name: 'helper.tvs.tizen' },
  { platform: 'webos', name: 'helper.tvs.webos' },
];

const STEPS: readonly MessageKey[] = ['home.step1', 'home.step2', 'home.step3'];

/** The terms' "What Lablo is" and the privacy policy's "In short": their heading and first paragraph. */
export function homeQuotes(lang: LegalLang): { readonly what: { readonly heading: string; readonly text: string }; readonly privacy: string } {
  const what = legalDoc(lang, 'terms').sections[0]!;
  const privacy = legalDoc(lang, 'privacy').sections[0]!;
  return { what: { heading: what.heading, text: what.paragraphs[0]! }, privacy: privacy.paragraphs[0]! };
}

function Store({ lang, platform, name, url }: { readonly lang: Lang; readonly platform: Platform; readonly name: MessageKey; readonly url: string | null }): ReactNode {
  if (url === null) {
    return (
      <li className="home__store home__store--soon" data-testid="home-store" data-platform={platform} data-soon="true">
        <span className="home__store-name">{t(lang, name)}</span>
        <span className="home__store-soon">{t(lang, 'home.storeSoon')}</span>
      </li>
    );
  }
  return (
    <li className="home__store-item" data-testid="home-store" data-platform={platform} data-soon="false">
      <a className="home__store" href={url} rel="noopener">
        <span className="home__store-name">{t(lang, name)}</span>
      </a>
    </li>
  );
}

export function HomePage({ lang, stores }: { readonly lang: Lang; readonly stores: StorePages }): ReactNode {
  const legal = legalLangOf(lang);
  // The legal text's own language where it isn't the page's (French and Spanish until step 84e3; none since).
  const legalTag = legal === lang ? undefined : legal;
  const chrome = LEGAL_CHROME[legal];
  const quotes = homeQuotes(legal);
  return (
    <main className="home" lang={lang} dir={dirOf(lang)} data-testid="home" data-lang={lang}>
      <div className="home__column">
        <header className="home__header">
          <LangLinks lang={lang} label={t(lang, 'lang.switch')} className="home__langs" itemClassName="home__switch" testId="home-switch" href={(other) => `/?lang=${other}`} />
        </header>
        <h1 className="home__title" data-testid="home-title">
          {t(lang, 'app.name')}
        </h1>
        <p className="home__tagline" data-testid="home-tagline">
          {t(lang, 'home.tagline')}
        </p>

        <section className="home__section" lang={legalTag} data-testid="home-what">
          <h2 className="home__heading">{quotes.what.heading}</h2>
          <p className="home__p">{quotes.what.text}</p>
        </section>

        <section className="home__section" data-testid="home-how">
          <h2 className="home__heading">{t(lang, 'home.howTitle')}</h2>
          <ol className="home__steps">
            {STEPS.map((step) => (
              <li key={step} className="home__step">
                {t(lang, step)}
              </li>
            ))}
          </ol>
        </section>

        <section className="home__section" data-testid="home-stores">
          <h2 className="home__heading">{t(lang, 'home.storesTitle')}</h2>
          <ul className="home__stores">
            {STORES.map((store) => (
              <Store key={store.platform} lang={lang} platform={store.platform} name={store.name} url={stores[store.platform]} />
            ))}
          </ul>
        </section>

        <SubscribeForm lang={lang} hours={EMAIL_CONFIRM_HOURS} privacy={`${legalPath('privacy')}?lang=${lang}`} />

        <section className="home__section" data-testid="home-privacy">
          <h2 className="home__heading">{t(lang, 'home.privacyTitle')}</h2>
          <p className="home__p" lang={legalTag} data-testid="home-privacy-quote">
            {quotes.privacy}
          </p>
          <p className="home__p">
            <a href={`${legalPath('privacy')}?lang=${lang}`} data-testid="home-privacy-more">
              {t(lang, 'home.privacyMore')}
            </a>
          </p>
        </section>

        <footer className="home__foot">
          <ul className="home__nav">
            <li lang={legalTag}>
              <a href={`${legalPath('terms')}?lang=${lang}`} data-testid="home-terms">
                {legalDoc(legal, 'terms').title}
              </a>
            </li>
            <li lang={legalTag}>
              <a href={`${legalPath('privacy')}?lang=${lang}`} data-testid="home-privacy-link">
                {legalDoc(legal, 'privacy').title}
              </a>
            </li>
            <li lang={legalTag}>
              {chrome.contact}
              {chrome.colon}{' '}
              <a href={`mailto:${LEGAL_CONTACT}`} dir="ltr" data-testid="home-contact">
                {LEGAL_CONTACT}
              </a>
            </li>
          </ul>
          {LEGAL_DRAFT ? (
            <p className="home__draft" lang={legalTag} data-testid="home-draft">
              {LEGAL_DRAFT_MARK[legal]}
            </p>
          ) : null}
        </footer>
      </div>
    </main>
  );
}
