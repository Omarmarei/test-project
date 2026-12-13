import { orderDesk } from '@lablo/web/admin';
import { notFound } from 'next/navigation';
import { DESK_ORDER_ID, panelMainDb } from '../../../server/desk';
import { requirePageSession } from '../../../server/guarded';
import { BuyerTable, DeskTable, LicenceTable, Mono, paidCells } from '../../../ui/DeskParts';
import { DeskWrite } from '../../../ui/DeskWrite';
import { when } from '../../../ui/format';
import { WORDS } from '../../../ui/words';

/**
 * A website order on the desk (RELAY step 94b1): the order, its code's voucher uses, the licences
 * its code gave, and its buyer row's mail state. Never the code: the read holds only its hash, and
 * whether a sealed code waits for the mail. Its code is taken back by its hash (step 94b2), and
 * replaced or its code mail sent now (step 94b3; a reissue shows the new code once).
 */
export default async function OrderPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  const desk = DESK_ORDER_ID.test(id) ? await orderDesk(panelMainDb(), id) : null;
  if (desk === null) notFound();
  return (
    <main className="admin-main">
      <h1>{WORDS.order.heading}</h1>
      <p>
        <Mono>{desk.id}</Mono>
      </p>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <DeskTable testId="order-facts" columns={WORDS.order.facts} rows={[[desk.kind, when(desk.createdAt), when(desk.paidAt), when(desk.refundedAt), desk.lockedTo ?? WORDS.desk.dash, ...paidCells(desk.paid)]]} />
      <h2>{WORDS.order.voucherHeading}</h2>
      <p data-testid="order-voucher">{desk.voucher === null ? WORDS.order.noVoucher : WORDS.order.voucher(desk.voucher.kind, desk.voucher.uses, desk.voucher.maxUses)}</p>
      {desk.voucher === null ? null : <DeskWrite write="voucher" target={{ by: 'voucher', codeHash: desk.codeHash }} label={WORDS.deskWrite.voucher} testId="close-voucher" />}
      {/* A paid order's code can be replaced while no TV used it (step 94b3); the preview says when it can't. */}
      {desk.paidAt === null || desk.refundedAt !== null ? null : <DeskWrite write="reissue" target={{ orderId: desk.id, mail: false }} label={WORDS.deskWrite.reissue} testId="reissue" />}
      {desk.paidAt === null || desk.refundedAt !== null || desk.buyer === null ? null : (
        <DeskWrite write="reissue" target={{ orderId: desk.id, mail: true }} label={WORDS.deskWrite.reissueMail} testId="reissue-mail" />
      )}
      <h2>{WORDS.household.licencesHeading}</h2>
      <LicenceTable licences={desk.licences} />
      <h2>{WORDS.order.buyerHeading}</h2>
      {desk.buyer === null ? <p>{WORDS.order.noBuyer}</p> : <BuyerTable buyers={[desk.buyer]} />}
      {desk.buyer === null ? null : <DeskWrite write="resend" target={{ orderId: desk.id }} label={WORDS.deskWrite.resend} testId="code-mail" />}
    </main>
  );
}
