/**
 * `/`, the landing page (RELAY step 83a): the language from `?lang=en|ar|fr|es`, else the browser's
 * `Accept-Language`, else English, as the legal pages. Unlike the phone page it may be found and
 * indexed. The stores' links are the server's env (`storePages`), read per request, and so is the
 * sale's switch (step 89d; `homeSaleOn`, the price book's since step 94e1, read per request from
 * the process's read of the last minute: the page is dynamic, `headers()`): the page's two states.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { HomePage } from '../home/HomePage';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { pickLang } from '../phone/lang';
import { homeSaleOn } from '../server/price-book';
import { siteNotice } from '../server/site-notice';
import { storePages } from '../server/store-pages';

interface PageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

async function langOf({ searchParams }: PageProps): Promise<Lang> {
  return pickLang((await searchParams).lang, (await headers()).get('accept-language'));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'home.meta.title'), description: t(lang, 'home.meta.description'), robots: { index: true, follow: true } };
}

export default async function Page(props: PageProps): Promise<ReactNode> {
  const lang = await langOf(props);
  return <HomePage lang={lang} stores={storePages()} prices={await homeSaleOn()} notice={await siteNotice(lang)} />;
}
