/**
 * `/buy/lost/new?t=&lang=`, the lost-code mail's link (decision 16, RELAY step 87e2): one button
 * that makes a new code in place of the old one (`LostNewPage`). The language from `?lang=` (the
 * asker's, as the mail gives it), else the browser's `Accept-Language`, else English; `?t=` as
 * given. Never indexed, and no referrer even under `next dev` (the production headers say it
 * again): the token is in the URL.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LostNewPage } from '../../../../lost/LostNewPage';
import { t } from '../../../../phone/catalog';
import { siteNotice } from '../../../../server/site-notice';
import type { LinkPageProps } from '../../../../subscribe/link-route';
import { first, langOf } from '../../../../subscribe/link-route';
import { SiteFooter } from '../../../../ui/SiteFooter';

export async function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'lost.new.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <LostNewPage lang={lang} token={first((await props.searchParams).t)} footer={<SiteFooter lang={lang} testPrefix="lost-new-foot" />} notice={await siteNotice(lang)} />;
}
