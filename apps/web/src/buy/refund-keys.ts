/**
 * The catalogs' sentence for each refund line (`@lablo/protocol/refunds`), on the buy page and in
 * the code mail. Each key in full, so the catalogs' own tests find it.
 */
import type { RefundLine, WarrantyLine } from '@lablo/protocol/refunds';
import type { MessageKey } from '../phone/catalog';

/** The warranty the law gives where the buyer is (`warrantyLine`), in the box before the buttons. */
export const WARRANTY_KEYS: Readonly<Record<WarrantyLine, MessageKey>> = {
  SA: 'buy.boxWarrantySA',
};

export const REFUND_KEYS: Readonly<Record<RefundLine, MessageKey>> = {
  EG: 'buy.refundEgypt',
  QA: 'buy.refundQatar',
  SA: 'buy.refundSaudiArabia',
  none: 'buy.refundNone',
  unknown: 'buy.refundUnknown',
};
