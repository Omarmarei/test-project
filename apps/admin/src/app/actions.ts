'use server';
/**
 * The panel's server actions (RELAY steps 94a3, 94a4). Every export is a `guardedAction`: the one
 * wrapper checks the Origin, then the session (`session`, `write`), then a fresh step-up (`write`),
 * audits a refusal, and hands the logic in `server/` the process's dependencies and the cookie.
 * `test/guarded-exports.test.ts` fails for an export written any other way, and pins each one's
 * policy. Each action's one argument is whatever a request sends, so it is `unknown`.
 */
import { deskFind, panelMainDb } from '../server/desk';
import { doWrite, previewWrite } from '../server/desk-writes';
import { emailHeldFor } from '../server/email-held';
import { guardedAction } from '../server/guarded';
import { panelSealKeys, revealCode } from '../server/reveal';
import { addPasskeyFinish, addPasskeyStart, signOut, signOutEverywhere, stepUpStart, stepUpWithCode, stepUpWithPasskey } from '../server/security';
import { loginStart, loginWithCode, loginWithPasskey, setupFinish, setupStart } from '../server/sign-in';
import { closeRed } from '../server/home';
import { closeFlag } from '../server/watch';
import { discardDraft, panelOnVercel, rollbackDraft, saveDraft, startDraft, uploadRelease } from '../server/control';
import { addTakedown, addTakedownEvent } from '../server/takedowns';
import { setSubmission } from '../server/releases';
import { endNotice, setNotice } from '../server/site-notice';
import { setReportSettings } from '../server/settings';

// --- /setup and /login: no session yet --------------------------------------------------------

export const startSetupAction = guardedAction('public', 'setup.start', ({ deps }, token) => setupStart(deps, token));

export const finishSetupAction = guardedAction('public', 'setup', ({ deps, setCookie }, input) => setupFinish(deps, setCookie, input));

export const startPasskeyLoginAction = guardedAction('public', 'login.start', ({ deps }) => loginStart(deps));

export const passkeyLoginAction = guardedAction('public', 'login', ({ deps, setCookie }, response) => loginWithPasskey(deps, setCookie, response));

export const codeLoginAction = guardedAction('public', 'login', ({ deps, setCookie }, input) => loginWithCode(deps, setCookie, input));

// --- The security page: a session -------------------------------------------------------------

export const startStepUpAction = guardedAction('session', 'stepup.start', ({ deps }) => stepUpStart(deps));

export const passkeyStepUpAction = guardedAction('session', 'stepup', ({ deps, session }, response) => stepUpWithPasskey(deps, session, response));

export const codeStepUpAction = guardedAction('session', 'stepup', ({ deps, session }, code) => stepUpWithCode(deps, session, code));

export const signOutAction = guardedAction('session', 'signout', ({ deps, session, clearCookie }) => signOut(deps, session, clearCookie));

export const signOutEverywhereAction = guardedAction('session', 'signout.everywhere', ({ deps, session, clearCookie }) => signOutEverywhere(deps, session, clearCookie));

// --- The desk (step 94b1): a session; the query travels in the body, never in a URL -------------

export const deskSearchAction = guardedAction('session', 'desk.search', (_context, input) => deskFind(panelMainDb(), input));

// --- The desk's writes (step 94b2): a preview with a session, then the write with a fresh step-up ----

export const refundPreviewAction = guardedAction('session', 'licence.refund.preview', (_context, input) => previewWrite('refund', panelMainDb(), input));

export const refundAction = guardedAction('write', 'licence.refund', ({ deps, session }, input) => doWrite('refund', deps, session, panelMainDb(), input));

export const voucherClosePreviewAction = guardedAction('session', 'voucher.close.preview', (_context, input) => previewWrite('voucher', panelMainDb(), input));

export const voucherCloseAction = guardedAction('write', 'voucher.close', ({ deps, session }, input) => doWrite('voucher', deps, session, panelMainDb(), input));

export const voucherStopPreviewAction = guardedAction('session', 'voucher.stop.preview', (_context, input) => previewWrite('voucherStop', panelMainDb(), input));

export const voucherStopAction = guardedAction('write', 'voucher.stop', ({ deps, session }, input) => doWrite('voucherStop', deps, session, panelMainDb(), input));

export const seatRemovePreviewAction = guardedAction('session', 'seat.remove.preview', (_context, input) => previewWrite('seats', panelMainDb(), input));

export const seatRemoveAction = guardedAction('write', 'seat.remove', ({ deps, session }, input) => doWrite('seats', deps, session, panelMainDb(), input));

export const removalsResetPreviewAction = guardedAction('session', 'removals.reset.preview', (_context, input) => previewWrite('removals', panelMainDb(), input));

export const removalsResetAction = guardedAction('write', 'removals.reset', ({ deps, session }, input) => doWrite('removals', deps, session, panelMainDb(), input));

// --- Reissue and the code mail (step 94b3): a reissue's answer carries the new code, shown once ----

export const reissuePreviewAction = guardedAction('session', 'order.reissue.preview', ({ deps }, input) => previewWrite('reissue', panelMainDb(), input, deps.now));

