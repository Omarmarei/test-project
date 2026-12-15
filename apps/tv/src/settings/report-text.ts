import type { AppI18n } from '../i18n';
import type { ReportState } from './diag-report';

/**
 * The report to support's line and its code (RELAY step 33d2), for the settings' row, Help's
 * "Contact support" and "Check the connection" (step 96r2): what it holds; "Sending…"; the support
 * code, with a line saying what to do with it; or why it failed, in the warning colour.
 */
export function reportText(t: AppI18n['t'], state: ReportState): { hint: string; code: string | null; warn: boolean } {
  if (state.state === 'sending') return { hint: t('settings.reportSending'), code: null, warn: false };
  if (state.state === 'sent') return { hint: t('settings.reportSent'), code: state.code, warn: false };
  if (state.state === 'failed') return { hint: t('settings.reportFailed'), code: null, warn: true };
  return { hint: t('settings.reportHint'), code: null, warn: false };
}
