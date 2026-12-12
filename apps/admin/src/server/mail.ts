/**
 * The panel's mail (RELAY step 94b3): apps/web's mail setup (`createMailSetup`, without the site's
 * day meter), made once per process from the panel's env. Its values are optional
 * (`LABLO_MAIL_SECRET`, `RESEND_API_KEY`, `LABLO_MAIL_FROM`, `LABLO_SITE_ORIGIN`): on Vercel
 * without them the setup is null, and only the actions that mail answer `no-mail`; the panel never
 * answers 503 for them. Off Vercel it is the memory sender, as the site's development is.
 *
 * `LABLO_MAIL_SECRET` must be the site's own: it opens the sealed codes and signs the stop links.
 */
import type { MailSetup } from '@lablo/web/admin';
import { createMailSetup } from '@lablo/web/admin';

let kept: { readonly setup: MailSetup | null } | undefined;

/** The process's mail setup, or null when the env can't make one (its problem is logged once, by variable names only). */
export function panelMail(): MailSetup | null {
  if (kept === undefined) {
    try {
      kept = { setup: createMailSetup(process.env, { meter: false }) };
    } catch (error) {
      console.warn(`admin mail: not set up (${error instanceof Error ? error.message : 'unknown'})`);
      kept = { setup: null };
    }
  }
  return kept.setup;
}

/** Forgets the process's mail setup (tests). */
export function resetPanelMail(): void {
  kept = undefined;
}