export const reissueAction = guardedAction('write', 'order.reissue', ({ deps, session }, input) => doWrite('reissue', deps, session, panelMainDb(), input));

export const codeMailPreviewAction = guardedAction('session', 'order.code-mail.preview', ({ deps }, input) => previewWrite('resend', panelMainDb(), input, deps.now));

export const codeMailAction = guardedAction('write', 'order.code-mail', ({ deps, session }, input) => doWrite('resend', deps, session, panelMainDb(), input));

// --- Compliance (step 94b4): erase a household, forget an email, and what is held about one -------

export const erasePreviewAction = guardedAction('session', 'household.erase.preview', ({ deps }, input) => previewWrite('erase', panelMainDb(), input, deps.now));

export const eraseAction = guardedAction('write', 'household.erase', ({ deps, session }, input) => doWrite('erase', deps, session, panelMainDb(), input));

export const forgetPreviewAction = guardedAction('session', 'email.forget.preview', ({ deps }, input) => previewWrite('forget', panelMainDb(), input, deps.now));

export const forgetAction = guardedAction('write', 'email.forget', ({ deps, session }, input) => doWrite('forget', deps, session, panelMainDb(), input));

// A reveal of personal data: a fresh step-up, and an audit row by the address's keyed hash.
export const emailHeldAction = guardedAction('write', 'email.held', ({ deps, session }, input) => emailHeldFor(deps, session, panelMainDb(), input));

// --- Block a TV and freeze a household (step 94c3b) ---------------------------------------------

export const blockPreviewAction = guardedAction('session', 'tv.block.preview', (_context, input) => previewWrite('block', panelMainDb(), input));

export const blockAction = guardedAction('write', 'tv.block', ({ deps, session }, input) => doWrite('block', deps, session, panelMainDb(), input));

export const unblockPreviewAction = guardedAction('session', 'tv.unblock.preview', (_context, input) => previewWrite('unblock', panelMainDb(), input));

export const unblockAction = guardedAction('write', 'tv.unblock', ({ deps, session }, input) => doWrite('unblock', deps, session, panelMainDb(), input));

export const freezePreviewAction = guardedAction('session', 'household.freeze.preview', (_context, input) => previewWrite('freeze', panelMainDb(), input));

export const freezeAction = guardedAction('write', 'household.freeze', ({ deps, session }, input) => doWrite('freeze', deps, session, panelMainDb(), input));

export const unfreezePreviewAction = guardedAction('session', 'household.unfreeze.preview', (_context, input) => previewWrite('unfreeze', panelMainDb(), input));

export const unfreezeAction = guardedAction('write', 'household.unfreeze', ({ deps, session }, input) => doWrite('unfreeze', deps, session, panelMainDb(), input));

// A warning on a TV or a household before a licence may end for a breach (terms 20.3, legal Task 13).

export const warnPreviewAction = guardedAction('session', 'warn.set.preview', (_context, input) => previewWrite('warn', panelMainDb(), input));

export const warnAction = guardedAction('write', 'warn.set', ({ deps, session }, input) => doWrite('warn', deps, session, panelMainDb(), input));

export const unwarnPreviewAction = guardedAction('session', 'warn.clear.preview', (_context, input) => previewWrite('unwarn', panelMainDb(), input));

export const unwarnAction = guardedAction('write', 'warn.clear', ({ deps, session }, input) => doWrite('unwarn', deps, session, panelMainDb(), input));

export const licenceMovePreviewAction = guardedAction('session', 'licence.move.preview', (_context, input) => previewWrite('move', panelMainDb(), input));

export const licenceMoveAction = guardedAction('write', 'licence.move', ({ deps, session }, input) => doWrite('move', deps, session, panelMainDb(), input));

// --- Voucher batches (step 94d2): make and close as the desk's writes; showing a code is a reveal --

export const batchMakePreviewAction = guardedAction('session', 'batch.make.preview', ({ deps }, input) => previewWrite('make', panelMainDb(), input, deps.now));

export const batchMakeAction = guardedAction('write', 'batch.make', ({ deps, session }, input) => doWrite('make', deps, session, panelMainDb(), input));

export const batchClosePreviewAction = guardedAction('session', 'batch.close.preview', (_context, input) => previewWrite('batchClose', panelMainDb(), input));

export const batchCloseAction = guardedAction('write', 'batch.close', ({ deps, session }, input) => doWrite('batchClose', deps, session, panelMainDb(), input));

// The seal key's rotation (step 94d3): every code that still redeems, re-sealed with the current key.
export const resealPreviewAction = guardedAction('session', 'seal.rotate.preview', (_context, input) => previewWrite('reseal', panelMainDb(), input));

export const resealAction = guardedAction('write', 'seal.rotate', ({ deps, session }, input) => doWrite('reseal', deps, session, panelMainDb(), input));

// --- The price book (step 94e2): a price, its end, a country's rules, a floor, the copy from the env --

export const priceChangePreviewAction = guardedAction('session', 'price.change.preview', ({ deps }, input) => previewWrite('priceChange', panelMainDb(), input, deps.now));

export const priceChangeAction = guardedAction('write', 'price.change', ({ deps, session }, input) => doWrite('priceChange', deps, session, panelMainDb(), input));

