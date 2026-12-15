/** The phone remote's manifest (RELAY step 96x, `remote/manifest.ts`), in `?lang=`'s language, else the browser's. */
import { pickLang } from '../../phone/lang';
import { remoteManifest } from '../../remote/manifest';

export function GET(request: Request): Response {
  const lang = pickLang(new URL(request.url).searchParams.get('lang') ?? undefined, request.headers.get('accept-language'));
  return new Response(JSON.stringify(remoteManifest(lang)), { headers: { 'content-type': 'application/manifest+json; charset=utf-8' } });
}
