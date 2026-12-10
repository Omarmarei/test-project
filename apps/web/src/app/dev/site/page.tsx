/**
 * `/dev/site?lang=…`, the new look's sample page (RELAY step 89a): the header, a heading and a
 * paragraph in the new faces, and the footer, so e2e:web can check the foundation (the fonts from
 * this origin, the four languages, the fit at a phone's widths) before any page a visitor sees
 * takes it (89d on). Words the site already has. 404 on Vercel, as the other `/dev` routes.
 */
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { t } from '../../../phone/catalog';
import { dirOf, pickLang } from '../../../phone/lang';
import { SiteFooter } from '../../../ui/SiteFooter';
import { SiteHeader } from '../../../ui/SiteHeader';
import './sample.css';

export const dynamic = 'force-dynamic';

interface PageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

export default async function Page({ searchParams }: PageProps): Promise<ReactNode> {
  if (process.env.VERCEL !== undefined && process.env.VERCEL !== '') notFound();
  const lang = pickLang((await searchParams).lang, null);
  return (
    <div className="site" lang={lang} dir={dirOf(lang)} data-testid="site-sample">
      <SiteHeader lang={lang} switchTestId="site-switch" switchHref={(other) => `/dev/site?lang=${other}`} />
      <main className="site-sample">
        <h1 className="site-sample__title" data-testid="site-sample-title">
          {t(lang, 'home.tagline')}
        </h1>
        <p className="site-sample__text" data-testid="site-sample-text">
          {t(lang, 'home.meta.description')}
        </p>
        <p className="site-sample__strong">{t(lang, 'home.howTitle')}</p>
      </main>
      <SiteFooter lang={lang} testPrefix="site" />
    </div>
  );
}
