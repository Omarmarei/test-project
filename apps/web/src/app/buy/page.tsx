/**
 * `/buy`, the website's buy page (RELAY step 78w3, ADR-016 §F): the language from `?lang=en|ar`,
 * else the browser's `Accept-Language`, else English, as `/p`; the offers for the geo header's
 * country (`sale.ts`'s `saleModel`). While the sale is off (`LABLO_WEB_PRICES` unset) the page
 * doesn't exist (404), as the order route. `?order=<id>` is where Paymentwall's widget sends the
 * buyer back; the rest happens in the browser (`BuyPage`).
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT, legalDoc } from '@lablo/protocol/legal';
import { BuyPage } from '../../buy/BuyPage';
import { t } from '../../phone/catalog';
import type { Lang } from '../../phone/lang';
import { pickLang } from '../../phone/lang';
import { requestCountry } from '../../server/config';
import { saleModel, salePrices } from '../../server/sale';

interface PageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

async function langOf({ searchParams }: PageProps): Promise<Lang> {
  return pickLang((await searchParams).lang, (await headers()).get('accept-language'));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'buy.meta.title'), description: t(lang, 'buy.meta.description') };
}

export default async function Page(props: PageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  const model = saleModel(() => salePrices(), requestCountry(await headers()));
  if (model.kind === 'off') notFound();
  const asked = (await props.searchParams).order;
  const order = Array.isArray(asked) ? (asked[0] ?? null) : (asked ?? null);
  return <BuyPage lang={lang} model={model} order={order} contact={LEGAL_CONTACT} terms={legalDoc(lang, 'terms').title} privacy={legalDoc(lang, 'privacy').title} />;
}
