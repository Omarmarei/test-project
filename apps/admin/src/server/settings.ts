/**
 * The settings page (RELAY step 94h5a; docs/design/admin-panel.md §12 "Settings"), read only:
 * - whether each of the panel's own env names is set (never a value, its length or any part of it),
 *   and the names it must never hold (`FORBIDDEN_ENV`: it refuses to start with any of them);
 * - the site's names as its daily job last noted them (`settingsFacts`): the site is another Vercel
 *   project, whose env the panel can't read;
 * - the switches: the website's sale (the price book once it has a website price, else
 *   `LABLO_WEB_PRICES`) and the landing page's store links (`LABLO_STORE_TIZEN`, `LABLO_STORE_WEBOS`);
 * - the reports' time zone and week start (step 94h5b): an admin-database row (`AdminSetting`), set
 *   by a guarded, audited write; none means Cairo and Sunday (`report-settings.ts`).
 */
import type { MainDb, SiteEnvName, SiteEnvRecord } from '@lablo/web/admin';
import { MAIL_ENV, R2_ENV, settingsFacts } from '@lablo/web/admin';
import { audited } from './audit';
import type { AdminDb } from './db';
import { ADMIN_ENV, ALERT_ENV, FORBIDDEN_ENV, SEAL_ENV } from './env';
import type { ReportSettings, ReportSettingsAnswer } from './report-settings';
import { REPORT_DEFAULTS, REPORT_SETTING_ID, reportSettingsInput, reportSettingsOf, WEEK_DAYS } from './report-settings';

type Env = Readonly<Record<string, string | undefined>>;

/** What reads a group of the panel's names. */
export type PanelEnvGroup = 'signIn' | 'alerts' | 'seal' | 'mail' | 'blobs';

/** The panel's names by what reads them: env.ts's, then its mail setup's and blob store's (apps/web's readers). */
export const PANEL_ENV: readonly { readonly group: PanelEnvGroup; readonly names: readonly string[] }[] = [
  { group: 'signIn', names: ADMIN_ENV },
  { group: 'alerts', names: [ALERT_ENV] },
  { group: 'seal', names: [SEAL_ENV] },
  { group: 'mail', names: [...MAIL_ENV, 'LABLO_MAIL_REPLY_TO'] },
  { group: 'blobs', names: R2_ENV },
];

export interface PanelEnvLine {
  readonly name: string;
  readonly group: PanelEnvGroup;
  readonly set: boolean;
}

/** Whether each of the panel's names holds a value in `env` (an empty value is unset). */
export function panelEnvLines(env: Env): readonly PanelEnvLine[] {
  return PANEL_ENV.flatMap(({ group, names }) => names.map((name) => ({ name, group, set: env[name] !== undefined && env[name] !== '' })));
}

/** A switch's state: on, off, or not known (the site's names not noted, or not this one). */
export type SwitchState = 'on' | 'off' | 'unknown';

export interface SettingsSwitches {
  /** `book`: the price book decides (the site ignores `LABLO_WEB_PRICES`); else whether `LABLO_WEB_PRICES` is set. */
  readonly sale: 'book' | SwitchState;
  readonly storeTizen: SwitchState;
  readonly storeWebos: SwitchState;
  /** Android's link (step 100b): Google Play's page, or the website's download. */
  readonly storeAndroid: SwitchState;
}

function siteSwitch(site: SiteEnvRecord | null, name: SiteEnvName): SwitchState {
  const set = site?.names.find((line) => line.name === name)?.set ?? null;
  return set === null ? 'unknown' : set ? 'on' : 'off';
}

/** The switches from the site's noted names and the price book. */
export function switchesOf(site: SiteEnvRecord | null, bookInCharge: boolean): SettingsSwitches {
  return {
    sale: bookInCharge ? 'book' : siteSwitch(site, 'LABLO_WEB_PRICES'),
    storeTizen: siteSwitch(site, 'LABLO_STORE_TIZEN'),
    storeWebos: siteSwitch(site, 'LABLO_STORE_WEBOS'),
    storeAndroid: siteSwitch(site, 'LABLO_STORE_ANDROID'),
  };
}

export interface SettingsView {
  readonly panel: readonly PanelEnvLine[];
  readonly forbidden: readonly string[];
  readonly site: SiteEnvRecord | null;
  readonly switches: SettingsSwitches;
  /** The reports' time zone and week start (`reportSettings`). */
  readonly reports: ReportSettings;
}

/** The settings page's view: the panel's env from `env`, the reports' setting as read, the rest read from the main database now. */
export async function settingsView(main: MainDb, env: Env = process.env, reports: ReportSettings = REPORT_DEFAULTS): Promise<SettingsView> {
  const facts = await settingsFacts(main);
  return {
    panel: panelEnvLines(env),
    forbidden: FORBIDDEN_ENV,
    site: facts.siteEnv,
    switches: switchesOf(facts.siteEnv, facts.bookInCharge),
    reports,
  };
}

/** The reports' time zone and week start, read from the panel's own database; Cairo and Sunday when unset. */
export async function reportSettings(admin: AdminDb): Promise<ReportSettings> {
  return reportSettingsOf(await admin.adminSetting.findUnique({ where: { id: REPORT_SETTING_ID }, select: { zone: true, weekStart: true } }));
}

/** The setting as the audit writes it: the weekday by name. */
const auditOf = (settings: ReportSettings): { zone: string; weekStart: string } => ({ zone: settings.zone, weekStart: WEEK_DAYS[settings.weekStart] ?? String(settings.weekStart) });

/** Sets the reports' time zone and week start (the row is added the first time), audited with both values before and after. */
export async function setReportSettings(deps: { readonly db: AdminDb; readonly now: () => number }, session: { readonly tokenHash: string }, input: unknown): Promise<ReportSettingsAnswer> {
  const parsed = reportSettingsInput(input);
  if ('field' in parsed) return { ok: false, reason: 'bad-input', field: parsed.field };
  const before = await reportSettings(deps.db);
  const entry = { action: 'settings.reports', target: REPORT_SETTING_ID, sessionHash: session.tokenHash, before: auditOf(before) };
  return audited<ReportSettingsAnswer>(deps.db, entry, deps.now, async () => {
    const row = { zone: parsed.zone, weekStart: parsed.weekStart, sessionHash: session.tokenHash, at: new Date(deps.now()) };
    await deps.db.adminSetting.upsert({ where: { id: REPORT_SETTING_ID }, create: { id: REPORT_SETTING_ID, ...row }, update: row });
    return { outcome: 'ok', after: auditOf(parsed), value: { ok: true } };
  });
}
