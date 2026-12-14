import type { VersionLine } from '@lablo/web/admin';
import { appHealthFacts, CRASHES_SHOWN, SALES_PERIODS, salesPeriodOf } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { reportSettings } from '../../server/settings';
import { DeskTable } from '../../ui/DeskParts';
import { WORDS } from '../../ui/words';

const words = WORDS.appHealth;

const versionRows = (versions: readonly VersionLine[]): string[][] => versions.map((line) => [line.platform, line.version, String(line.tvs), words.share(line.share)]);

/**
 * App health (RELAY step 94f5; docs/design/admin-panel.md "### 8. App health"): the active TVs and
 * their versions read now, then the reports' totals over a period of Cairo days picked like the sales
 * page's. Totals only; a page only reads.
 */
export default async function AppHealthPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageSession();
  const now = Date.now();
  const { weekStart } = await reportSettings(panelDeps().db);
  const period = salesPeriodOf(await searchParams, now, weekStart);
  const facts = await appHealthFacts(panelMainDb(), period, now);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <h2>{words.activeHeading}</h2>
      <p data-testid="health-active">{words.active(facts.active.total)}</p>
      {facts.active.versions.length === 0 ? null : <DeskTable testId="health-active-versions" columns={words.versionColumns} rows={versionRows(facts.active.versions)} />}
      <form method="get" action="/app-health" className="admin-filters" data-testid="health-form">
        <label>
          {WORDS.sales.period}{' '}
          <select name="period" defaultValue={period.kind} data-testid="health-period">
            {SALES_PERIODS.map((kind) => (
              <option key={kind} value={kind}>
                {WORDS.sales.periodLabel(kind, weekStart)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {WORDS.sales.day} <input type="date" name="day" defaultValue={period.kind === 'range' ? '' : period.from} data-testid="health-day" />
        </label>
        <label>
          {WORDS.sales.from} <input type="date" name="from" defaultValue={period.from} data-testid="health-from" />
        </label>
        <label>
          {WORDS.sales.to} <input type="date" name="to" defaultValue={period.to} data-testid="health-to" />
        </label>
        <button type="submit" data-testid="health-show">
          {WORDS.sales.show}
        </button>
      </form>
      <p data-testid="health-shown">{words.shown(period.from, period.to)}</p>
      <p data-testid="health-days">{words.days(facts.days.stored, facts.days.missing.length)}</p>
      <h2>{words.reportingHeading}</h2>
      <p data-testid="health-reporting">{words.reporting(facts.reporting.total, facts.lastDay)}</p>
      {facts.reporting.versions.length === 0 ? null : <DeskTable testId="health-reporting-versions" columns={words.versionColumns} rows={versionRows(facts.reporting.versions)} />}
      <h2>{words.funnelHeading}</h2>
      <DeskTable testId="health-funnel" columns={words.funnelColumns} rows={facts.funnel.map((line) => [words.funnelSteps[line.step] ?? line.step, String(line.count)])} />
      <h2>{words.playHeading}</h2>
      {facts.plays.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable testId="health-plays" columns={words.playColumns} rows={facts.plays.map((line) => [line.mode, line.engine, String(line.plays), String(line.failed), words.share(line.failed / line.plays)])} />
      )}
      <h3>{words.playErrorsHeading}</h3>
      {facts.playErrors.length === 0 ? <p>{words.none}</p> : <DeskTable testId="health-play-errors" columns={words.playErrorColumns} rows={facts.playErrors.map((line) => [line.kind, String(line.count)])} />}
      <h2>{words.stallsHeading}</h2>
      <p data-testid="health-stalls">{words.stalls(facts.stalls.recovered, facts.stalls.lost)}</p>
      <h2>{words.crashesHeading}</h2>
      <p data-testid="health-crashes">{words.crashes(facts.crashes.total, CRASHES_SHOWN)}</p>
      {facts.crashes.top.length === 0 ? null : <DeskTable testId="health-crash-list" columns={words.crashColumns} rows={facts.crashes.top.map((line) => [line.signature, line.version, line.where, String(line.count)])} />}
      <h2>{words.capabilitiesHeading}</h2>
      {facts.capabilities.length === 0 ? <p>{words.none}</p> : <DeskTable testId="health-capabilities" columns={words.capabilityColumns} rows={facts.capabilities.map((line) => [line.probe, line.value, String(line.tvs)])} />}
      <h2>{words.guideHeading}</h2>
      {facts.guide.length === 0 ? <p>{words.none}</p> : <DeskTable testId="health-guide" columns={words.guideColumns} rows={facts.guide.map((line) => [line.bucket, String(line.count)])} />}
      <h2>{words.pairingHeading}</h2>
      <p data-testid="health-pairing">{words.pairing}</p>
    </main>
  );
}
