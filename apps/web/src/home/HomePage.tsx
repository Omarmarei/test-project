/**
 * The landing page `/` in the new look, "Afterglow" (RELAY step 89d; docs/design/site-redesign.md
 * "The home page, top to bottom"), in the site's four languages. A server component: the sign-up
 * for email updates (`SubscribeForm`) is its only script, the questions open with `<details>`, and
 * every word is in the HTML the server sends. No cookie, nothing from another host.
 *
 * The words come from `home-words.ts`, in its order, each through `t(lang, key, HOME_PARAMS)`:
 * sentences of the store listings and the legal text, so the page claims nothing they don't. What
 * Lablo is and the privacy note are legal.ts's own sentences (one source with the TV's "About
 * Lablo", `/terms` and `/privacy`).
 *
 * Two states, as `/buy`: with `LABLO_WEB_PRICES` set (`prices`), the licence section, its link in
 * the header and the items about the trial, the licence and sync show; without, the others do
 * (`homeItems`). A store with a page (`storePages`) gets its button in the hero; one without shows
 * its TV with "Coming soon", and while no store has a page the main button leads to the email
 * updates.
 */
import type { ReactNode } from 'react';
import type { LegalLang } from '@lablo/protocol/legal';
import { EMAIL_CONFIRM_HOURS, legalDoc } from '@lablo/protocol/legal';
import { legalLangOf, legalPath } from '../legal/legal-lang';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { StorePages, StorePlatform } from '../server/store-pages';
import { SiteFooter } from '../ui/SiteFooter';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { HomeTv } from './HomeTv';
import { HOME_FACTS, HOME_HERO, HOME_LICENCE, HOME_NAV, HOME_PARAMS, HOME_QUESTIONS, HOME_TILES, HOME_TILES_LARGE, homeItems } from './home-words';
import { SubscribeForm } from './SubscribeForm';
import './landing.css';

/**
 * The stores in the order the page lists them: the device's name (on "Coming soon") and the
 * button's words. Android's (step 100b) shows only once its address is set: the page announces
 * nothing before it (`soon: false`).
 */
const STORES: readonly { readonly platform: StorePlatform; readonly name: MessageKey; readonly button: MessageKey; readonly soon: boolean }[] = [
  { platform: 'tizen', name: 'helper.tvs.tizen', button: 'home.store.tizen', soon: true },
  { platform: 'webos', name: 'helper.tvs.webos', button: 'home.store.webos', soon: true },
  { platform: 'android', name: 'helper.tvs.android', button: 'home.store.android', soon: false },
];

const STEPS: readonly MessageKey[] = ['home.step1', 'home.step2', 'home.step3'];

/** The id of the page's `<main>` (the skip link's target) and of the email updates (the main button's while no store has a page). */
export const HOME_MAIN_ID = 'main';
export const HOME_UPDATES_ID = 'updates';
/** The id of the hero's buttons, where "Get Lablo" in the header leads once a store has a page. */
export const HOME_GET_ID = 'get';

/** The terms' "What Lablo is" and the privacy policy's "In short": their heading and first paragraph. */
export function homeQuotes(lang: LegalLang): { readonly what: { readonly heading: string; readonly text: string }; readonly privacy: string } {
  const what = legalDoc(lang, 'terms').sections[0]!;
  const privacy = legalDoc(lang, 'privacy').sections[0]!;
  return { what: { heading: what.heading, text: what.paragraphs[0]! }, privacy: privacy.paragraphs[0]! };
}

/**
 * A text cut at a sentence's end into what comes before and the rest (`last`: the last sentence;
 * else the first), for the look only: the two parts with the space between them are the text, so
 * a reader (and a test's `textContent`) gets it whole. No sentence end: all of it before.
 */
export function splitSentence(text: string, last: boolean): readonly [string, string] {
  const at = last ? text.lastIndexOf('. ', text.length - 2) : text.indexOf('. ');
  return at < 0 ? [text, ''] : [text.slice(0, at + 1), text.slice(at + 2)];
}

