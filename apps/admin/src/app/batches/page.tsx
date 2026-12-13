import { BATCH_MAX, BATCH_USES_MAX, batchList } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { BATCH_TEXT_MAX, REVIEWER_KIT } from '../../server/desk-writes';
import { requirePageSession } from '../../server/guarded';
import { BatchMake } from '../../ui/BatchMake';
import { DeskTable } from '../../ui/DeskParts';
import { DeskWrite } from '../../ui/DeskWrite';
import { when } from '../../ui/format';
import { WORDS } from '../../ui/words';

const words = WORDS.batches;

/**
 * Activation codes (RELAY step 94d2; docs/design/admin-panel.md "### 4. Activation codes"): the
 * batches newest first, each linked to its page, the codes with no batch, the form that makes a
 * batch and the store reviewer kit (step 94d3: a lock batch and a Home batch, one code each). A page only reads: the make is a desk write with a step-up.
 */
export default async function BatchesPage() {
  await requirePageSession();
  const { batches, noBatch } = await batchList(panelMainDb());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <h2>{words.makeHeading}</h2>
      <BatchMake countMax={BATCH_MAX} usesMax={BATCH_USES_MAX} textMax={BATCH_TEXT_MAX} />
      <h2>{words.kitHeading}</h2>
      <p>{words.kitHelp}</p>
      <DeskWrite write="make" target={REVIEWER_KIT.lock} label={words.kitLock} testId="kit-lock" />
      <DeskWrite write="make" target={REVIEWER_KIT.home} label={words.kitHome} testId="kit-home" />
      <h2>{words.sealHeading}</h2>
      <p>{words.sealHelp}</p>
      <DeskWrite write="reseal" target={{}} label={words.reseal} testId="reseal" />
      <h2>{words.listHeading}</h2>
      {batches.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable
          testId="batches"
          columns={words.columns}
          rows={batches.map((batch) => [
            <a key="name" href={`/batch/${batch.id}`}>
              {batch.name}
            </a>,
            batch.kind,
            String(batch.count),
            String(batch.maxUses),
            String(batch.redeemed),
            batch.purpose ?? WORDS.desk.dash,
            when(batch.redeemBy),
            when(batch.createdAt),
            when(batch.closedAt),
          ])}
        />
      )}
      <p>
        <a href="/batch/none" data-testid="no-batch">
          {words.noBatch(noBatch)}
        </a>
      </p>
      <p>{words.noBatchHelp}</p>
    </main>
  );
}
