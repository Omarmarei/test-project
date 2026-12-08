/**
 * The phone page's requests (RELAY steps 31b and 31d1), all to the page's own origin: relative
 * `/v1/pair/` paths (and the remote page's `/v1/remote/`, step 78a2a; the buy page's
 * `/v1/licence/order`, step 78w3; the email updates' `/v1/subscribe`, step 83c2; a buyer's stop link's
 * `/v1/buyer/stop`, step 87a2; "Lost your code?"'s `/v1/licence/lost`, step 87e2; a household's
 * `/v1/buyer/remind` and `/v1/buyer/confirm`, step 87f2), no redirects followed, no
 * referrer, nothing cached; and the encrypted file's upload, to the presigned URL the server gave
 * (a `/dev/blob/` path on this origin in development and tests; R2's https URL in production,
 * whose host step 34 adds to the page's `connect-src`).
 * This is the one `apps/web` file allowed `fetch` (eslint.config.js, "the phone page's requests");
 * the page's `Content-Security-Policy` (`connect-src 'self'`) holds the browser to the same origin.
 *
 * Every answer is read with the protocol's schema; anything unexpected counts as no answer.
 */
import type { SealedPayload } from '@lablo/crypto';
import type { LicenceProduct, PairProgressResponse, PairTvKeyResponse, PairUploadResponse } from '@lablo/protocol';
import { pairCode, pairProgressResponseSchema, pairTvKeyResponseSchema, pairUploadResponseSchema, presignedUrlSchema } from '@lablo/protocol';
import type { RemoteTargetResponse } from '@lablo/protocol/relay';
import { remoteTargetResponseSchema } from '@lablo/protocol/relay';
import type { OrderAnswer, OrderStateAnswer, TvOrderAnswer } from '../buy/order';
import { isOrderId, isProduct, isVoucherCode, orderAnswerSchema, orderStateSchema, tvOrderAnswerSchema } from '../buy/order';
import type { LostNewResult } from '../lost/flow';
import { lostTokenFits } from '../lost/flow';
import type { RemindResult } from '../remind/flow';
import { buyerStopFits, mailLinkFits } from '../remind/flow';
import type { PressResult, SignupResult, SubscribeAction } from '../subscribe/flow';
import { tokenFits } from '../subscribe/flow';
import type { Lang } from './lang';

/** What went wrong: the code is unknown or ended (404), already used (409), too many tries (429), or no usable answer. */
export type ApiFailure =
  | { readonly ok: false; readonly error: 'gone' | 'conflict' | 'network' }
  | { readonly ok: false; readonly error: 'limited'; readonly retryAfterS: number };

export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiFailure;

export interface PhoneApi {
  /** `GET /v1/pair/:code`: the TV's public key, for a typed code. */
  tvKey(code: string): Promise<ApiResult<PairTvKeyResponse>>;
  /** `POST /v1/pair/:code/payload`: the sealed payload, once. */
  send(code: string, sealed: SealedPayload): Promise<ApiResult<PairProgressResponse>>;
  /** `GET /v1/pair/:code/status`: how far the payload got. */
  progress(code: string): Promise<ApiResult<PairProgressResponse>>;
  /** `POST /v1/pair/:code/upload-url`: a presigned PUT of the encrypted file's exact `size`, before the payload. */
  uploadUrl(code: string, size: number): Promise<ApiResult<PairUploadResponse>>;
  /** The encrypted file, PUT to `uploadUrl`'s URL. Any answer but a 2xx is `network`: sending again asks for a new URL. */
  upload(url: string, body: Blob): Promise<ApiResult<null>>;
}

/** `fetch`, narrowed to what the page uses: a relative path on its own origin, or the upload's presigned URL. */
export type Fetcher = (path: string, init: RequestInit) => Promise<Response>;

/** When a 429 carries no usable `Retry-After`: the limiter's window. */
export const DEFAULT_RETRY_AFTER_S = 600;

interface Schema<T> {
  safeParse(value: unknown): { readonly success: true; readonly data: T } | { readonly success: false };
}

/** `Retry-After` in whole seconds (at least 1). */
export function retryAfterSeconds(header: string | null): number {
  const seconds = Number(header);
  return header === null || header.trim() === '' || !Number.isFinite(seconds) || seconds < 0 ? DEFAULT_RETRY_AFTER_S : Math.max(1, Math.ceil(seconds));
}

