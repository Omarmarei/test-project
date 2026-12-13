import type { LicenceFilters } from '@lablo/web/admin';
import { LICENCE_LIST_KINDS, LICENCE_STATES, LICENCE_STORES, licenceFiltersOf, licenceList, licenceTotals, panelPolicy } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { DeskTable } from '../../ui/DeskParts';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.licences;
const dash = WORDS.desk.dash;
const date = (ms: number | null): string => (ms === null ? dash : when(new Date(ms)));
const short = (hash: string): string => `${hash.slice(0, 10)}…`;

/** The address of another page of the same filters. */
function pageHref(filters: LicenceFilters, page: number): string {
  const params = new URLSearchParams();
  for (const name of ['store', 'kind', 'platform', 'country', 'state'] as const) {
    const value = filters[name];
    if (value !== null) params.set(name, value);
  }
  params.set('page', String(page));
  return `/licences?${params.toString()}`;
}

function Choice({ name, label, options, value, labels }: { readonly name: string; readonly label: string; readonly options: readonly string[]; readonly value: string | null; readonly labels?: Readonly<Record<string, string>> }) {
  return (
    <label>
      {label}{' '}
      <select name={name} defaultValue={value ?? ''} data-testid={`licences-${name}`}>
        <option value="">{words.any}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels?.[option] ?? option}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Licences (RELAY step 94f4; docs/design/admin-panel.md "### 5. Licences"): the totals, with every
 * TV's state counted by the licence check's own rules, and the list, filtered with a plain form (the
 * address carries the filters), a page of 100 at a time. A page only reads.
 */
export default async function LicencesPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageSession();
  const now = Date.now();
  const filters = licenceFiltersOf(await searchParams);
  const main = panelMainDb();
  const policy = await panelPolicy(main, process.env.VERCEL !== undefined && process.env.VERCEL !== '');
  const totals = await licenceTotals(main, policy, now);
  const list = await licenceList(main, filters, now);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <h2>{words.totalsHeading}</h2>
      <p data-testid="licences-active">{words.active(totals.activeLicences)}</p>
      <p data-testid="licences-tvs">{words.tvs(totals.tvs.licensed, totals.tvs.exempt)}</p>
      <p data-testid="licences-trial">{totals.lockOn ? words.trial(totals.tvs.trial, totals.tvs.locked) : words.lockOff}</p>
      <p data-testid="licences-blocked">{words.blocked(totals.tvs.blocked, totals.frozenHouseholds)}</p>
      <h2>{words.filtersHeading}</h2>
      <form method="get" action="/licences" className="admin-filters" data-testid="licences-form">
        <Choice name="store" label={words.store} options={LICENCE_STORES} value={filters.store} />
        <Choice name="kind" label={words.kind} options={LICENCE_LIST_KINDS} value={filters.kind} />
        <label>
          {words.platform} <input name="platform" defaultValue={filters.platform ?? ''} data-testid="licences-platform" />
        </label>
        <label>
          {words.country} <input name="country" defaultValue={filters.country ?? ''} maxLength={2} data-testid="licences-country" />
        </label>
        <Choice name="state" label={words.state} options={LICENCE_STATES} value={filters.state} labels={words.states} />
        <button type="submit" data-testid="licences-filter">
          {words.filter}
        </button>
      </form>
      <p data-testid="licences-count">{words.count(list.total, list.page, list.pages)}</p>
      {list.rows.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable
          testId="licences-rows"
          columns={words.columns}
          rows={list.rows.map((row) => [
            row.id,
            row.kind,
            row.store,
            row.householdId === null ? (
              dash
            ) : (
              <a key="household" href={`/household/${row.householdId}`}>
                {short(row.householdId)}
              </a>
            ),
            row.tvIdHash === null ? (
              dash
            ) : (
              <a key="tv" href={`/tv/${row.tvIdHash}`}>
                {short(row.tvIdHash)}
              </a>
            ),
            row.coveredTvIdHash === null ? (
              dash
            ) : (
              <a key="covers" href={`/tv/${row.coveredTvIdHash}`}>
                {short(row.coveredTvIdHash)}
              </a>
            ),
            row.platform ?? dash,
            row.country ?? dash,
            date(row.createdAt),
            date(row.until),
            date(row.refundedAt),
            words.states[row.state],
            row.activeTvs === null ? dash : String(row.activeTvs),
          ])}
        />
      )}
      <p>
        {list.page > 1 ? (
          <a href={pageHref(filters, list.page - 1)} data-testid="licences-previous">
            {words.previous}
          </a>
        ) : null}{' '}
        {list.page < list.pages ? (
          <a href={pageHref(filters, list.page + 1)} data-testid="licences-next">
            {words.next}
          </a>
        ) : null}
      </p>
    </main>
  );
}
