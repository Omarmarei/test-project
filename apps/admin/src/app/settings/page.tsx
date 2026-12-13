import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { settingsView } from '../../server/settings';
import { DeskTable, Mono } from '../../ui/DeskParts';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.settings;

/**
 * The settings page (RELAY step 94h5a; docs/design/admin-panel.md §12 "Settings"), read only: the
 * panel's env names set or not, the names it never holds, the website's names as its daily job
 * noted them, the sale and store switches, and the time zone and week (`server/settings.ts`).
 */
export default async function SettingsPage() {
  await requirePageSession();
  const view = await settingsView(panelMainDb());
  const { switches } = view;
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <h2>{words.panelHeading}</h2>
      <DeskTable
        testId="settings-panel"
        columns={words.columns}
        rows={view.panel.map((line) => [<Mono key="name">{line.name}</Mono>, words.groups[line.group] ?? line.group, words.set(line.set)])}
      />
      <p data-testid="settings-forbidden">{words.forbidden(view.forbidden)}</p>
      <h2>{words.siteHeading}</h2>
      {view.site === null ? (
        <p data-testid="settings-site-none">{words.siteNone}</p>
      ) : (
        <>
          <p>{words.siteAt(when(new Date(view.site.at)))}</p>
          <DeskTable testId="settings-site" columns={words.siteColumns} rows={view.site.names.map((line) => [<Mono key="name">{line.name}</Mono>, words.set(line.set)])} />
        </>
      )}
      <h2>{words.switchesHeading}</h2>
      <DeskTable
        testId="settings-switches"
        columns={words.switchColumns}
        rows={[
          [words.sale, words.saleState[switches.sale] ?? switches.sale],
          [words.storeTizen, words.storeState[switches.storeTizen] ?? switches.storeTizen],
          [words.storeWebos, words.storeState[switches.storeWebos] ?? switches.storeWebos],
        ]}
      />
      <h2>{words.zoneHeading}</h2>
      <p data-testid="settings-zone">{words.zone(view.zone)}</p>
      <p>{words.zoneStats}</p>
    </main>
  );
}
