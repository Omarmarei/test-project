/**
 * What a TV agreed to, kept so that it can be proved (docs/runbooks/licence.md, "What a TV agreed to"):
 * the terms of use, and, where the TV asks, that its data may be kept in another country. The
 * licence check brings each until an answer says it arrived, and again under a TV's new number.
 *
 * The first one of a text's version is kept and never changed, with the server's own time (a TV's
 * clock may be wrong) and both countries: the request's address and the TV's store. A "no" is
 * never sent. Only versions that were published are kept (`AGREEMENT_VERSIONS`), so a TV holds at
 * most one row for each; any other is left out, and the check goes on. Only the panel reads it.
 */
import { AGREEMENT_VERSIONS, TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { LicenceCheckRequest } from '@lablo/protocol/licence';
import type { PrismaClient } from '../generated/prisma/client';

/** The latest time a TV's clock may give: a later one is kept as this (Postgres and `Date` both hold it). */
const LATEST_MS = Date.UTC(2999, 11, 31);

type Agreed = Pick<LicenceCheckRequest, 'agreed' | 'abroad' | 'storeCountry'>;

/** Keeps what `body` says this TV agreed to; nothing to keep asks the database nothing. `country`: the request's. `published`: for tests. */
/**
 * What a payment's request says the buyer agreed to, as its row keeps it: the version, where it was
 * ever published, and when, never later than now (a TV's clock may be wrong). Else neither.
 */
export function paidTerms(agreed: LicenceCheckRequest['agreed'], now: number): { readonly termsVersion: string | null; readonly agreedAt: Date | null } {
  if (agreed === undefined || !AGREEMENT_VERSIONS.terms.includes(agreed.version)) return { termsVersion: null, agreedAt: null };
  return { termsVersion: agreed.version, agreedAt: new Date(Math.min(agreed.at, now)) };
}

/**
 * Whether a payment may start on what the buyer agreed to: the terms now published, and nothing
 * older (the box beside the pay button, Task 10). A refusal is `agree_first`, before anything is
 * paid or written; a store's purchase and the pingbacks take what comes, as the money is paid.
 */
export function agreedNow(agreed: LicenceCheckRequest['agreed']): boolean {
  return agreed !== undefined && agreed.version === TERMS_VERSION;
}

export async function recordAgreements(client: Pick<PrismaClient, 'termsAgreement'>, tvIdHash: string, body: Agreed, country: string | null, now: number, published = AGREEMENT_VERSIONS): Promise<void> {
  const said = [
    { kind: 'terms', agreement: body.agreed, versions: published.terms },
    { kind: 'abroad', agreement: body.abroad, versions: published.abroad },
  ].flatMap(({ kind, agreement, versions }) => (agreement === undefined || !versions.includes(agreement.version) ? [] : [{ kind, agreement }]));
  if (said.length === 0) return;
  await client.termsAgreement.createMany({
    data: said.map(({ kind, agreement }) => ({
      tvIdHash,
      kind,
      version: agreement.version,
      lang: agreement.lang,
      agreedAt: new Date(Math.min(agreement.at, LATEST_MS)),
      receivedAt: new Date(now),
      country,
      storeCountry: body.storeCountry ?? null,
    })),
    skipDuplicates: true,
  });
}