/** The path for a code: only a well-formed code reaches a URL. */
function codePath(code: string, rest = ''): string {
  if (!pairCode.safeParse(code).success) throw new RangeError('a pairing code is 8 Crockford characters');
  return `/v1/pair/${code}${rest}`;
}

/** What every request of the page sets: nothing cached, no cookies, no redirect followed, no referrer. */
const PRIVATE: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };

/** One request to the page's own origin, its answer read with `schema`: anything unexpected is `network`. */
async function call<T>(fetcher: Fetcher, path: string, schema: Schema<T>, body?: SealedPayload | { readonly size: number } | { readonly product: LicenceProduct; readonly lang: Lang; readonly household?: string; readonly email?: string; readonly gift?: boolean }): Promise<ApiResult<T>> {
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    ...PRIVATE,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  };
  let response: Response;
  try {
    response = await fetcher(path, init);
  } catch {
    return { ok: false, error: 'network' };
  }
  if (response.status === 404) return { ok: false, error: 'gone' };
  if (response.status === 409) return { ok: false, error: 'conflict' };
  if (response.status === 429) return { ok: false, error: 'limited', retryAfterS: retryAfterSeconds(response.headers.get('retry-after')) };
  if (!response.ok) return { ok: false, error: 'network' };
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, error: 'network' };
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: 'network' };
}

export function createApi(fetcher: Fetcher = (path, init) => fetch(path, init)): PhoneApi {
  async function put(url: string, body: Blob): Promise<ApiResult<null>> {
    try {
      const response = await fetcher(url, { method: 'PUT', ...PRIVATE, body });
      return response.ok ? { ok: true, value: null } : { ok: false, error: 'network' };
    } catch {
      return { ok: false, error: 'network' };
    }
  }

  return {
    tvKey: (code) => call(fetcher, codePath(code), pairTvKeyResponseSchema),
    send: (code, sealed) => call(fetcher, codePath(code, '/payload'), pairProgressResponseSchema, sealed),
    progress: (code) => call(fetcher, codePath(code, '/status'), pairProgressResponseSchema),
    uploadUrl: (code, size) => call(fetcher, codePath(code, '/upload-url'), pairUploadResponseSchema, { size }),
    upload: (url, body) => {
      // Only a URL the upload answer's schema takes: never anything else the page could be handed.
      if (!presignedUrlSchema.safeParse(url).success) throw new RangeError('not a presigned upload URL');
      return put(url, body);
    },
  };
}

/** The remote page's request (RELAY step 78a2a, ADR-017 "The typed code"). */
export interface RemoteApi {
  /** `GET /v1/remote/:code`: the room and the TV's key for a typed code; `gone` when no TV shows it (or it ended). */
  target(code: string): Promise<ApiResult<RemoteTargetResponse>>;
}

export function createRemoteApi(fetcher: Fetcher = (path, init) => fetch(path, init)): RemoteApi {
  return {
    target: (code) => {
      // Only a well-formed code reaches a URL.
      if (!pairCode.safeParse(code).success) throw new RangeError('a remote code is 8 Crockford characters');
      return call(fetcher, `/v1/remote/${code}`, remoteTargetResponseSchema);
    },
  };
}

/** The buy page's requests (RELAY step 78w3; the routes are step 78w2's). */
export interface BuyApi {
  /** `POST /v1/licence/order`: an order for `product`, its widget in `lang`; with `mail` (step 87b2), the address its code is mailed to and the gift tick. */
  order(product: LicenceProduct, lang: Lang, mail?: { readonly email: string; readonly gift: boolean }): Promise<ApiResult<OrderAnswer>>;
  /** `POST /v1/licence/order` for a TV's QR (step 78w4a): the widget for `household`; `gone` for a household the server doesn't know. */
  tvOrder(product: LicenceProduct, lang: Lang, household: string): Promise<ApiResult<TvOrderAnswer>>;
  /** `GET /v1/licence/order/:id`: `pending`, `paid` or `refunded`; `gone` for no such order. */
  state(order: string): Promise<ApiResult<OrderStateAnswer>>;
}