export const priceEndPreviewAction = guardedAction('session', 'price.end.preview', ({ deps }, input) => previewWrite('priceEnd', panelMainDb(), input, deps.now));

export const priceEndAction = guardedAction('write', 'price.end', ({ deps, session }, input) => doWrite('priceEnd', deps, session, panelMainDb(), input));

export const priceCountryPreviewAction = guardedAction('session', 'price.country.preview', ({ deps }, input) => previewWrite('priceCountry', panelMainDb(), input, deps.now));

export const priceCountryAction = guardedAction('write', 'price.country', ({ deps, session }, input) => doWrite('priceCountry', deps, session, panelMainDb(), input));

export const priceFloorPreviewAction = guardedAction('session', 'price.floor.preview', ({ deps }, input) => previewWrite('priceFloor', panelMainDb(), input, deps.now));

export const priceFloorAction = guardedAction('write', 'price.floor', ({ deps, session }, input) => doWrite('priceFloor', deps, session, panelMainDb(), input));

export const priceCopyPreviewAction = guardedAction('session', 'price.copy.preview', ({ deps }, input) => previewWrite('priceCopy', panelMainDb(), input, deps.now));

export const priceCopyAction = guardedAction('write', 'price.copy', ({ deps, session }, input) => doWrite('priceCopy', deps, session, panelMainDb(), input));

// The portal checklist (step 94e3): a task ticked when its price is set in LG's or Samsung's portal.
export const portalDonePreviewAction = guardedAction('session', 'portal.done.preview', ({ deps }, input) => previewWrite('portalDone', panelMainDb(), input, deps.now));

export const portalDoneAction = guardedAction('write', 'portal.done', ({ deps, session }, input) => doWrite('portalDone', deps, session, panelMainDb(), input));

// A reveal of a code: a fresh step-up, and an audit row by the batch and the code's number.
export const voucherRevealAction = guardedAction('write', 'voucher.reveal', ({ deps, session }, input) => revealCode(deps, session, panelMainDb(), panelSealKeys(), input));

// --- The abuse watch (step 94c5): Close writes only the panel's own database ------------------

export const closeWatchAction = guardedAction('write', 'watch.close', ({ deps, session }, input) => closeFlag(deps, session, input));

// The home's red list (step 94f3): Close with a reason, in the panel's own database too.
export const closeRedAction = guardedAction('write', 'red.close', ({ deps, session }, input) => closeRed(deps, session, input));

// --- The control room's draft (step 94g2b): the panel's own database; Start reads the live config --

export const startDraftAction = guardedAction('write', 'control.start', ({ deps, session }) => startDraft(deps, session, panelMainDb(), panelOnVercel()));

export const saveDraftAction = guardedAction('write', 'control.save', ({ deps, session }, input) => saveDraft(deps, session, input));

export const discardDraftAction = guardedAction('write', 'control.discard', ({ deps, session }, input) => discardDraft(deps, session, input));

// The rollback and the upload (step 94g3): a draft from an older release; a signed file stored as a release in the main database.
export const rollbackDraftAction = guardedAction('write', 'control.rollback', ({ deps, session }, input) => rollbackDraft(deps, session, panelMainDb(), panelOnVercel(), input));

export const uploadReleaseAction = guardedAction('write', 'control.upload', ({ deps, session }, input) => uploadRelease(deps, session, panelMainDb(), panelOnVercel(), input));

// The takedown register (step 94g4): a notice recorded in the main database, once its rule is in the draft or the live config.
export const addTakedownAction = guardedAction('write', 'takedown.add', ({ deps, session }, input) => addTakedown(deps, session, panelMainDb(), panelOnVercel(), input));
// What happens to a notice later (legal Task 13): a decision, the hour its block went live, an objection, a lifted block.
export const addTakedownEventAction = guardedAction('write', 'takedown.event', ({ deps, session }, input) => addTakedownEvent(deps, session, panelMainDb(), panelOnVercel(), input));

// The release tracker (step 94h2): a version's store status, in the panel's own database.
export const setReleaseStatusAction = guardedAction('write', 'release.status', ({ deps, session }, input) => setSubmission(deps, session, input));

// The website notice (step 94h3): set and end the banner, in the main database, audited without its text.
export const setNoticeAction = guardedAction('write', 'notice.set', ({ deps, session }, input) => setNotice(deps, session, panelMainDb(), input));

export const endNoticeAction = guardedAction('write', 'notice.end', ({ deps, session }, input) => endNotice(deps, session, panelMainDb(), input));

// The reports' time zone and week start (step 94h5b), in the panel's own database.
export const setReportSettingsAction = guardedAction('write', 'settings.reports', ({ deps, session }, input) => setReportSettings(deps, session, input));

// --- Factor changes: a fresh step-up ----------------------------------------------------------

export const startAddPasskeyAction = guardedAction('write', 'factor.add.start', ({ deps, session }) => addPasskeyStart(deps, session));

export const addPasskeyAction = guardedAction('write', 'factor.add', ({ deps, session }, input) => addPasskeyFinish(deps, session, input));