function Split({ text, last, className }: { readonly text: string; readonly last: boolean; readonly className: string }): ReactNode {
  const [head, rest] = splitSentence(text, last);
  if (rest === '') return head;
  return (
    <>
      {head} <span className={className}>{rest}</span>
    </>
  );
}

function Store({ lang, platform, name, button, url, main }: { readonly lang: Lang; readonly platform: StorePlatform; readonly name: MessageKey; readonly button: MessageKey; readonly url: string | null; readonly main: boolean }): ReactNode {
  if (url === null) {
    return (
      <li className="landing-store landing-store--soon" data-testid="home-store" data-platform={platform} data-soon="true">
        <span className="landing-store__name">{t(lang, name)}</span>
        <span className="landing-store__soon">{t(lang, 'home.storeSoon')}</span>
      </li>
    );
  }
  return (
    <li className="landing-store" data-testid="home-store" data-platform={platform} data-soon="false">
      <a className={main ? 'landing-button' : 'landing-button landing-button--quiet'} href={url} rel="noopener">
        {t(lang, button)}
      </a>
    </li>
  );
}

export interface HomePageProps {
  readonly lang: Lang;
  readonly stores: StorePages;
  /** The "with prices" state: the price book's live `web` rows, else `LABLO_WEB_PRICES` set (`homeSaleOn`, step 94e1). */
  readonly prices: boolean;
  /** The website's notice (step 94h3, `siteNotice`), drawn above the header. */
  readonly notice?: NoticeShown | null;
}

