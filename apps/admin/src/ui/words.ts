/**
 * The panel's words (RELAY step 94a1). English only: Omar is its one user (decision 21). Kept out
 * of the pages so the project's no-hard-coded-text lint holds here too.
 */
export const WORDS = {
  title: 'Lablo admin',
  heading: 'Lablo admin',
  accessAs: (email: string): string => `Cloudflare Access let you in as ${email}.`,
  notYet: 'The passkey sign-in is not built yet (RELAY step 94a3).',
} as const;
