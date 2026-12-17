import type { RuleMatch } from '@lablo/protocol';
import { offeredIn } from '@lablo/protocol';
import type { LiveConfig, ReleaseHistory, TvGroup } from '@lablo/web/admin';
import { bundledConfig, tvsBelow, tvsMatching } from '@lablo/web/admin';
import type { ReactNode } from 'react';
import { controlView, draftFileName, expiryWarning, panelOnVercel } from '../../server/control';
import type { DiffLine } from '../../server/control-diff';
import { configDiff } from '../../server/control-diff';
import type { Draft } from '../../server/control-draft';
import { draftOf, TUNABLE_NAMES } from '../../server/control-draft';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { messageLanguages, minVersionDefaults } from '../../ui/control-form';
import { ControlDiscard, ControlForm, ControlRemove, ControlRollback, ControlStart, ControlUpload } from '../../ui/ControlForms';
import { DeskTable, Mono } from '../../ui/DeskParts';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.control;
type Doc = Draft;

function matchText(match: RuleMatch): string {
  const countries = match.countries === undefined ? undefined : [...match.countries];
  if (match.platform === undefined && match.versions === undefined && countries === undefined) return words.everyTv;
  return words.matchText(match.platform, match.versions?.min, match.versions?.max, countries);
}

/** Where a config says Lablo is offered. */
function offerText(doc: Doc): string {
  return doc.offer === undefined ? words.offerEverywhere : words.offerList(doc.offer.countries);
}

/** The facts of a config, the live one's or the draft's, as rows of a two-column table. */
function factRows(doc: Doc): ReactNode[][] {
  const facts = words.facts;
  const minVersion = (['tizen', 'webos'] as const).map((platform) => `${platform} ${doc.minVersion[platform] ?? '—'}`).join(', ');
  const licence = doc.licence;
  return [
    [facts.kill, String(doc.kill.length)],
    [facts.minVersion, minVersion],
    [facts.blocked, String(doc.blocklist.hashes.length)],
    [facts.trial, licence === undefined ? words.noLicence : words.days(licence.trialDays)],
    [facts.grace, licence === undefined ? '—' : words.days(licence.graceDays)],
    [facts.lock, licence === undefined ? '—' : String(licence.rules.length)],
    [facts.offer, offerText(doc)],
    [facts.web, licence === undefined ? '—' : String(licence.web?.length ?? 0)],
  ];
}

