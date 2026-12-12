'use server';
/**
 * The panel's server actions (RELAY steps 94a3, 94a4). Every export is a `guardedAction`: the one
 * wrapper checks the Origin, then the session (`session`, `write`), then a fresh step-up (`write`),
 * audits a refusal, and hands the logic in `server/` the process's dependencies and the cookie.
 * `test/guarded-exports.test.ts` fails for an export written any other way, and pins each one's
 * policy. Each action's one argument is whatever a request sends, so it is `unknown`.
 */
import { deskFind, panelMainDb } from '../server/desk';
import { guardedAction } from '../server/guarded';
import { addPasskeyFinish, addPasskeyStart, signOut, signOutEverywhere, stepUpStart, stepUpWithCode, stepUpWithPasskey } from '../server/security';
import { loginStart, loginWithCode, loginWithPasskey, setupFinish, setupStart } from '../server/sign-in';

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

// --- Factor changes: a fresh step-up ----------------------------------------------------------

export const startAddPasskeyAction = guardedAction('write', 'factor.add.start', ({ deps, session }) => addPasskeyStart(deps, session));

export const addPasskeyAction = guardedAction('write', 'factor.add', ({ deps, session }, input) => addPasskeyFinish(deps, session, input));
