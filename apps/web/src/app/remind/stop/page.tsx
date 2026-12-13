/**
 * `/remind/stop?t=&lang=`, the stop link in every mail about a purchase (decision 16, RELAY step
 * 87a2): one button that deletes the address (`StopPage`). The language from `?lang=` (the
 * mail's), else the browser's `Accept-Language`, else English; `?t=` as given. Never indexed, and
 * no referrer even under `next dev` (the production headers say it again): the token is in the URL.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { t } from '../../../phone/catalog';
import { siteNotice } from '../../../server/site-notice';
import { StopPage } from '../../../remind/StopPage';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { first, langOf } from '../../../subscribe/link-route';
import { SiteFooter } from '../../../ui/SiteFooter';

export async function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'remind.stop.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <StopPage lang={lang} token={first((await props.searchParams).t)} contact={LEGAL_CONTACT} footer={<SiteFooter lang={lang} testPrefix="remind-stop-foot" />} notice={await siteNotice(lang)} />;
}
