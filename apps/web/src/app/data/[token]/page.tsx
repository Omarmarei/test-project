/**
 * `/data/<token>?lang=`, what our server keeps about one device (legal run Task 11; `DataPage`): the
 * TV's "Your data" page shows it as a QR, good for 10 minutes. The language from `?lang=`, else the
 * browser's `Accept-Language`, else English. Never indexed, and no referrer: the token is in the
 * address. Read fresh on each request.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { DataPage } from '../../../data/DataPage';
import { t } from '../../../phone/catalog';
import { db } from '../../../server/db';
import { siteNotice } from '../../../server/site-notice';
import { heldOf, pageSecret, tvDataPageOf } from '../../../server/tv-data';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { langOf } from '../../../subscribe/link-route';
import { SiteFooter } from '../../../ui/SiteFooter';

export const dynamic = 'force-dynamic';

interface DataPageRouteProps extends LinkPageProps {
  readonly params: Promise<{ readonly token: string }>;
}

export async function generateMetadata(props: DataPageRouteProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'data.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: DataPageRouteProps): Promise<ReactNode> {
  const lang = await langOf(props);
  // A token's characters need no escaping: anything else isn't one, and `tvDataPageOf` refuses it.
  const { token } = await props.params;
  const secret = pageSecret();
  const of = secret === null ? null : tvDataPageOf(token, secret, Date.now());
  const held = of === null || of === 'expired' ? null : await heldOf(db(), of.tvIdHash, of.householdId);
  return <DataPage lang={lang} token={token} held={held} contact={LEGAL_CONTACT} footer={<SiteFooter lang={lang} testPrefix="data-foot" />} notice={await siteNotice(lang)} />;
}
