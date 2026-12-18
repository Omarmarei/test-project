/**
 * A batch's codes as a CSV and as printable cards (RELAY step 94d3; docs/design/admin-panel.md "### 4.
 * Activation codes"). Both show codes, so both are `write`-policy routes (a fresh step-up) and
 * each export runs inside `audited`: the `start` row first, then one row with how many codes it
 * showed, naming the batch and never a code (review lines 4 and 5). Each seal is opened here with
 * the panel's keys, as a reveal opens one, and a code shows only when it hashes to its row's
 * `codeHash`. The CSV has every code of the batch; the cards only the codes that still redeem.
 */
import type { AdminSealSecret } from '@lablo/crypto';
import { openAdminSeal } from '@lablo/crypto';
import type { MainDb } from '@lablo/web/admin';
import { redeemByDay, voucherHash } from '@lablo/web/admin';
import { audited } from './audit';
import { BATCH_ID } from './desk-writes';
import type { WriteDeps } from './desk-writes';

/** A code's state now: closed, used up, past its redeem-by date, or open (it still redeems). */
export type CodeState = 'open' | 'used-up' | 'closed' | 'past-date';

/** Why a code isn't shown: made before sealing, its key not among the panel's, or a seal that doesn't open to it. */
export type Unreadable = 'not-sealed' | 'key-gone' | 'corrupt';

/** One code of an export: its number, the code (null when unreadable), and its facts. */
export interface ExportedCode {
  readonly index: number;
  readonly code: string | null;
  readonly unreadable: Unreadable | null;
  readonly kind: string;
  readonly uses: number;
  readonly maxUses: number;
  readonly redeemBy: Date | null;
  readonly state: CodeState;
}

/** A batch's export: the batch and its codes by their number (the cards: only the open ones). */
export interface BatchExport {
  readonly batchId: string;
  readonly kind: string;
  readonly codes: readonly ExportedCode[];
}

export type ExportWhat = 'csv' | 'cards';

/** The audit's action for each export (also the route's name for its refusals). */
export const EXPORT_ACTIONS: Readonly<Record<ExportWhat, string>> = { csv: 'batch.csv', cards: 'batch.cards' };

export type ExportAnswer = { readonly ok: true; readonly exported: BatchExport } | { readonly ok: false; readonly reason: 'not-found' | 'no-keys' };

/** A code's state at `now`, as the batch page shows it. */
export function codeState(code: { readonly closedAt: Date | null; readonly uses: number; readonly maxUses: number; readonly redeemBy: Date | null }, now: number): CodeState {
  if (code.closedAt !== null) return 'closed';
  if (code.uses >= code.maxUses) return 'used-up';
  if (code.redeemBy !== null && code.redeemBy.getTime() <= now) return 'past-date';
  return 'open';
}

/** Opens one code's seal with `keys`: the code, or why not. */
function opened(row: { readonly codeHash: string; readonly sealedCode: string | null }, keys: readonly AdminSealSecret[]): { readonly code: string } | { readonly unreadable: Unreadable } {
  if (row.sealedCode === null) return { unreadable: 'not-sealed' };
  const open = openAdminSeal(row.sealedCode, keys);
  if ('refused' in open) return { unreadable: open.refused === 'no-key' ? 'key-gone' : 'corrupt' };
  return voucherHash(open.code) === row.codeHash ? { code: open.code } : { unreadable: 'corrupt' };
}

/**
 * Opens batch `batchId`'s codes for an export, audited as `EXPORT_ACTIONS[what]` with the count it
 * shows (`codes`) and the count it couldn't (`unreadable`). The cards take only the open codes.
 * With no keys set nothing opens, so it answers `no-keys` before the audit, as a reveal does.
 */
