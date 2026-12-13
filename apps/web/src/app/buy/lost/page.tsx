/**
 * `/buy/lost?lang=`, "Lost your code?" (decision 16, RELAY step 87e2): the buy page's link for a
 * website buyer who gave an address at the order (`LostPage`). The language from `?lang=`, else
 * the browser's `Accept-Language`, else English. It stands whether the sale is on or not (codes
 * bought before a pause still count); where this server can't mail (`mailOffered`: not on Vercel
 * until step 34) it says only "write to us". No referrer even under `next dev` (the production
 * headers say it again), as the link pages.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { LOST_LINK_MINUTES } from '../../../lost/flow';
import { LostPage } from '../../../lost/LostPage';
import { t } from '../../../phone/catalog';
import { mailOffered } from '../../../server/mail';
import { siteNotice } from '../../../server/site-notice';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { langOf } from '../../../subscribe/link-route';
import { SiteFooter } from '../../../ui/SiteFooter';

export async function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'lost.ask.meta'), referrer: 'no-referrer' };
}

export default async function Page(props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <LostPage lang={lang} mail={mailOffered()} contact={LEGAL_CONTACT} minutes={LOST_LINK_MINUTES} footer={<SiteFooter lang={lang} testPrefix="lost-foot" />} notice={await siteNotice(lang)} />;
}
