/**
 * The server side of the email updates' two link pages (RELAY step 83c2): `app/subscribe/confirm`
 * and `app/subscribe/stop` are this, each with its action. The language from `?lang=en|ar|fr|es` (the
 * mail's), else the browser's `Accept-Language`, else English; `?t=` as given. Never indexed, and
 * no referrer even under `next dev` (the production headers say it again): the token is in the URL.
 * The site's footer is drawn here, on the server (step 89e), and passed to the page.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { EMAIL_CONFIRM_HOURS, LEGAL_CONTACT } from '@lablo/protocol/legal';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { pickLang } from '../phone/lang';
import { siteNotice } from '../server/site-notice';
import { SiteFooter } from '../ui/SiteFooter';
import type { SubscribeAction } from './flow';
import { SubscribePage } from './SubscribePage';

export interface LinkPageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

const META: Readonly<Record<SubscribeAction, MessageKey>> = { confirm: 'sub.confirm.meta', stop: 'sub.stop.meta' };

/** A link page's language (also a buyer's stop page's, step 87a2). */
export async function langOf({ searchParams }: LinkPageProps): Promise<Lang> {
  return pickLang((await searchParams).lang, (await headers()).get('accept-language'));
}

/** A query value as given: the first of several, or null. */
export function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function linkMetadata(action: SubscribeAction, props: LinkPageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, META[action]), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export async function linkPage(action: SubscribeAction, props: LinkPageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  const token = first((await props.searchParams).t);
  return <SubscribePage lang={lang} action={action} token={token} hours={EMAIL_CONFIRM_HOURS} contact={LEGAL_CONTACT} footer={<SiteFooter lang={lang} testPrefix="subscribe-foot" />} notice={await siteNotice(lang)} />;
}
