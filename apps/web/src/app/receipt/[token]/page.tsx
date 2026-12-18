/**
 * `/receipt/<token>?lang=`, the buyer's copy of the contract (legal run Task 10 step 3; `ReceiptPage`):
 * linked from the code mail and, as a QR, from the TV's Licence page. The language from `?lang=`,
 * else the browser's `Accept-Language`, else English. Never indexed, and no referrer: the token is
 * in the address. Read fresh on each request (a refund shows at once).
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { t } from '../../../phone/catalog';
import { ReceiptPage } from '../../../receipt/ReceiptPage';
import { saleCompany } from '../../../server/company';
import { db } from '../../../server/db';
import { mailSetup } from '../../../server/mail';
import { copyFor } from '../../../server/receipts';
import { siteNotice } from '../../../server/site-notice';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { langOf } from '../../../subscribe/link-route';
import { SiteFooter } from '../../../ui/SiteFooter';

export const dynamic = 'force-dynamic';

interface ReceiptPageRouteProps extends LinkPageProps {
  readonly params: Promise<{ readonly token: string }>;
}

export async function generateMetadata(props: ReceiptPageRouteProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'receipt.meta'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Page(props: ReceiptPageRouteProps): Promise<ReactNode> {
  const lang = await langOf(props);
  // A token's characters need no escaping: anything else isn't one, and `copyFor` refuses it.
  const { token } = await props.params;
  const copy = await copyFor(token, { db, mail: mailSetup, company: () => saleCompany() });
  return <ReceiptPage lang={lang} token={token} copy={copy} contact={LEGAL_CONTACT} footer={<SiteFooter lang={lang} testPrefix="receipt-foot" />} notice={await siteNotice(lang)} />;
}
