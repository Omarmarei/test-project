/**
 * `/h`, the helper's page (RELAY step 79c2, ADR-017): the TVs this phone helps (their keys in this
 * phone's IndexedDB, `helper-store.ts`), and a connect to one from anywhere. The language as `/r`'s:
 * `?lang=en|ar|fr|es`, else the browser's `Accept-Language`, else English. Everything else happens in the
 * browser (`RemotePage` in its helper entry); nothing of the store reaches this server. The relay's
 * origin is the build's (`LABLO_RELAY_ORIGIN`), the one `/h`'s policy allows for its socket and its
 * two requests.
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
  return { title: t(lang, 'helper.meta.title'), description: t(lang, 'helper.meta.description'), ...remoteApp(lang) };
}

export default async function Page(props: PageProps): Promise<ReactNode> {
  // An empty origin (a build without next.config's env) makes each connect end as `unreachable`.
  return <RemotePage initialLang={await langOf(props)} base={process.env.LABLO_RELAY_ORIGIN ?? ''} entry="helper" />;
}