export function createBuyApi(fetcher: Fetcher = (path, init) => fetch(path, init)): BuyApi {
  return {
    // No address: the body is the product and the language alone, as before step 87b2.
    order: (product, lang, mail) => call(fetcher, '/v1/licence/order', orderAnswerSchema, mail === undefined ? { product, lang } : { product, lang, email: mail.email, gift: mail.gift }),
    tvOrder: (product, lang, household) => call(fetcher, '/v1/licence/order', tvOrderAnswerSchema, { product, lang, household }),
    state: (order) => {
      // Only an order's id reaches a URL.
      if (!isOrderId(order)) throw new RangeError('an order id is o and 32 lowercase hex characters');
      return call(fetcher, `/v1/licence/order/${order}`, orderStateSchema);
    },
  };
}

/**
 * The email updates' requests (RELAY step 83c2; the routes are step 83c1's): the landing page's
 * sign-up and the two link pages' buttons. Their answers are words on the page, so each request
 * gives one of a few results rather than `ApiResult`: a 400 means the address, not the network.
 */
export interface SubscribeApi {
  /** `POST /v1/subscribe`: `sent` on 202 (which never says whether the address was on the list), `invalid` on 400 or 413, `limited` on 429, else `unavailable`. */
  signup(email: string, lang: Lang): Promise<SignupResult>;
  /** `POST /v1/subscribe/<action>?t=`: `done` on its 200 answer, `dead` on 404, `limited` on 429, else `unavailable`. */
  press(action: SubscribeAction, token: string): Promise<PressResult>;
}

/** Each press's answer, as the route gives it on 200. */
const PRESSED: Readonly<Record<SubscribeAction, string>> = { confirm: 'confirmed', stop: 'stopped' };

/** One POST to the page's own origin, privately: the answer, or null when none came. */
async function postPrivately(fetcher: Fetcher, path: string, body?: { readonly email: string; readonly lang: Lang; readonly t?: string }): Promise<Response | null> {
  const init: RequestInit = { method: 'POST', ...PRIVATE, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) };
  try {
    return await fetcher(path, init);
  } catch {
    return null;
  }
}

