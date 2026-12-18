import { tvDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import { DESK_KEY, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { DeskTable, LicenceTable, Mono, PaymentIssueTable, licenceText, yesNo } from '../../../ui/DeskParts';
import { BlockReasonWrite } from '../../../ui/BlockReasonWrite';
import { DeskWrite } from '../../../ui/DeskWrite';
import { when } from '../../../ui/format';
import { LicenceMove } from '../../../ui/LicenceMove';
import { WarnWrite } from '../../../ui/WarnWrite';
import { WORDS } from '../../../ui/words';

/**
 * A TV on the desk (RELAY step 94b1): its trial row and its own licences, for a TV with no
 * household; a TV with a seat links to its household's page, which shows it with the rest. Step
 * 94c3b adds what its checks recorded (94c2), its countries, its refused payments, and Block or
 * Unblock (a `DeskWrite`: a preview, then the write with a reason).
 */
export default async function TvPage({ params }: { readonly params: Promise<{ readonly tvIdHash: string }> }) {
  await requirePageSession();
  const { tvIdHash } = await params;
  const now = Date.now();
  const desk = DESK_KEY.test(tvIdHash) ? await tvDesk(panelMainDb(), tvIdHash, now) : null;
  if (desk === null) notFound();
  const words = WORDS.tv;
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <Mono>{desk.tvIdHash}</Mono>
      </p>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      {desk.householdId === null ? (
        <p data-testid="tv-household">{words.noHousehold}</p>
      ) : (
        <p data-testid="tv-household">
          {words.inHousehold}{' '}
          <a className="admin-mono" href={`/household/${desk.householdId}`}>
            {desk.householdId}
          </a>
        </p>
      )}
      <DeskTable
        testId="tv-facts"
        columns={words.facts}
        rows={[
          [
            <Mono key="id" whole>
              {desk.tvId}
            </Mono>, desk.platform, when(desk.firstSeen), when(desk.lockFrom), desk.lockCountry ?? WORDS.desk.dash, yesNo(desk.noTrial), licenceText(desk.cover)]]}
      />

      <h2>{words.checksHeading}</h2>
      <DeskTable
        testId="tv-checks"
        columns={words.checks}
        rows={[[when(desk.blockedAt), when(desk.lastCheckAt), desk.lastAppVersion ?? WORDS.desk.dash, desk.country ?? WORDS.desk.dash, desk.storeCountry ?? WORDS.desk.dash, when(desk.vpnSeenAt)]]}
      />

      <h2>{words.blockHeading}</h2>
      {desk.householdFrozenAt === null ? null : <p data-testid="tv-frozen">{words.householdFrozen(when(desk.householdFrozenAt))}</p>}
      {desk.blockedAt === null ? (
        <BlockReasonWrite write="block" target={{ tvIdHash: desk.tvIdHash }} label={WORDS.deskWrite.block} testId="block" />
      ) : (
        <DeskWrite write="unblock" target={{ tvIdHash: desk.tvIdHash }} label={WORDS.deskWrite.unblock} testId="unblock" />
      )}

      <h2>{words.warnHeading}</h2>
      <p data-testid="tv-warning">{desk.warnUntil === null ? WORDS.deskWrite.noWarning : WORDS.deskWrite.warning(WORDS.deskWrite.whys[desk.warnWhy ?? ''] ?? '', when(desk.warnUntil), desk.warnUntil.getTime() > now)}</p>
      <WarnWrite target={{ tvIdHash: desk.tvIdHash }} label={WORDS.deskWrite.warnTv} testId="warn" />
      {desk.warnUntil === null ? null : <DeskWrite write="unwarn" target={{ tvIdHash: desk.tvIdHash }} label={WORDS.deskWrite.unwarn} testId="unwarn" />}

      <h2>{words.countriesHeading}</h2>
      {desk.countries.length === 0 ? (
        <p>{words.noCountries}</p>
      ) : (
        <DeskTable testId="tv-countries" columns={words.countryColumns} rows={desk.countries.map((row) => [row.country, when(row.firstSeen), when(row.lastSeen), String(row.checks)])} />
      )}

      <h2>{words.agreementsHeading}</h2>
      {desk.agreements.length === 0 ? (
        <p>{words.noAgreements}</p>
      ) : (
        <DeskTable testId="tv-agreements" columns={words.agreementColumns} rows={desk.agreements.map((row) => [row.kind === 'terms' ? words.agreedTerms : words.agreedAbroad, row.version, row.lang, when(row.agreedAt), when(row.receivedAt), row.country ?? '', row.storeCountry ?? ''])} />
      )}

      <h2>{WORDS.household.issuesHeading}</h2>
      <PaymentIssueTable issues={desk.paymentIssues} />

      <h2>{WORDS.household.licencesHeading}</h2>
      <LicenceTable licences={desk.licences} />
      {desk.licences.some((row) => row.refundedAt === null) ? (
        <>
          <h2>{WORDS.move.heading}</h2>
          <LicenceMove from={{ tvIdHash: desk.tvIdHash }} />
        </>
      ) : null}
    </main>
  );
}