export function HomePage({ lang, stores, prices, notice = null }: HomePageProps): ReactNode {
  const legal = legalLangOf(lang);
  // The legal text's own language where it isn't the page's (none since step 84e3; kept as the footer does).
  const legalTag = legal === lang ? undefined : legal;
  const quotes = homeQuotes(legal);
  const say = (key: MessageKey): string => t(lang, key, HOME_PARAMS);
  const firstStore = STORES.find((store) => stores[store.platform] !== null)?.platform;
  const privacy = `${legalPath('privacy')}?lang=${lang}`;
  return (
    <div className="site landing" lang={lang} dir={dirOf(lang)} data-testid="home" data-lang={lang}>
      <SiteHeader lang={lang} switchTestId="home-switch" switchHref={(other) => `/?lang=${other}`} skipTo={HOME_MAIN_ID} notice={notice}>
        <nav className="landing-nav" aria-label={say('home.nav.label')} data-testid="home-nav">
          <ul className="landing-nav__list">
            {homeItems(HOME_NAV, prices).map((link) => (
              <li key={link.section}>
                <a className="landing-nav__link" href={`#${link.section}`}>
                  {say(link.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <a className="landing-button landing-button--small" href={`#${firstStore === undefined ? HOME_UPDATES_ID : HOME_GET_ID}`} data-testid="home-get">
          {say('home.storesTitle')}
        </a>
      </SiteHeader>

      <main className="landing-main" id={HOME_MAIN_ID} tabIndex={-1}>
        <section className="landing-hero" data-testid="home-hero">
          <p className="landing-chip" data-testid="home-chip">
            <span className="landing-dot" aria-hidden="true" />
            {say(HOME_HERO.chip)}
          </p>
          <h1 className="landing-title" data-testid="home-title">
            <Split text={say(HOME_HERO.title)} last className="landing-title__accent" />
          </h1>
          <p className="landing-lead" data-testid="home-tagline">
            {say(HOME_HERO.text)}
          </p>
          <div className="landing-actions" id={HOME_GET_ID}>
            {firstStore === undefined ? (
              <a className="landing-button" href={`#${HOME_UPDATES_ID}`} data-testid="home-updates-link">
                {say('sub.title')}
              </a>
            ) : null}
            <ul className="landing-stores" data-testid="home-stores">
              {STORES.filter((store) => store.soon || stores[store.platform] !== null).map((store) => (
                <Store key={store.platform} lang={lang} platform={store.platform} name={store.name} button={store.button} url={stores[store.platform]} main={store.platform === firstStore} />
              ))}
            </ul>
          </div>
          <p className="landing-note" data-testid="home-note">
            {say(HOME_HERO.note)}
          </p>
          <div className="landing-tv">
            <div className="landing-glow" aria-hidden="true" />
            <div className="landing-tv__frame">
              <HomeTv lang={lang} alt={say(HOME_HERO.alt)} className="landing-tv__picture" />
            </div>
          </div>
          <ul className="landing-facts" data-testid="home-facts">
            {homeItems(HOME_FACTS, prices).map((fact) => (
              <li key={fact.title} className="landing-fact">
                <span className="landing-fact__title">{say(fact.title)}</span>
                <span className="landing-fact__text">{say(fact.text)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-section landing-section--reading landing-what" lang={legalTag} data-testid="home-what">
          <h2 className="landing-eyebrow">{quotes.what.heading}</h2>
          <p className="landing-statement">
            <Split text={quotes.what.text} last={false} className="landing-statement__rest" />
          </p>
        </section>

        <section className="landing-section" id="features" data-testid="home-features">
          <h2 className="landing-h2">{say('home.does.title')}</h2>
          <div className="landing-tiles">
            {HOME_TILES_LARGE.map((tile) => (
              <article key={tile.title} className="landing-tile landing-tile--large" data-testid="home-tile-large">
                <h3 className="landing-h3">{say(tile.title)}</h3>
                <p className="landing-tile__text">{say(tile.text)}</p>
              </article>
            ))}
            {homeItems(HOME_TILES, prices).map((tile) => (
              <article key={tile.title} className="landing-tile" data-testid="home-tile">
                <h3 className="landing-h3">{say(tile.title)}</h3>
                <p className="landing-tile__text">{say(tile.text)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section" id="how" data-testid="home-how">
          <h2 className="landing-h2">{say('home.howTitle')}</h2>
          <ol className="landing-steps">
            {STEPS.map((step) => (
              <li key={step} className="landing-step">
                {say(step)}
              </li>
            ))}
          </ol>
        </section>

        {prices ? (
          <section className="landing-section landing-licence" id="licence" data-testid="home-licence">
            <h2 className="landing-h2">{say(HOME_LICENCE.title)}</h2>
            <ul className="landing-points">
              {HOME_LICENCE.lines.map((line) => (
                <li key={line} className="landing-point">
                  {say(line)}
                </li>
              ))}
            </ul>
            <a className="landing-button landing-button--quiet" href={`/buy?lang=${lang}`} data-testid="home-buy">
              {say(HOME_LICENCE.buy)}
            </a>
          </section>
        ) : null}

        <section className="landing-section" data-testid="home-privacy">
          <div className="landing-panel">
            <h2 className="landing-h2 landing-h2--panel">{say('home.privacyTitle')}</h2>
            <p className="landing-panel__text" lang={legalTag} data-testid="home-privacy-quote">
              {quotes.privacy}
            </p>
            <a className="landing-link" href={privacy} data-testid="home-privacy-more">
              {say('home.privacyMore')}
            </a>
          </div>
        </section>

        <section className="landing-section landing-section--reading" id="questions" data-testid="home-questions">
          <h2 className="landing-h2">{say('home.faq.title')}</h2>
          <div className="landing-questions">
            {homeItems(HOME_QUESTIONS, prices).map((item) => (
              <details key={item.title} className="landing-question" data-testid="home-question">
                <summary className="landing-question__q">
                  {say(item.title)}
                  <span className="landing-question__mark" aria-hidden="true" />
                </summary>
                <p className="landing-question__a">{say(item.text)}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="landing-section landing-section--reading landing-updates">
          <SubscribeForm lang={lang} hours={EMAIL_CONFIRM_HOURS} privacy={privacy} />
        </div>
      </main>

      <SiteFooter lang={lang} testPrefix="home" />
    </div>
  );
}
