/**
 * `/buy`, the website's buy page (RELAY step 78w3, ADR-016 §F): the language from `?lang=`,
 * else the browser's `Accept-Language`, else English, as `/p`; the offers for the geo header's
 * country and route (`sale.ts`'s `saleModel`, the prices `price-book.ts`'s), with that country's
 * refund line. While the sale is off (no
 * live `web` price in the book; before the book holds one, `LABLO_WEB_PRICES` unset) the page
 * doesn't exist (404), as the order route. `?order=<id>` is where Paymentwall's widget sends the
 * buyer back; `?h=<household>` is a TV's QR (step 78w4a), and `&paid=1` its way back from the
 * widget; the rest happens in the browser (`BuyPage`). The optional address box (step 87b2) shows
 * only where this server can mail (`mailOffered`: not on Vercel until step 34). The site's footer
 * is drawn here, on the server (step 89e), and passed to the page.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { refundLine, warrantyLine } from '@lablo/protocol/refunds';
import { BuyPage } from '../../buy/BuyPage';
import { countryName } from '../../buy/country-name';
import { t } from '../../phone/catalog';
import type { Lang } from '../../phone/lang';
import { pickLang } from '../../phone/lang';
import { requestCountry } from '../../server/config';
import { mailOffered } from '../../server/mail';
import { db } from '../../server/db';
import { priceBook } from '../../server/price-book';
import type { SaleModel } from '../../server/sale';
import { qrHousehold, qrReadAllowed, saleModel } from '../../server/sale';
import { siteNotice } from '../../server/site-notice';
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
  // A TV's QR (`?h=`) is the household route, whose prices a household-only country sells too (Q7,
  // step 90b4), at the price of the household's country (step 98c2), and the upgrade to a household
  // holding a One (step 90c1).
  const household = first(query.h);
  const asked = await headers();
  // The price book's prices (step 94e1), from the process's read of the last minute; the order reads it afresh.
  const modelFor = (country: string | null, upgrade: boolean): Promise<SaleModel> => saleModel(() => priceBook(), country, household === null ? 'code' : 'household', upgrade);
  const plain = await modelFor(requestCountry(asked), false);
  // The household is read only while the sale is open, and so many times per caller (step 98d1).
  const tvs = plain.kind === 'open' && household !== null && (await qrReadAllowed(asked)) ? await qrHousehold(db, household) : null;
  const country = tvs === null ? requestCountry(asked) : tvs.country;
  const model = tvs === null ? plain : await modelFor(tvs.country, tvs.upgrade);
  if (model.kind === 'off') notFound();
  // Step 90e: the country a code bought here is locked to, by its name in the page's language.
  const locked = model.kind === 'open' && model.lockedTo !== null ? countryName(lang, model.lockedTo) : null;
  return (
    <BuyPage
      lang={lang}
      model={model}
      order={first(query.order)}
      household={household}
      nowhere={tvs !== null && tvs.country === null}
      paid={first(query.paid) === '1'}
      mail={mailOffered()}
      locked={locked}
      refund={refundLine(country, Date.now())}
      warranty={warrantyLine(country, Date.now())}
      contact={LEGAL_CONTACT}
      footer={<SiteFooter lang={lang} testPrefix="buy" />}
      notice={await siteNotice(lang)}
    />
  );
}

/** A query value as given: the first of several, or null. */
function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}