/** A link page's press (steps 83c2 and 87a2): `done` when a 200 answer's `status` is `pressed`, `dead` on 404, `limited` on 429, else `unavailable`. */
async function press(fetcher: Fetcher, path: string, pressed: string): Promise<PressResult> {
  const response = await postPrivately(fetcher, path);
  if (response === null) return 'unavailable';
  if (response.status === 404) return 'dead';
  if (response.status === 429) return 'limited';
  if (response.status !== 200) return 'unavailable';
  try {
    const answer: unknown = await response.json();
    return typeof answer === 'object' && answer !== null && (answer as { status?: unknown }).status === pressed ? 'done' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** An address and the page's language, POSTed to `path`, whose 202 never says what it found: `sent`, `invalid` on 400 or 413, `limited` on 429, else `unavailable`. */
async function askBlind(fetcher: Fetcher, path: string, email: string, lang: Lang): Promise<SignupResult> {
  return blindResult(await postPrivately(fetcher, path, { email, lang }));
}

/** An ask whose 202 never says what it found, read: `sent`, `invalid` on 400 or 413, `limited` on 429, else `unavailable`. */
function blindResult(response: Response | null): SignupResult {
  if (response === null) return 'unavailable';
  if (response.status === 202) return 'sent';
  if (response.status === 400 || response.status === 413) return 'invalid';
  return response.status === 429 ? 'limited' : 'unavailable';
}

export function createSubscribeApi(fetcher: Fetcher = (path, init) => fetch(path, init)): SubscribeApi {
  return {
    signup: (email, lang) => askBlind(fetcher, '/v1/subscribe', email, lang),
    press: async (action, token) => {
      // Only a token of the right shape reaches a URL.
      if (!tokenFits(action, token)) throw new RangeError(`not a ${action} token`);
      return press(fetcher, `/v1/subscribe/${action}?t=${encodeURIComponent(token)}`, PRESSED[action]);
    },
  };
}

/** A buyer's stop page's request (decision 16, RELAY step 87a2; the route is `server/buyer-mail.ts`). */
export interface BuyerMailApi {
  /** `POST /v1/buyer/stop?t=`: `done` on its 200 answer, `dead` on 404, `limited` on 429, else `unavailable`. */
  stop(token: string): Promise<PressResult>;
}

export function createBuyerMailApi(fetcher: Fetcher = (path, init) => fetch(path, init)): BuyerMailApi {
  return {
    stop: async (token) => {
      // Only a token of the right shape reaches a URL.
      if (!buyerStopFits(token)) throw new RangeError('not a buyer stop token');
      return press(fetcher, `/v1/buyer/stop?t=${encodeURIComponent(token)}`, 'stopped');
    },
  };
}

/** A household's reminder pages' requests (decision 16, RELAY step 87f2; the routes are step 87f1's `server/household-mail.ts`). */
export interface RemindApi {
  /** `POST /v1/buyer/remind` `{email, lang, t}`: `sent` on 202 (which never says whose the address is), `dead` on 404 (the TV's link ended or isn't one), `invalid` on 400 or 413, `limited` on 429, else `unavailable`. */
  ask(email: string, lang: Lang, link: string): Promise<RemindResult>;
  /** `POST /v1/buyer/confirm?t=`: `done` on its 200 answer, `dead` on 404, `limited` on 429, else `unavailable`. */
  confirm(token: string): Promise<PressResult>;
}

export function createRemindApi(fetcher: Fetcher = (path, init) => fetch(path, init)): RemindApi {
  return {
    ask: async (email, lang, link) => {
      // Only a link of the right shape is posted.
      if (!mailLinkFits(link)) throw new RangeError('not a mail link');
      const response = await postPrivately(fetcher, '/v1/buyer/remind', { email, lang, t: link });
      return response?.status === 404 ? 'dead' : blindResult(response);
    },
    confirm: async (token) => {
      // Only a token of the right shape reaches a URL.
      if (!tokenFits('confirm', token)) throw new RangeError('not a confirm token');
      return press(fetcher, `/v1/buyer/confirm?t=${encodeURIComponent(token)}`, 'confirmed');
    },
  };
}

/** "Lost your code?"'s requests (decision 16, RELAY step 87e2; the routes are step 87e1's `server/lost-code.ts`). */
export interface LostApi {
  /** `POST /v1/licence/lost`: `sent` on 202 (which never says whether an order has the address), `invalid` on 400 or 413, `limited` on 429, else `unavailable`. */
  ask(email: string, lang: Lang): Promise<SignupResult>;
  /** `POST /v1/licence/lost/new?t=`: the new code on 200, `used` or `refunded` on 409, `dead` on 404, `limited` on 429, else `unavailable`. */
  press(token: string): Promise<LostNewResult>;
}

/** A 409's reasons the page tells apart. */
const LOST_CONFLICTS: readonly unknown[] = ['used', 'refunded'];

/** The new-code press's answer, read: anything unexpected is `unavailable`. */
async function lostAnswer(response: Response | null): Promise<LostNewResult> {
  if (response === null) return { view: 'unavailable' };
  if (response.status === 404) return { view: 'dead' };
  if (response.status === 429) return { view: 'limited' };
  if (response.status !== 200 && response.status !== 409) return { view: 'unavailable' };
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    return { view: 'unavailable' };
  }
  if (typeof answer !== 'object' || answer === null) return { view: 'unavailable' };
  const { code, product, error, reason } = answer as { code?: unknown; product?: unknown; error?: unknown; reason?: unknown };
  if (response.status === 200) return isVoucherCode(code) && isProduct(product) ? { view: 'code', code, product } : { view: 'unavailable' };
  return error === 'conflict' && LOST_CONFLICTS.includes(reason) ? { view: reason as 'used' | 'refunded' } : { view: 'unavailable' };
}

export function createLostApi(fetcher: Fetcher = (path, init) => fetch(path, init)): LostApi {
  return {
    ask: (email, lang) => askBlind(fetcher, '/v1/licence/lost', email, lang),
    press: async (token) => {
      // Only a token of the right shape reaches a URL.
      if (!lostTokenFits(token)) throw new RangeError('not a lost-code token');
      return lostAnswer(await postPrivately(fetcher, `/v1/licence/lost/new?t=${encodeURIComponent(token)}`));
    },
  };
}
