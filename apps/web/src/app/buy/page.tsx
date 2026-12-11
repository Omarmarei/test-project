/**
 * `/buy`, the website's buy page (RELAY step 78w3, ADR-016 §F): the language from `?lang=`,
 * else the browser's `Accept-Language`, else English, as `/p`; the offers for the geo header's
 * country and route (`sale.ts`'s `saleModel`). While the sale is off (`LABLO_WEB_PRICES` unset) the page
 * doesn't exist (404), as the order route. `?order=<id>` is where Paymentwall's widget sends the
 * buyer back; `?h=<household>` is a TV's QR (step 78w4a), and `&paid=1` its way back from the
 * widget; the rest happens in the browser (`BuyPage`). The optional address box (step 87b2) shows
 * only where this server can mail (`mailOffered`: not on Vercel until step 34). A TV's QR may
 * carry `&m=`, the household's mail link (step 87f1): passed on only when it names that household
 * and is still live (`householdMailLink`). The site's footer is drawn here, on the server (step
 * 89e), and passed to the page.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { BuyPage } from '../../buy/BuyPage';
import { t } from '../../phone/catalog';
import type { Lang } from '../../phone/lang';
import { pickLang } from '../../phone/lang';
import { requestCountry } from '../../server/config';
import { householdMailLink } from '../../server/household-mail';
import { mailOffered } from '../../server/mail';
import { saleModel, salePrices } from '../../server/sale';
import { SiteFooter } from '../../ui/SiteFooter';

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
  const query = await props.searchParams;
  // A TV's QR (`?h=`) is the household route, whose prices a household-only country sells too (Q7, step 90b4).
  const model = saleModel(() => salePrices(), requestCountry(await headers()), first(query.h) === null ? 'code' : 'household');
  if (model.kind === 'off') notFound();
  return (
    <BuyPage
      lang={lang}
      model={model}
      order={first(query.order)}
      household={first(query.h)}
      paid={first(query.paid) === '1'}
      mail={mailOffered()}
      mailLink={householdMailLink(first(query.h), first(query.m), Date.now())}
      contact={LEGAL_CONTACT}
      footer={<SiteFooter lang={lang} testPrefix="buy" />}
    />
  );
}

/** A query value as given: the first of several, or null. */
function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}
