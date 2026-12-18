/**
 * Who sells Lablo (`COMPANY`, the protocol's legal-common.ts). On Vercel nothing is sold while it is
 * null: the prices read as none, and no TV starts a payment, whatever the price book says. Elsewhere
 * (tests, a laptop) an invented company stands in, so that the sale can be built and walked.
 */
import type { Company } from '@lablo/protocol/legal-common';
import { COMPANY } from '@lablo/protocol/legal-common';

/** The stand-in: no real company, address or number. */
export const TEST_COMPANY: Company = { name: 'Lablo Test Company', form: 'Test form', address: '1 Example Street, Example City', register: 'TEST-1', tax: 'TEST-2', phone: '+00 000 0000' };

/** The line at the foot of every mail to a buyer or a subscriber when a company sells: who sends it, and where it is. */
export function companyLine(company: Company): string {
  return `${company.name} (${company.form}), ${company.address}`;
}

export function saleCompany(env: Readonly<Record<string, string | undefined>> = process.env): Company | null {
  return COMPANY ?? (env['VERCEL'] === undefined || env['VERCEL'] === '' ? TEST_COMPANY : null);
}