export async function exportBatch(deps: WriteDeps, session: { readonly tokenHash: string }, db: MainDb, keys: readonly AdminSealSecret[], batchId: string, what: ExportWhat): Promise<ExportAnswer> {
  if (!BATCH_ID.test(batchId)) return { ok: false, reason: 'not-found' };
  const batch = await db.voucherBatch.findUnique({ where: { id: batchId }, select: { id: true, kind: true } });
  if (batch === null) return { ok: false, reason: 'not-found' };
  if (keys.length === 0) return { ok: false, reason: 'no-keys' };
  const now = deps.now();
  const rows = await db.voucher.findMany({
    where: { batchId },
    orderBy: { index: 'asc' },
    select: { index: true, codeHash: true, sealedCode: true, kind: true, uses: true, maxUses: true, redeemBy: true, closedAt: true },
  });
  const wanted = what === 'cards' ? rows.filter((row) => codeState(row, now) === 'open') : rows;
  return audited<ExportAnswer>(deps.db, { action: EXPORT_ACTIONS[what], target: `batch ${batchId}`, sessionHash: session.tokenHash }, deps.now, () => {
    const codes: ExportedCode[] = wanted.map((row) => {
      const open = opened(row, keys);
      return {
        index: row.index ?? 0,
        code: 'code' in open ? open.code : null,
        unreadable: 'unreadable' in open ? open.unreadable : null,
        kind: row.kind,
        uses: row.uses,
        maxUses: row.maxUses,
        redeemBy: row.redeemBy,
        state: codeState(row, now),
      };
    });
    const shown = codes.filter((code) => code.code !== null).length;
    return Promise.resolve({ outcome: 'ok', after: { codes: shown, unreadable: codes.length - shown }, value: { ok: true, exported: { batchId, kind: batch.kind, codes } } });
  });
}

/** A code in groups of four, as the site prints it. */
export const groupCode = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code;

/** One CSV field: quoted when it holds a comma, a quote or a line break; a leading formula sign is made text. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The CSV's columns. */
export const CSV_COLUMNS = ['index', 'code', 'kind', 'uses', 'max_uses', 'redeem_by', 'state', 'unreadable'] as const;

