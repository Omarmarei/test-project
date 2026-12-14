import type { DiagReport } from '@lablo/protocol';
import { reportDesk } from '@lablo/web/admin';
import type { DeskReport } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { DESK_SUPPORT_CODE, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { CopyText } from '../../../ui/CopyText';
import { DeskTable, Mono, yesNo } from '../../../ui/DeskParts';
import { when } from '../../../ui/format';
import { REPLY_DIRECTION, replyFacts, replyLanguages, replyText } from '../../../ui/reply-templates';
import { WORDS } from '../../../ui/words';

/**
 * A support report on the desk (RELAY step 94b3): what the TV sent when its user asked for a report
 * (`DiagReport`, kept 30 days), found by its code, and replies to its sender in the four languages,
 * filled in from it. It only reads, so nothing is audited. The report names nothing (no source, no
 * channel, no login): counts, states, the device and the session's events.
 */

const words = WORDS.report;
type DiagEvent = DiagReport['events'][number];

/** An event's details as words; a crash's scrubbed stack under them. */
function eventDetails(event: DiagEvent): ReactNode {
  const d = words.details;
  switch (event.kind) {
    case 'app_start':
      return d.app_start(event.tier, event.coldStartMs, event.catalog);
    case 'ingest_done':
      return d.ingest_done(event.source, event.ms, event.bytes, event.items);
    case 'play_result': {
      const error = event.error === null ? null : [event.error.kind, event.error.code, event.error.status].filter((part) => part !== undefined).join(' ');
      return d.play_result(event.engine, event.container, event.mode, event.ttffMs, error);
    }
    case 'stall':
      return d.stall(event.recovered, event.attempts);
    case 'epg_match':
      return d.epg_match(event.rate);
    case 'capability':
      return d.capability(event.model, event.firmware, event.chromium);
    case 'crash':
      return (
        <>
          {d.crash(event.where)}
          <pre className="admin-stack">{event.stack}</pre>
        </>
      );
    case 'funnel':
      return d.funnel(event.step);
    case 'tip':
      return d.tip(event.id, event.answer);
  }
}

function Sections({ desk, report }: { readonly desk: DeskReport; readonly report: DiagReport }) {
  const facts = replyFacts(desk, report);
  const probes = Object.entries(report.probes);
  return (
    <>
      <DeskTable
        testId="report-facts"
        columns={words.factsColumns}
        rows={[
          [words.facts.platform, desk.platform],
          [words.facts.version, desk.appVersion],
          [words.facts.received, when(desk.createdAt)],
          [words.facts.clock, words.clockOff(report.at - desk.createdAt.getTime())],
          [words.facts.zone, words.zone(report.zoneMin)],
          [words.facts.language, words.language[report.locale]],
          [words.facts.tier, report.tier],
          [words.facts.model, report.model],
          [words.facts.firmware, report.firmware],
          [words.facts.chromium, report.chromium === null ? WORDS.desk.dash : String(report.chromium)],
          [words.facts.telemetry, yesNo(report.telemetry)],
          [words.facts.config, report.config],
        ]}
      />
      <h2>{words.sourcesHeading}</h2>
      {report.sources.length === 0 ? (
        <p>{words.noSources}</p>
      ) : (
        <DeskTable
          testId="report-sources"
          columns={words.sourceColumns}
          rows={report.sources.map((source, index) => [String(index + 1), source.type, source.items, words.ago(source.checked), source.needs ?? WORDS.desk.dash])}
        />
      )}
      <h2>{words.guidesHeading}</h2>
      {report.guides.length === 0 ? (
        <p>{words.noGuides}</p>
      ) : (
        <DeskTable
          testId="report-guides"
          columns={words.guideColumns}
          rows={report.guides.map((guide, index) => [
            String(index + 1),
            guide.programmes,
            guide.matched,
            words.ago(guide.checked),
            guide.failure === null ? WORDS.desk.dash : [guide.failure.code, guide.failure.status].filter((part) => part !== null).join(' '),
          ])}
        />
      )}
      <h2>{words.eventsHeading}</h2>
      {report.events.length === 0 ? (
        <p>{words.noEvents}</p>
      ) : (
        <DeskTable testId="report-events" columns={words.eventColumns} rows={report.events.map((event) => [when(new Date(event.at)), words.event[event.kind], eventDetails(event)])} />
      )}
      <h2>{words.probesHeading}</h2>
      {probes.length === 0 ? <p>{words.noProbes}</p> : <DeskTable testId="report-probes" columns={words.probeColumns} rows={probes.map(([name, value]) => [name, String(value)])} />}
      <h2>{words.repliesHeading}</h2>
      <p>{words.repliesHelp}</p>
      {replyLanguages(report.locale).map((lang) => (
        <section key={lang}>
          <h3>
            {words.language[lang]}
            {lang === report.locale ? ` ${words.tvLanguage}` : null}
          </h3>
          <CopyText text={replyText(lang, facts)} lang={lang} dir={REPLY_DIRECTION[lang]} testId={`reply-${lang}`} />
        </section>
      ))}
    </>
  );
}

export default async function ReportPage({ params }: { readonly params: Promise<{ readonly code: string }> }) {
  await requirePageSession();
  const { code } = await params;
  const desk = DESK_SUPPORT_CODE.test(code) ? await reportDesk(panelMainDb(), code) : null;
  if (desk === null) notFound();
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <Mono>{desk.code}</Mono>
      </p>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      {desk.report === null ? (
        <>
          <DeskTable
            testId="report-facts"
            columns={words.factsColumns}
            rows={[
              [words.facts.platform, desk.platform],
              [words.facts.version, desk.appVersion],
              [words.facts.received, when(desk.createdAt)],
            ]}
          />
          <p data-testid="report-unreadable">{words.unreadable}</p>
        </>
      ) : (
        <Sections desk={desk} report={desk.report} />
      )}
    </main>
  );
}
