/**
 * `/remind?t=&lang=`, a household's reminders page (decision 16, RELAY step 87f2): the QR a TV
 * that holds a Lablo code shows, with its signed link (`RemindPage`). The language from `?lang=`
 * (the TV's), else the browser's `Accept-Language`, else English; `?t=` as given. Where this server
 * can't mail (`mailOffered`: not on Vercel until step 34) the page has no form. Never indexed, and
 * no referrer even under `next dev` (the production headers say it again): the link is in the URL.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { t } from '../../phone/catalog';
import { RemindPage } from '../../remind/RemindPage';
import { mailOffered } from '../../server/mail';
import type { LinkPageProps } from '../../subscribe/link-route';
import { first, langOf } from '../../subscribe/link-route';
import { SiteFooter } from '../../ui/SiteFooter';

export async function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'remind.ask.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <RemindPage lang={lang} link={first((await props.searchParams).t)} mail={mailOffered()} footer={<SiteFooter lang={lang} testPrefix="remind-foot" />} />;
}
