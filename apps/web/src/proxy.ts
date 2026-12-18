/**
 * Next's proxy: the public site's "under construction" switch (`server/site-gate.ts`), before any
 * page or picture is served. The TV app's and the stores' routes (`/v1/*`) and the build's own
 * files (`/_next/*`) never come through here, but for the email sign-up.
 */
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { closedAnswer, PREVIEW_COOKIE, previewHash, siteOpen } from './server/site-gate';

export function proxy(request: NextRequest): Response {
  if (siteOpen(process.env)) return NextResponse.next();
  const { origin, pathname, searchParams } = request.nextUrl;
  const answer = closedAnswer(
    {
      method: request.method,
      origin,
      path: pathname,
      query: searchParams,
      cookie: request.cookies.get(PREVIEW_COOKIE)?.value,
      acceptLanguage: request.headers.get('accept-language'),
    },
    previewHash(process.env),
  );
  return answer ?? NextResponse.next();
}

// Constants only: Next reads this at build. `/v1/subscribe` is site-gate.ts's SIGN_UP_PATH.
export const config = { matcher: ['/((?!v1/|_next/).*)', '/v1/subscribe'] };
