/**
 * `/remind/confirm?t=&lang=`, the link in a household's confirmation mail (decision 16, RELAY step
 * 87f2): one button that starts the reminders (`ConfirmPage`). The language from `?lang=` (the
 * mail's), else the browser's `Accept-Language`, else English; `?t=` as given. Never indexed, and
 * no referrer even under `next dev` (the production headers say it again): the token is in the URL.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { t } from '../../../phone/catalog';
import { ConfirmPage } from '../../../remind/ConfirmPage';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { first, langOf } from '../../../subscribe/link-route';
import { SiteFooter } from '../../../ui/SiteFooter';

export async function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'remind.confirm.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <ConfirmPage lang={lang} token={first((await props.searchParams).t)} footer={<SiteFooter lang={lang} testPrefix="remind-confirm-foot" />} />;
}
