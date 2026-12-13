import { describe, expect, it } from 'vitest';
import type { BatchExport } from '../src/server/batch-export';
import { batchCardsHtml, batchCsv, codeState } from '../src/server/batch-export';

/** A batch's CSV and cards as text (RELAY step 94d3); the routes, the step-up and the audit are in batches.admin.test.ts. */

const CODE = { index: 1, code: 'ABCDEFGHJKMN', unreadable: null, kind: 'home', uses: 0, maxUses: 1, redeemBy: null, state: 'open' } as const;

describe('a batch’s CSV', () => {
  it('quotes a field with a comma or a quote, and makes a leading formula sign text', () => {
    const exported: BatchExport = { batchId: 'b'.repeat(22), kind: 'home', codes: [{ ...CODE, kind: '=1+1' }, { ...CODE, index: 2, kind: 'a,"b"' }] };
    expect(batchCsv(exported).split('\r\n')).toStrictEqual(['index,code,kind,uses,max_uses,redeem_by,state,unreadable', "1,ABCD-EFGH-JKMN,'=1+1,0,1,,open,", '2,ABCD-EFGH-JKMN,"a,""b""",0,1,,open,', '']);
  });
});

describe('a code’s state', () => {
  it('is closed before used up, used up before past its date, else open', () => {
    const at = new Date(1000);
    expect(codeState({ closedAt: at, uses: 1, maxUses: 1, redeemBy: at }, 2000)).toBe('closed');
    expect(codeState({ closedAt: null, uses: 1, maxUses: 1, redeemBy: at }, 2000)).toBe('used-up');
    expect(codeState({ closedAt: null, uses: 0, maxUses: 1, redeemBy: at }, 1000)).toBe('past-date');
    expect(codeState({ closedAt: null, uses: 0, maxUses: 1, redeemBy: at }, 999)).toBe('open');
  });
});

describe('the cards', () => {
  it('escape what they print and leave out a code that can’t be shown, saying so', () => {
    const exported: BatchExport = { batchId: 'b'.repeat(22), kind: 'home', codes: [{ ...CODE, kind: '<b>' }, { ...CODE, index: 2, code: null, unreadable: 'key-gone' }] };
    const page = batchCardsHtml(exported, 'en', '"x');
    expect(page).toContain('<p class="kind">&lt;b&gt;</p>');
    expect(page).toContain('<style nonce="&quot;x">');
    expect(page.match(/class="card"/g)).toHaveLength(1);
    expect(page).toContain('Some codes can’t be shown');
    expect(batchCardsHtml({ ...exported, codes: [] }, 'ar', 'n')).toContain('لم يعد أي رمز في هذه الدفعة صالحًا للاستخدام.');
  });
});
