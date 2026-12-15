/**
 * `/r`, the remote page (RELAY step 77d2, ADR-017): the language from `?lang=en|ar|fr|es`, else the
 * browser's `Accept-Language`, else English, as `/p`. Everything else happens in the browser
 * (`RemotePage`): the QR link's fragment never reaches this server. The relay's origin is the
 * build's (`LABLO_RELAY_ORIGIN`, inlined by next.config.ts's `env`), the same one `/r`'s policy allows.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { t } from '../../phone/catalog';
import type { Lang } from '../../phone/lang';
import { pickLang } from '../../phone/lang';
import { remoteApp } from '../../remote/manifest';
import { RemotePage } from '../../remote/RemotePage';

interface PageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

async function langOf({ searchParams }: PageProps): Promise<Lang> {
  return pickLang((await searchParams).lang, (await headers()).get('accept-language'));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const lang = await langOf(props);
  return { title: t(lang, 'remote.meta.title'), description: t(lang, 'remote.meta.description'), ...remoteApp(lang) };
}

export default async function Page(props: PageProps): Promise<ReactNode> {
  // An empty origin (a build without next.config's env) makes the client refuse the join: the page says the link doesn't work.
  return <RemotePage initialLang={await langOf(props)} base={process.env.LABLO_RELAY_ORIGIN ?? ''} />;
}
