/**
 * The links hub (RELAY step 94h4; docs/design/admin-panel.md §12): each service's console, by its
 * public sign-in address. An address never carries a key, a token, a topic or a query (the alerts'
 * ntfy topic is its own secret, so it isn't here); `links.test.ts` pins that.
 */

export interface ConsoleLink {
  readonly name: string;
  readonly url: string;
  /** What Lablo keeps there. */
  readonly what: string;
}

export const CONSOLE_LINKS: readonly ConsoleLink[] = [
  { name: 'Vercel', url: 'https://vercel.com/dashboard', what: 'The site (lablo.net) and this panel: deploys, logs, environment variables and the daily job.' },
  { name: 'Neon', url: 'https://console.neon.tech/', what: 'The two databases: the site’s and the panel’s.' },
  { name: 'Upstash', url: 'https://console.upstash.com/', what: 'Redis: the site’s rate limits and mail meter.' },
  { name: 'Cloudflare', url: 'https://dash.cloudflare.com/', what: 'DNS, R2 (the sync and backup blobs) and the pairing relay’s Worker.' },
  { name: 'Cloudflare Zero Trust', url: 'https://one.dash.cloudflare.com/', what: 'Access: who may open this panel.' },
  { name: 'Resend', url: 'https://resend.com/emails', what: 'Mail sent from mail.lablo.net: receipts, codes and reminders.' },
  { name: 'Zoho Mail', url: 'https://mail.zoho.com/', what: 'The info@ inbox.' },
  { name: 'Paymentwall', url: 'https://www.paymentwall.com/', what: 'Website payments and refunds.' },
  { name: 'Samsung TV Seller Office', url: 'https://seller.samsungapps.com/tv/', what: 'The Samsung app: releases, its price and its sales.' },
  { name: 'LG Seller Lounge', url: 'https://seller.lgappstv.com/', what: 'The LG app: releases, its price and its sales.' },
  { name: 'GitHub', url: 'https://github.com/Omarmarei/test-project', what: 'The code and its CI.' },
];
