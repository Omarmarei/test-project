import { tvDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import { DESK_KEY, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { DeskTable, LicenceTable, Mono, licenceText, yesNo } from '../../../ui/DeskParts';
import { when } from '../../../ui/format';
import { WORDS } from '../../../ui/words';

/**
 * A TV on the desk (RELAY step 94b1): its trial row and its own licences, for a TV with no
 * household; a TV with a seat links to its household's page, which shows it with the rest.
 */
export default async function TvPage({ params }: { readonly params: Promise<{ readonly tvIdHash: string }> }) {
  await requirePageSession();
  const { tvIdHash } = await params;
  const desk = DESK_KEY.test(tvIdHash) ? await tvDesk(panelMainDb(), tvIdHash, Date.now()) : null;
  if (desk === null) notFound();
  return (
    <main className="admin-main">
      <h1>{WORDS.tv.heading}</h1>
      <p>
        <Mono>{desk.tvIdHash}</Mono>
      </p>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      {desk.householdId === null ? (
        <p data-testid="tv-household">{WORDS.tv.noHousehold}</p>
      ) : (
        <p data-testid="tv-household">
          {WORDS.tv.inHousehold}{' '}
          <a className="admin-mono" href={`/household/${desk.householdId}`}>
            {desk.householdId}
          </a>
        </p>
      )}
      <DeskTable
        testId="tv-facts"
        columns={WORDS.tv.facts}
        rows={[
          [
            <Mono key="id" whole>
              {desk.tvId}
            </Mono>, desk.platform, when(desk.firstSeen), when(desk.lockFrom), desk.lockCountry ?? WORDS.desk.dash, yesNo(desk.noTrial), licenceText(desk.cover)]]}
      />
      <h2>{WORDS.household.licencesHeading}</h2>
      <LicenceTable licences={desk.licences} />
    </main>
  );
}
