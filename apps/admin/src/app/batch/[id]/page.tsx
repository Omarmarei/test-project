import type { BatchCode } from '@lablo/web/admin';
import { batchCodes, batchDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { panelMainDb } from '../../../server/desk';
import { BATCH_ID } from '../../../server/desk-writes';
import { requirePageSession } from '../../../server/guarded';
import { DeskTable, Mono, tvIdOf } from '../../../ui/DeskParts';
import { DeskWrite } from '../../../ui/DeskWrite';
import { when } from '../../../ui/format';
import { RevealCode } from '../../../ui/RevealCode';
import { WORDS } from '../../../ui/words';

const words = WORDS.batch;

/** A code's state now: closed, used up, past its date, or open. */
function stateOf(code: BatchCode, now: number): string {
  if (code.closedAt !== null) return words.closed(when(code.closedAt));
  if (code.uses >= code.maxUses) return words.usedUp;
  if (code.redeemBy !== null && code.redeemBy.getTime() <= now) return words.pastDate;
  return words.open;
}

/** Each licence the code gave: when, its household or TV linked, and whether it was refunded. */
function redeemsOf(code: BatchCode): ReactNode {
  if (code.redeems.length === 0) return WORDS.desk.dash;
  return (
    <ul className="admin-list">
      {code.redeems.map((redeem) => (
        <li key={String(redeem.licenceId)}>
          {words.redeem(when(redeem.at))}{' '}
          {redeem.householdId !== null ? (
            <a href={`/household/${redeem.householdId}`}>{WORDS.household.ownerHousehold}</a>
          ) : redeem.tvIdHash !== null ? (
            <a href={`/tv/${redeem.tvIdHash}`}>{WORDS.household.ownerTv(tvIdOf(redeem.tvIdHash))}</a>
          ) : null}
          {redeem.refundedAt === null ? null : ` (${words.refunded})`}
        </li>
      ))}
    </ul>
  );
}

/** The code's rows: its number (or its hash with no batch), uses, redeems, state, its reveal and its close. */
function codeRows(codes: readonly BatchCode[], batchId: string | null, now: number): ReactNode[][] {
  return codes.map((code) => [
    code.index === null ? <Mono key="hash">{code.codeHash}</Mono> : `#${code.index}`,
    `${code.uses} / ${code.maxUses}`,
    redeemsOf(code),
    when(code.lastUsedAt),
    String(code.failedTries),
    stateOf(code, now),
    batchId === null || code.index === null || !code.sealed ? words.notSealed : <RevealCode key="reveal" batchId={batchId} index={code.index} />,
    code.uses >= code.maxUses ? WORDS.desk.dash : <DeskWrite key="close" write="voucher" target={{ by: 'voucher', codeHash: code.codeHash }} label={words.closeCode} testId={`close-code-${code.index ?? code.codeHash}`} />,
    // Terms 9.3: only a code that gave something has licences to stop.
    code.uses === 0 ? WORDS.desk.dash : <DeskWrite key="stop" write="voucherStop" target={{ by: 'voucher', codeHash: code.codeHash }} label={words.stopCode} testId={`stop-code-${code.index ?? code.codeHash}`} />,
  ]);
}

/**
 * A voucher batch (RELAY step 94d2): its facts, its counts, and each code by its number with its
 * uses, the licences it gave (when, which household or TV) and its state. A code is shown only by
 * "Show the code" (a step-up and an audit row); a code or the batch is closed by a desk write.
 * `/batch/none` lists the codes with no batch, by their hash only.
 */
export default async function BatchPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  const db = panelMainDb();
  const now = Date.now();
  if (id === 'none') {
    const codes = await batchCodes(db, null);
    return (
      <main className="admin-main">
        <h1>{words.noBatchHeading}</h1>
        <p>
          <a href="/batches">{words.back}</a>
        </p>
        <p>{WORDS.batches.noBatchHelp}</p>
        {codes.length === 0 ? <p>{words.noCodes}</p> : <DeskTable testId="batch-codes" columns={[words.hashColumn, ...words.columns.slice(1)]} rows={codeRows(codes, null, now)} />}
      </main>
    );
  }
  const batch = BATCH_ID.test(id) ? await batchDesk(db, id) : null;
  if (batch === null) notFound();
  const codes = await batchCodes(db, batch.id);
  const { counts } = batch;
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <Mono>{batch.id}</Mono>
      </p>
      <p>
        <a href="/batches">{words.back}</a>
      </p>
      <DeskTable
        testId="batch-facts"
        columns={words.facts}
        rows={[[batch.name, batch.kind, String(batch.count), String(batch.maxUses), batch.purpose ?? WORDS.desk.dash, when(batch.redeemBy), when(batch.createdAt), when(batch.closedAt)]]}
      />
      {batch.notes === null ? null : <p>{words.notes(batch.notes)}</p>}
      <h2>{words.countsHeading}</h2>
      <DeskTable testId="batch-counts" columns={words.counts} rows={[[String(counts.unused), String(counts.redeemed), String(counts.closed), String(counts.refunded), String(counts.failedTries)]]} />
      {batch.closedAt === null ? <DeskWrite write="batchClose" target={{ batchId: batch.id }} label={words.close} testId="close-batch" /> : null}
      <h2>{words.exportHeading}</h2>
      <p>{words.exportHelp}</p>
      <ul className="admin-list">
        <li>
          <a href={`/batch/${batch.id}/csv`} data-testid="batch-csv" download>
            {words.csv}
          </a>
        </li>
        <li>
          <a href={`/batch/${batch.id}/cards`} data-testid="batch-cards-en" target="_blank" rel="noopener">
            {words.cardsEn}
          </a>
        </li>
        <li>
          <a href={`/batch/${batch.id}/cards?lang=ar`} data-testid="batch-cards-ar" target="_blank" rel="noopener">
            {words.cardsAr}
          </a>
        </li>
      </ul>
      <h2>{words.codesHeading}</h2>
      <p>{words.codesHelp}</p>
      {codes.length === 0 ? <p>{words.noCodes}</p> : <DeskTable testId="batch-codes" columns={words.columns} rows={codeRows(codes, batch.id, now)} />}
    </main>
  );
}