/** The export as CSV (RFC 4180, CRLF lines): one row per code, the code in groups of four. */
export function batchCsv(exported: BatchExport): string {
  const rows = exported.codes.map((code) =>
    [String(code.index), code.code === null ? '' : groupCode(code.code), code.kind, String(code.uses), String(code.maxUses), code.redeemBy === null ? '' : redeemByDay(code.redeemBy), code.state, code.unreadable ?? '']
      .map(csvCell)
      .join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

/** The languages the cards come in. */
export type CardLanguage = 'en' | 'ar';

/**
 * The cards' words in each language. Two designs: a code with a last day is a free test card and says so
 * beside the day; one without a day may be sold, so it never runs out and says neither. (`›` mirrors itself in Arabic text). */
export const CARD_WORDS: Readonly<Record<CardLanguage, { readonly title: string; readonly kinds: Readonly<Record<string, string>>; readonly code: string; readonly how: string; readonly free: string; readonly until: (day: string) => string; readonly none: string; readonly unreadable: string }>> = {
  en: {
    title: 'Lablo codes',
    kinds: {
      one: 'Lablo One: the full app on 1 TV',
      home: 'Lablo Home: the full app on up to 5 TVs',
      pass: 'A Lablo pass: the full app for a time',
      lock: 'A store review code: it ends this TV’s free trial, to show Lablo’s locked state',
    },
    code: 'Your code',
    how: 'On your TV, open Lablo, then Settings › Licence › Buy a licence › I have a voucher, and type the code.',
    free: 'A free test card, not for sale.',
    until: (day) => `Use it by ${day}.`,
    none: 'No code of this batch still redeems.',
    unreadable: 'Some codes can’t be shown (made before sealing, or their key is gone): they are left out.',
  },
  ar: {
    title: 'رموز Lablo',
    kinds: {
      one: 'Lablo One: التطبيق كاملًا على تلفاز واحد',
      home: 'Lablo Home: التطبيق كاملًا على ما يصل إلى 5 أجهزة تلفاز',
      pass: 'تصريح Lablo: التطبيق كاملًا لمدة محدودة',
      lock: 'رمز لمراجعة المتجر: ينهي الفترة التجريبية المجانية لهذا التلفاز ليعرض حالة القفل في Lablo',
    },
    code: 'رمزك',
    how: 'على التلفاز، افتح Lablo، ثم الإعدادات › الترخيص › شراء ترخيص › لديّ قسيمة، واكتب الرمز.',
    free: 'بطاقة تجربة مجانية، ليست للبيع.',
    until: (day) => `استخدمه حتى ${day}.`,
    none: 'لم يعد أي رمز في هذه الدفعة صالحًا للاستخدام.',
    unreadable: 'بعض الرموز لا يمكن عرضها (صُنعت قبل التشفير أو فُقد مفتاحها)، فلم تُطبع.',
  },
};

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);

/** The cards' print CSS: two cards a row on A4, none split across pages. */
const CARD_CSS = `
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, "Segoe UI", Tahoma, Arial, sans-serif; color: #000; background: #fff; }
h1 { font-size: 14pt; margin: 0 0 6mm; }
.note { font-size: 10pt; margin: 0 0 4mm; }
.cards { display: grid; grid-template-columns: 1fr 1fr; grid-gap: 6mm; }
.card { border: 1px dashed #555; border-radius: 3mm; padding: 6mm; break-inside: avoid; page-break-inside: avoid; }
.kind { font-size: 11pt; font-weight: 600; margin: 0 0 4mm; }
.label { font-size: 9pt; margin: 0; }
.code { font-family: ui-monospace, Consolas, monospace; font-size: 18pt; letter-spacing: 1pt; margin: 1mm 0 4mm; }
.free { font-size: 10pt; font-weight: 600; margin: 0 0 1mm; }
.how, .until { font-size: 9pt; margin: 0 0 2mm; }
.number { font-size: 8pt; color: #555; margin: 3mm 0 0; }
@media screen { body { padding: 12mm; } }
`;

/**
 * The cards page: one card per code that still redeems and opened, in `language` (Arabic right to
 * left; the code, the day and the number stay left to right), with the print CSS. `nonce` is the
 * request's CSP nonce, for the one inline style.
 */
export function batchCardsHtml(exported: BatchExport, language: CardLanguage, nonce: string): string {
  const words = CARD_WORDS[language];
  const ltr = (text: string): string => `<span dir="ltr">${escapeHtml(text)}</span>`;
  const shown = exported.codes.filter((code): code is ExportedCode & { readonly code: string } => code.code !== null);
  const cards = shown.map(
    (code) => `<section class="card" data-testid="card">
<p class="kind">${escapeHtml(words.kinds[code.kind] ?? code.kind)}</p>
<p class="label">${escapeHtml(words.code)}</p>
<p class="code" dir="ltr" data-testid="card-code">${escapeHtml(groupCode(code.code))}</p>
<p class="how">${escapeHtml(words.how)}</p>
${code.redeemBy === null ? '' : `<p class="free" data-testid="card-free">${escapeHtml(words.free)}</p>\n<p class="until">${words.until(ltr(redeemByDay(code.redeemBy)))}</p>`}
<p class="number">${ltr(`#${code.index}`)}</p>
</section>`,
  );
  const missing = exported.codes.length - shown.length;
  return `<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>${escapeHtml(words.title)}</title>
<style nonce="${escapeHtml(nonce)}">${CARD_CSS}</style>
</head>
<body>
<h1>${escapeHtml(words.title)} ${ltr(exported.batchId)}</h1>
${missing === 0 ? '' : `<p class="note">${escapeHtml(words.unreadable)}</p>`}
${shown.length === 0 ? `<p class="note">${escapeHtml(words.none)}</p>` : `<div class="cards">\n${cards.join('\n')}\n</div>`}
</body>
</html>
`;
}

/** What the routes answer an export they can't make. */
const REASON_TEXT: Readonly<Record<'not-found' | 'no-keys', { readonly status: number; readonly text: string }>> = {
  'not-found': { status: 404, text: 'No batch has this id.' },
  'no-keys': { status: 409, text: 'The panel’s seal keys (ADMIN_SEAL_KEYS) aren’t set, so no code can be shown.' },
};

/** The batch id in a route's path: `/batch/<id>/csv` or `/batch/<id>/cards`. */
export function batchIdOf(url: string): string {
  return new URL(url).pathname.split('/')[2] ?? '';
}

/**
 * A route's answer: the CSV as an attachment, or the cards page (`?lang=ar` for Arabic), never
 * cached; or a short text saying why not.
 */
export async function exportResponse(what: ExportWhat, deps: WriteDeps, session: { readonly tokenHash: string }, request: Request, db: MainDb, keys: readonly AdminSealSecret[]): Promise<Response> {
  const batchId = batchIdOf(request.url);
  const answer = await exportBatch(deps, session, db, keys, batchId, what);
  if (!answer.ok) {
    const { status, text } = REASON_TEXT[answer.reason];
    return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (what === 'csv') {
    return new Response(batchCsv(answer.exported), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="lablo-batch-${batchId}.csv"`, 'Cache-Control': 'no-store' },
    });
  }
  const language: CardLanguage = new URL(request.url).searchParams.get('lang') === 'ar' ? 'ar' : 'en';
  const nonce = request.headers.get('x-nonce') ?? '';
  return new Response(batchCardsHtml(answer.exported, language, nonce), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
