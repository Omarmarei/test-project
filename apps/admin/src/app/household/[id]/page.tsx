import { householdDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import { DESK_KEY, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { BuyerTable, DeskTable, LicenceTable, Mono, codeText, licenceText, yesNo } from '../../../ui/DeskParts';
import { kilobytes, when } from '../../../ui/format';
import { WORDS } from '../../../ui/words';

/**
 * A household on the desk (RELAY step 94b1; docs/design/admin-panel.md "### 2. Find and support
 * desk"): its TVs, its licences and what counts now, its removals, its sync use, its buyer emails
 * and a timeline. Read-only. What no column records yet (the app's version, countries, VPN signs:
 * steps 94c and 94f) says so; nothing is made up.
 */
export default async function HouseholdPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  const desk = DESK_KEY.test(id) ? await householdDesk(panelMainDb(), id, Date.now()) : null;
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
          ])}
        />
      )}

      <h2>{words.codeHeading}</h2>
      <p data-testid="code-holds">{codeText(desk.code)}</p>

      <h2>{words.licencesHeading}</h2>
      <LicenceTable licences={desk.licences} />

      <h2>{words.removalsHeading}</h2>
      <p data-testid="removals">{words.removals(desk.removals.counted.length, desk.removals.kept)}</p>
      <p>{desk.removals.until === null ? words.removalsOpen : words.removalsUntil(when(desk.removals.until))}</p>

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

      <h2>{words.notYetHeading}</h2>
      <ul data-testid="not-recorded">
        {words.notYet.map((what) => (
          <li key={what}>
            {what}: {WORDS.desk.notRecorded}
          </li>
        ))}
      </ul>

      <h2>{words.timelineHeading}</h2>
      <DeskTable testId="timeline" columns={words.timelineColumns} rows={desk.timeline.map((entry) => [when(entry.at), entry.detail === '' ? words.timeline[entry.what] : `${words.timeline[entry.what]}: ${entry.detail}`])} />
    </main>
  );
}