/** The draft, section by section: each rule with about how many TVs it reaches, and the forms. */
function DraftSections({ id, revision, draft, groups, minDefaults }: { readonly id: string; readonly revision: number; readonly draft: Draft; readonly groups: readonly TvGroup[]; readonly minDefaults: Readonly<Record<string, string>> | null }) {
  const licence = draft.licence;
  const remove = (kind: 'kill.remove' | 'lock.remove' | 'web.remove', rule: string, testId: string) => <ControlRemove id={id} revision={revision} kind={kind} rule={rule} testId={testId} />;
  const tunables = draft.tunables;
  const sampling = tunables.telemetrySampling ?? {};
  return (
    <>
      <section data-testid="control-kill">
        <h3>{words.killHeading}</h3>
        <p>{words.killHelp}</p>
        {draft.kill.length === 0 ? (
          <p>{words.none}</p>
        ) : (
          <DeskTable
            testId="control-kill-rules"
            columns={words.killColumns}
            rows={draft.kill.map((rule, i) => [<Mono key="id">{rule.id}</Mono>, rule.message === undefined ? rule.mode : words.killMessage(rule.mode, rule.message.en, messageLanguages(rule.message)), matchText(rule.match), words.about(tvsMatching(groups, rule.match)), remove('kill.remove', rule.id, `control-kill-${i}-remove`)])}
          />
        )}
        <ControlForm id={id} revision={revision} kind="kill.add" />
      </section>

      <section data-testid="control-min-version">
        <h3>{words.minVersionHeading}</h3>
        <p>{words.minVersionHelp}</p>
        <DeskTable
          testId="control-min-version-rows"
          columns={words.minVersionColumns}
          rows={(['tizen', 'webos'] as const).map((platform) => {
            const version = draft.minVersion[platform];
            return [platform, version ?? '—', version === undefined ? '—' : words.about(tvsBelow(groups, platform, version))];
          })}
        />
        {minDefaults === null ? null : <p data-testid="control-min-version-from">{words.minVersionFrom}</p>}
        <ControlForm id={id} revision={revision} kind="minVersion" defaults={minDefaults ?? undefined} />
      </section>

      <section data-testid="control-blocklist">
        <h3>{words.blocklistHeading}</h3>
        <p data-testid="control-blocked">{words.blocklist(draft.blocklist.hashes.length)}</p>
        <ControlForm id={id} revision={revision} kind="block" />
        <ControlForm id={id} revision={revision} kind="unblock" />
      </section>

      <section data-testid="control-licence">
        <h3>{words.trialHeading}</h3>
        {licence === undefined ? (
          <p>{words.noLicence}</p>
        ) : (
          <>
            <p data-testid="control-trial">{words.trialShown(licence.trialDays)}</p>
            <p data-testid="control-grace">{words.graceShown(licence.graceDays)}</p>
            <ControlForm id={id} revision={revision} kind="grace" />

            <h3>{words.lockHeading}</h3>
            <p>{words.lockHelp}</p>
            {licence.rules.length === 0 ? (
              <p>{words.none}</p>
            ) : (
              <DeskTable
                testId="control-lock-rules"
                columns={words.lockColumns}
                rows={licence.rules.map((rule, i) => [<Mono key="id">{rule.id}</Mono>, rule.lock ? words.lockOn(when(new Date(rule.from))) : words.off, matchText(rule.match), words.about(tvsMatching(groups, rule.match)), remove('lock.remove', rule.id, `control-lock-${i}-remove`)])}
              />
            )}
            <ControlForm id={id} revision={revision} kind="lock.add" />

            <h3>{words.webHeading}</h3>
            <p>{words.webHelp}</p>
            {(licence.web ?? []).length === 0 ? (
              <p>{words.none}</p>
            ) : (
              <DeskTable
                testId="control-web-rules"
                columns={words.webColumns}
                rows={(licence.web ?? []).map((rule, i) => [<Mono key="id">{rule.id}</Mono>, rule.on ? words.shown : words.hidden, matchText(rule.match), words.about(tvsMatching(groups, rule.match)), remove('web.remove', rule.id, `control-web-${i}-remove`)])}
              />
            )}
            <ControlForm id={id} revision={revision} kind="web.add" />
          </>
        )}
      </section>

      <section data-testid="control-offer">
        <h3>{words.offerHeading}</h3>
        <p>{words.offerHelp}</p>
        <p data-testid="control-offer-list">{offerText(draft)}</p>
        <ControlForm id={id} revision={revision} kind="offer" defaults={draft.offer === undefined ? undefined : { offerCountries: draft.offer.countries.join(' ') }} />
      </section>

      <section data-testid="control-tuning">
        <h3>{words.tuningHeading}</h3>
        <DeskTable testId="control-tunables" columns={words.tuningColumns} rows={TUNABLE_NAMES.map((name) => [name, tunables[name] === undefined ? words.appDefault : String(tunables[name])])} />
        <ControlForm id={id} revision={revision} kind="tunable" />
        <h3>{words.samplingHeading}</h3>
        <p>{words.samplingHelp}</p>
        {Object.keys(sampling).length === 0 ? <p>{words.none}</p> : <DeskTable testId="control-sampling" columns={words.samplingColumns} rows={Object.entries(sampling).map(([event, share]) => [event, String(share)])} />}
        <ControlForm id={id} revision={revision} kind="sampling" />
      </section>
    </>
  );
}

/** The draft's diff against the live config, one row per change. */
function DiffTable({ lines }: { readonly lines: readonly DiffLine[] }) {
  if (lines.length === 0) return <p data-testid="control-diff-none">{words.diffNone}</p>;
  const value = (text: string | undefined, count: number | undefined) => (text === undefined ? '' : <Mono>{count === undefined ? text : words.counted(count, text)}</Mono>);
  return <DeskTable testId="control-diff" columns={words.diffColumns} rows={lines.map((line) => [<Mono key="path">{line.path}</Mono>, words.changes[line.change], value(line.before, line.change === 'removed' ? line.count : undefined), value(line.after, line.change === 'added' ? line.count : undefined)])} />;
}

