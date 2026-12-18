'use client';
/**
 * One desk write on a page (RELAY step 94b2): its button asks for the preview (what would change,
 * counted), then a reason box and "Do it" send those counts back with the reason. The server
 * refuses, writing nothing, when the rows changed in between, and without a step-up from the last
 * 5 minutes (the Security page gives one). The page reloads its data after a write.
 *
 * A reissue's answer carries the new code (step 94b3): it is shown here once, and is gone when the
 * page is left; the audit never holds it.
 *
 * An erase (step 94b4) warns before it of licences not refunded and of a recent payment, and its
 * answer is the receipt; the page isn't reloaded after it (its household is gone).
 *
 * A new batch's answer carries its codes (step 94d2): listed here once, with the batch's link.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  batchCloseAction,
  batchClosePreviewAction,
  batchMakeAction,
  batchMakePreviewAction,
  blockAction,
  blockPreviewAction,
  codeMailAction,
  codeMailPreviewAction,
  eraseAction,
  erasePreviewAction,
  forgetAction,
  forgetPreviewAction,
  freezeAction,
  freezePreviewAction,
  licenceMoveAction,
  licenceMovePreviewAction,
  portalDoneAction,
  portalDonePreviewAction,
  priceChangeAction,
  priceChangePreviewAction,
  priceCopyAction,
  priceCopyPreviewAction,
  priceCountryAction,
  priceCountryPreviewAction,
  priceEndAction,
  priceEndPreviewAction,
  priceFloorAction,
  priceFloorPreviewAction,
  refundAction,
  refundPreviewAction,
  reissueAction,
  reissuePreviewAction,
  removalsResetAction,
  removalsResetPreviewAction,
  resealAction,
  resealPreviewAction,
  seatRemoveAction,
  seatRemovePreviewAction,
  unblockAction,
  unblockPreviewAction,
  unfreezeAction,
  unfreezePreviewAction,
  unwarnAction,
  unwarnPreviewAction,
  voucherCloseAction,
  voucherClosePreviewAction,
  voucherStopAction,
  voucherStopPreviewAction,
  warnAction,
  warnPreviewAction,
} from '../app/actions';
import type { Counts, DeskWrite as WriteName, DoAnswer, PreviewAnswer } from '../server/desk-writes';
import type { Refused } from '../server/refusal';
import { isRefused } from '../server/refusal';
import { WORDS } from './words';

type Call<T> = (input?: unknown) => Promise<T | Refused>;

const CALLS: Readonly<Record<WriteName, { readonly preview: Call<PreviewAnswer>; readonly write: Call<DoAnswer> }>> = {
  refund: { preview: refundPreviewAction, write: refundAction },
  voucher: { preview: voucherClosePreviewAction, write: voucherCloseAction },
  voucherStop: { preview: voucherStopPreviewAction, write: voucherStopAction },
  seats: { preview: seatRemovePreviewAction, write: seatRemoveAction },
  removals: { preview: removalsResetPreviewAction, write: removalsResetAction },
  reissue: { preview: reissuePreviewAction, write: reissueAction },
  resend: { preview: codeMailPreviewAction, write: codeMailAction },
  erase: { preview: erasePreviewAction, write: eraseAction },
  forget: { preview: forgetPreviewAction, write: forgetAction },
  block: { preview: blockPreviewAction, write: blockAction },
  unblock: { preview: unblockPreviewAction, write: unblockAction },
  freeze: { preview: freezePreviewAction, write: freezeAction },
  unfreeze: { preview: unfreezePreviewAction, write: unfreezeAction },
  warn: { preview: warnPreviewAction, write: warnAction },
  unwarn: { preview: unwarnPreviewAction, write: unwarnAction },
  move: { preview: licenceMovePreviewAction, write: licenceMoveAction },
  make: { preview: batchMakePreviewAction, write: batchMakeAction },
  batchClose: { preview: batchClosePreviewAction, write: batchCloseAction },
  reseal: { preview: resealPreviewAction, write: resealAction },
  priceChange: { preview: priceChangePreviewAction, write: priceChangeAction },
  priceEnd: { preview: priceEndPreviewAction, write: priceEndAction },
  priceCountry: { preview: priceCountryPreviewAction, write: priceCountryAction },
  priceFloor: { preview: priceFloorPreviewAction, write: priceFloorAction },
  priceCopy: { preview: priceCopyPreviewAction, write: priceCopyAction },
  portalDone: { preview: portalDonePreviewAction, write: portalDoneAction },
};

const words = WORDS.deskWrite;

/** What each refusal says. */
const REASONS: Readonly<Record<Exclude<DoAnswer, { readonly ok: true }>['reason'], string>> = {
  'bad-input': words.failed,
  'not-found': words.notFound,
  'no-reason': words.noReason,
  changed: words.changed,
  'mail-failed': words.mailRefused,
  refunded: words.refunded,
  unpaid: words.unpaid,
  used: words.used,
  'no-buyer': words.noBuyer,
  'no-seal': words.noSeal,
  'no-mail': words.noMail,
  'no-blobs': words.noBlobs,
  'blob-failed': words.blobFailed,
  frozen: words.frozen,
  already: words.already,
  'past-date': words.pastDate,
  'no-keys': words.noKeys,
  'no-current': words.noCurrent,
  overlap: words.overlap,
  'under-floor': words.underFloor,
  'two-currencies': words.twoCurrencies,
  'no-base': words.noBase,
  'floor-low': words.floorLow,
  'floor-high': words.floorHigh,
  'no-lg': words.noLg,
  'no-rate': words.noRate,
  'no-target': words.noTarget,
  'no-licence': words.noLicence,
  stopped: words.stopped,
};

