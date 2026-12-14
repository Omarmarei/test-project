import { CRASH_RATE_DAYS } from '@lablo/web/admin';
import type { ReactNode } from 'react';
import { panelOnVercel } from '../../server/control';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import type { ReleaseRow } from '../../server/releases';
import { releasesView } from '../../server/releases';
import { minVersionLink } from '../../ui/control-form';
import { DeskTable, Mono } from '../../ui/DeskParts';
import { when } from '../../ui/format';
import { ReleaseForm } from '../../ui/ReleaseForm';
import { WORDS } from '../../ui/words';

const words = WORDS.releases;

/** A version's row: adoption, crash rate, store status and the link that sets it as the minimum. */
function rowOf(platform: string, row: ReleaseRow, i: number): ReactNode[] {
  return [
    <Mono key="version">{row.belowMinimum ? `${row.version} (${words.belowMinimum})` : row.version}</Mono>,
    String(row.tvs),
    WORDS.appHealth.share(row.share),
    row.crashes === null ? '—' : String(row.crashes.crashes),
    words.perHundred(row.crashes?.perHundred ?? null),
    row.submission === null ? '—' : (words.statuses[row.submission.status] ?? row.submission.status),
    row.submission === null || row.submission.note === '' ? '—' : row.submission.note,
    row.submission === null ? '—' : when(row.submission.at),
    <a key="set" href={minVersionLink(platform, row.version)} data-testid={`releases-${platform}-${i}-minimum`}>
      {words.setMinimum}
    </a>,
  ];
}

/**
 * The release tracker (RELAY step 94h2; docs/design/admin-panel.md "### 12. More"): per platform,
 * every version an active TV runs or a submission names, newest first, with its active TVs, crash
 * rate and store status, beside the live config's minimum version; and the form that sets a status.
 */
export default async function ReleasesPage() {
  await requirePageSession();
  const view = await releasesView(panelDeps().db, panelMainDb(), panelOnVercel(), Date.now());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a> · <a href="/control">{words.toControl}</a>
      </p>
      <p>{words.help}</p>
      <p data-testid="releases-window">{words.window(view.window.from, view.window.to, view.window.stored, CRASH_RATE_DAYS)}</p>
      <p>{words.crashNote}</p>
      {view.platforms.map(({ platform, minVersion, rows }) => (
        <section key={platform} data-testid={`releases-${platform}`}>
          <h2>{words.platforms[platform] ?? platform}</h2>
          <p data-testid={`releases-${platform}-minimum`}>{words.minVersion(minVersion)}</p>
          {rows.length === 0 ? <p>{words.none}</p> : <DeskTable testId={`releases-${platform}-rows`} columns={words.columns} rows={rows.map((row, i) => rowOf(platform, row, i))} />}
        </section>
      ))}
      <ReleaseForm />
    </main>
  );
}