/** The configs a rollback may start from: the earlier releases that pass the checks, and the bundled file. */
function History({ live, history, canDraft }: { readonly live: LiveConfig; readonly history: ReleaseHistory; readonly canDraft: boolean }) {
  const earlier = history.releases.filter((release) => release.releaseId !== live.releaseId);
  if (live.source !== 'bundled') earlier.push(bundledConfig());
  const liveDraft = draftOf(live.doc);
  return (
    <section data-testid="control-history">
      <h2>{words.historyHeading}</h2>
      <p>{words.historyHelp}</p>
      {history.skipped === 0 ? null : <p data-testid="control-history-skipped">{words.skipped(history.skipped)}</p>}
      {earlier.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable
          testId="control-history-rows"
          columns={words.historyColumns}
          rows={earlier.map((config, i) => [
            config.releaseId === null ? words.bundledName : <Mono key="id">{words.releaseName(config.releaseId)}</Mono>,
            when(new Date(config.doc.issuedAt)),
            when(new Date(config.doc.expiresAt)),
            words.changeCount(configDiff(liveDraft, draftOf(config.doc)).length),
            canDraft ? <ControlRollback key="rollback" from={config.releaseId ?? 'bundled'} testId={`control-rollback-${i}`} /> : '',
          ])}
        />
      )}
    </section>
  );
}

/**
 * The control room (RELAY steps 94g2b, 94g3; docs/design/admin-panel.md §9): the live config's
 * facts and its expiry, the draft of the next one with a form per change and about how many active
 * TVs each rule reaches, the draft's diff and its download to sign on Omar's PC, the signed file's
 * upload, and the earlier configs a rollback starts from. Only an upload changes the TVs.
 */
export default async function ControlPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageSession();
  const now = Date.now();
  // The release tracker's "Set as minimum" (step 94h2) fills the forced-update form in.
  const minDefaults = minVersionDefaults(await searchParams);
  const view = await controlView(panelDeps().db, panelMainDb(), panelOnVercel(), now);
  const { live, draft, history, groups, countries } = view;
  const facts = words.facts;
  const expiry = expiryWarning(live.doc.expiresAt, now);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a> ·{' '}
        <a href="/takedowns" data-testid="to-takedowns">
          {words.toTakedowns}
        </a>
      </p>
      <p>{words.help}</p>

      <h2>{words.liveHeading}</h2>
      {expiry === null ? null : (
        <p className="admin-warning" data-testid="control-expiry">
          {words.expiry(when(new Date(live.doc.expiresAt)), expiry.daysLeft, expiry.expired)}
        </p>
      )}
      <DeskTable
        testId="control-live"
        columns={words.liveColumns}
        rows={[[facts.source, words.source(live.releaseId)], [facts.issued, when(new Date(live.doc.issuedAt))], [facts.expires, when(new Date(live.doc.expiresAt))], ...factRows(live.doc)]}
      />

      <h2>{words.countriesHeading}</h2>
      <p>{words.countriesHelp}</p>
      {countries.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable testId="control-countries" columns={words.countriesColumns} rows={countries.map(({ country, tvs }) => [country ?? words.countryUnknown, String(tvs), offeredIn(live.doc.offer, country) ? '' : words.notOffered])} />
      )}

      <h2>{words.draftHeading}</h2>
      {draft === null ? (
        <>
          <p data-testid="control-no-draft">{words.noDraft}</p>
          <ControlStart />
        </>
      ) : (
        <section data-testid="control-draft">
          <p data-testid="control-draft-from">{words.draftFrom(draft.baseId, when(draft.baseIssuedAt), draft.revision, when(draft.updatedAt))}</p>
          {draft.draft === null ? (
            <>
              <p>{words.unreadable}</p>
              <ul>
                {draft.problems.map((problem) => (
                  <li key={problem} className="admin-mono">
                    {problem}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <DraftSections id={draft.id} revision={draft.revision} draft={draft.draft} groups={groups} minDefaults={minDefaults} />
          )}
          <ControlDiscard id={draft.id} />
        </section>
      )}

      <section data-testid="control-sign">
        <h2>{words.signHeading}</h2>
        {draft?.draft == null ? null : (
          <>
            <h3>{words.diffHeading}</h3>
            <p>{words.diffHelp}</p>
            <DiffTable lines={configDiff(draftOf(live.doc), draft.draft)} />
            <p>
              <a href={`/control/draft?id=${draft.id}&revision=${draft.revision}`} download={draftFileName(draft.revision)} data-testid="control-download">
                {words.download(draft.revision)}
              </a>
            </p>
            <p data-testid="control-sign-help">{words.signHelp(draftFileName(draft.revision), draftFileName(draft.revision).replace(/\.json$/, '.signed.json'))}</p>
          </>
        )}
        <ControlUpload />
      </section>

      <History live={live} history={history} canDraft={draft === null} />
    </main>
  );
}
