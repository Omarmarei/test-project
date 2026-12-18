import { householdDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import { DESK_KEY, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { BuyerTable, DeskTable, LicenceTable, Mono, PaymentIssueTable, codeText, licenceText, yesNo } from '../../../ui/DeskParts';
import { BlockReasonWrite } from '../../../ui/BlockReasonWrite';
import { DeskWrite } from '../../../ui/DeskWrite';
import { kilobytes, when } from '../../../ui/format';
import { LicenceMove } from '../../../ui/LicenceMove';
import { WarnWrite } from '../../../ui/WarnWrite';
import { WORDS } from '../../../ui/words';

/**
 * A household on the desk (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find and support
 * desk"): its TVs, its licences and what counts now, its removals, its sync use, its buyer emails
 * and a timeline. Its writes (step 94b2: remove a TV or all, refund a licence, reset the removals)
 * are `DeskWrite`s: a preview, then the write with a reason; so are its erase (step 94b4) and its
 * Freeze or Unfreeze (step 94c3b), beside its TVs' checks and its refused payments.
 */
export default async function HouseholdPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  const now = Date.now();
  const desk = DESK_KEY.test(id) ? await householdDesk(panelMainDb(), id, now) : null;
  if (desk === null) notFound();
  const words = WORDS.household;
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <Mono>{desk.id}</Mono>
      </p>
      <p data-testid="household-made">{words.made(when(desk.createdAt))}</p>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>

      {desk.movedTo === null ? null : (
        <p data-testid="household-moved">
          {words.movedTo}{' '}
          <a className="admin-mono" href={`/household/${desk.movedTo}`}>
            {desk.movedTo}
          </a>
        </p>
      )}

      <h2>{words.tvsHeading}</h2>
      {desk.tvs.length === 0 ? (
        <p>{words.noTvs}</p>
      ) : (
        <DeskTable
          testId="tvs"
          columns={words.tvColumns}
          rows={desk.tvs.map((tv) => [
            <a key="tv" className="admin-mono admin-whole" href={`/tv/${tv.tvIdHash}`}>
              {tv.tvId}
            </a>,
            tv.platform,
            when(tv.addedAt),
            when(tv.seenAt),
            when(tv.firstSeen),
            when(tv.lockFrom),
            tv.lockCountry ?? WORDS.desk.dash,
            yesNo(tv.noTrial),
            licenceText(tv.cover),
            when(tv.blockedAt),
            when(tv.lastCheckAt),
            tv.lastAppVersion ?? WORDS.desk.dash,
            tv.country ?? WORDS.desk.dash,
          ])}
        />
      )}

      {desk.tvs.map((tv) => (
        <DeskWrite key={tv.seatId} write="seats" target={{ householdId: desk.id, seat: tv.seatId }} label={WORDS.deskWrite.seatOne(tv.tvId)} testId={`remove-${tv.seatId}`} />
      ))}
      {desk.tvs.length > 1 ? <DeskWrite write="seats" target={{ householdId: desk.id, seat: null }} label={WORDS.deskWrite.seatAll} testId="remove-all" /> : null}

      <h2>{words.codeHeading}</h2>
      <p data-testid="code-holds">{codeText(desk.code)}</p>

      <h2>{words.licencesHeading}</h2>
      <LicenceTable licences={desk.licences} />
      {desk.licences
        .filter((row) => row.refundedAt === null)
        .map((row) => (
          <DeskWrite key={String(row.id)} write="refund" target={{ by: 'licence', id: String(row.id) }} label={WORDS.deskWrite.refund(String(row.id))} testId={`refund-${String(row.id)}`} />
        ))}

      {desk.licences.some((row) => row.refundedAt === null && row.householdId === desk.id) ? (
        <>
          <h2>{WORDS.move.heading}</h2>
          <LicenceMove from={{ householdId: desk.id }} />
        </>
      ) : null}

      <h2>{words.removalsHeading}</h2>
      <p data-testid="removals">{words.removals(desk.removals.counted.length, desk.removals.kept)}</p>
      <p>{desk.removals.until === null ? words.removalsOpen : words.removalsUntil(when(desk.removals.until))}</p>
      {desk.removals.kept > 0 ? <DeskWrite write="removals" target={{ householdId: desk.id }} label={WORDS.deskWrite.removals} testId="reset-removals" /> : null}

      <h2>{words.syncHeading}</h2>
      <p data-testid="sync-use">{words.syncUse(kilobytes(desk.sync.bytes), kilobytes(desk.sync.maxBytes))}</p>
      <p>
        {desk.sync.latest === null ? null : words.syncLatest(when(desk.sync.latest))} {words.syncFloor(desk.sync.floor)}
      </p>
      {desk.sync.slots.length === 0 ? null : (
        <DeskTable testId="sync-slots" columns={words.slotColumns} rows={desk.sync.slots.map((slot) => [slot.slot, String(slot.rev), kilobytes(slot.size), when(slot.updatedAt)])} />
      )}

      <h2>{words.buyersHeading}</h2>
      <BuyerTable buyers={desk.buyers} />

      <h2>{words.ordersHeading}</h2>
      {desk.orders.length === 0 ? (
        <p>{words.noOrders}</p>
      ) : (
        <DeskTable
          testId="orders"
          columns={words.orderColumns}
          rows={desk.orders.map((order) => [
            <a key="order" className="admin-mono" href={`/order/${order.id}`}>
              {order.id}
            </a>,
            order.kind,
            when(order.paidAt),
            when(order.refundedAt),
          ])}
        />
      )}

      <h2>{words.issuesHeading}</h2>
      <PaymentIssueTable issues={desk.paymentIssues} />

      <h2>{words.freezeHeading}</h2>
      <p data-testid="household-frozen">{desk.frozenAt === null ? words.notFrozen : words.frozen(when(desk.frozenAt))}</p>
      {desk.frozenAt === null ? (
        <BlockReasonWrite write="freeze" target={{ householdId: desk.id }} label={WORDS.deskWrite.freeze} testId="freeze" />
      ) : (
        <DeskWrite write="unfreeze" target={{ householdId: desk.id }} label={WORDS.deskWrite.unfreeze} testId="unfreeze" />
      )}

      <h2>{words.warnHeading}</h2>
      <p data-testid="household-warning">{desk.warnUntil === null ? WORDS.deskWrite.noWarning : WORDS.deskWrite.warning(WORDS.deskWrite.whys[desk.warnWhy ?? ''] ?? '', when(desk.warnUntil), desk.warnUntil.getTime() > now)}</p>
      <WarnWrite target={{ householdId: desk.id }} label={WORDS.deskWrite.warnHousehold} testId="warn" />
      {desk.warnUntil === null ? null : <DeskWrite write="unwarn" target={{ householdId: desk.id }} label={WORDS.deskWrite.unwarn} testId="unwarn" />}

      <h2>{words.timelineHeading}</h2>
      <DeskTable testId="timeline" columns={words.timelineColumns} rows={desk.timeline.map((entry) => [when(entry.at), entry.detail === '' ? words.timeline[entry.what] : `${words.timeline[entry.what]}: ${entry.detail}`])} />

      <h2>{words.eraseHeading}</h2>
      <p>{words.eraseHelp}</p>
      <DeskWrite write="erase" target={{ householdId: desk.id }} label={WORDS.deskWrite.erase} testId="erase" />
    </main>
  );
}