/** A code as the site prints it: groups of four. */
const grouped = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code;

export function DeskWrite({ write, target, label, testId }: { readonly write: WriteName; readonly target: Readonly<Record<string, string | boolean | null>>; readonly label: string; readonly testId: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ readonly counts: Counts; readonly alone: readonly string[]; readonly notes: Counts } | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [made, setMade] = useState<{ readonly batchId: string; readonly codes: readonly string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const countsText = (counts: Counts, done: boolean): string => (Object.values(counts).some((n) => n > 0) ? words.counts(counts, done, write) : words.nothing);

  async function ask(): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await CALLS[write].preview({ target });
      if (isRefused(answer)) setNote(words.failed);
      else if (!answer.ok) setNote(REASONS[answer.reason]);
      else setPreview({ counts: answer.counts, alone: answer.alone, notes: answer.notes ?? {} });
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  async function run(counts: Counts): Promise<void> {
    setBusy(true);
    setNote('');
    try {
      const answer = await CALLS[write].write({ target, counts, reason });
      if (isRefused(answer)) {
        setNote(answer.refused === 'stepup' ? words.stepUp : words.failed);
      } else if (!answer.ok) {
        if (answer.reason !== 'no-reason') setPreview(null);
        setNote(REASONS[answer.reason]);
      } else {
        setPreview(null);
        setReason('');
        const mailed = answer.mail === 'sent' ? ` ${words.mailSent}` : answer.mail === 'failed' ? ` ${words.mailFailed}` : '';
        const receipt = answer.at === undefined ? '' : ` ${words.receipt(answer.at)}`;
        setNote(`${countsText(answer.counts, true)}${answer.alone.length === 0 ? '' : ` ${words.alone(answer.alone)}`}${mailed}${receipt}`);
        setCode(answer.code ?? null);
        setMade(answer.batchId === undefined || answer.codes === undefined ? null : { batchId: answer.batchId, codes: answer.codes });
        // An erased household's page has nothing left to show: the receipt stays instead.
        if (write !== 'erase') router.refresh();
      }
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-write" data-testid={testId}>
      {preview === null ? (
        <button className="admin-button" type="button" disabled={busy} onClick={() => void ask()}>
          {label}
        </button>
      ) : (
        <div className="admin-form">
          <p data-testid={`${testId}-counts`}>{countsText(preview.counts, false)}</p>
          {preview.alone.length === 0 ? null : <p data-testid={`${testId}-alone`}>{words.alone(preview.alone)}</p>}
          {words.notes(preview.notes).map((line) => (
            <p key={line} className="admin-warning" data-testid={`${testId}-note`}>
              {line}
            </p>
          ))}
          <label className="admin-field">
            {words.reason}
            <textarea value={reason} maxLength={500} rows={2} onChange={(event) => setReason(event.target.value)} />
          </label>
          <div className="admin-actions">
            <button className="admin-button" type="button" disabled={busy} onClick={() => void run(preview.counts)}>
              {words.confirm}
            </button>
            <button className="admin-button" type="button" disabled={busy} onClick={() => setPreview(null)}>
              {words.cancel}
            </button>
          </div>
        </div>
      )}
      {note === '' ? null : (
        <p className="admin-status" role="status">
          {note} {note === words.stepUp ? <a href="/security">{WORDS.security.heading}</a> : null}
        </p>
      )}
      {code === null ? null : (
        <p className="admin-status">
          {words.newCode} <code data-testid={`${testId}-code`}>{grouped(code)}</code>
        </p>
      )}
      {made === null ? null : (
        <div className="admin-status">
          <p>{words.newCodes}</p>
          <ol data-testid={`${testId}-codes`}>
            {made.codes.map((one) => (
              <li key={one}>
                <code>{grouped(one)}</code>
              </li>
            ))}
          </ol>
          <p>
            <a href={`/batch/${made.batchId}`} data-testid={`${testId}-batch`}>
              {words.toNewBatch}
            </a>
          </p>
        </div>
      )}
    </div>
  );
}
