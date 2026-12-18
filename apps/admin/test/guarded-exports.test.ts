import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every way into the panel goes through the one wrapper (RELAY step 94a4; `src/server/guard.ts`):
 *
 * - each export of a `'use server'` file is `export const <name> = guardedAction('<policy>', …)`,
 *   and its policy is the one pinned below (a write can't quietly become a session action);
 * - each HTTP method a `route.ts` exports is `export const <METHOD> = guardedRoute(…)`;
 * - a `'use server'` directive anywhere but a file's first line (an inline action) is refused;
 * - each page but /login and /setup asks for `requirePageSession()`.
 */

const APP = join(import.meta.dirname, '..', 'src', 'app');
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
/** Pages open without a session: /login and /setup (which the setup token guards). */
const PUBLIC_PAGES = ['login/page.tsx', 'setup/page.tsx'];

/** Each action and its policy. A new action is added here on purpose, with its policy. */
const POLICIES: Readonly<Record<string, 'public' | 'session' | 'write'>> = {
  startSetupAction: 'public',
  finishSetupAction: 'public',
  startPasskeyLoginAction: 'public',
  passkeyLoginAction: 'public',
  codeLoginAction: 'public',
  startStepUpAction: 'session',
  passkeyStepUpAction: 'session',
  codeStepUpAction: 'session',
  signOutAction: 'session',
  signOutEverywhereAction: 'session',
  deskSearchAction: 'session',
  // The desk's writes (step 94b2): each preview needs a session, each write a fresh step-up.
  refundPreviewAction: 'session',
  refundAction: 'write',
  voucherClosePreviewAction: 'session',
  voucherCloseAction: 'write',
  // Terms 9.3 (legal Task 13): a seller's code stopped, its licences ending 30 days after their TVs are told.
  voucherStopPreviewAction: 'session',
  voucherStopAction: 'write',
  seatRemovePreviewAction: 'session',
  seatRemoveAction: 'write',
  removalsResetPreviewAction: 'session',
  removalsResetAction: 'write',
  // Reissue (a reveal: its answer carries the new code) and the code mail (step 94b3).
  reissuePreviewAction: 'session',
  reissueAction: 'write',
  codeMailPreviewAction: 'session',
  codeMailAction: 'write',
  // Compliance (step 94b4): erase and forget as the desk's writes; what is held is a reveal.
  erasePreviewAction: 'session',
  eraseAction: 'write',
  forgetPreviewAction: 'session',
  forgetAction: 'write',
  emailHeldAction: 'write',
  // Block a TV and freeze a household (step 94c3b).
  blockPreviewAction: 'session',
  blockAction: 'write',
  unblockPreviewAction: 'session',
  unblockAction: 'write',
  freezePreviewAction: 'session',
  freezeAction: 'write',
  unfreezePreviewAction: 'session',
  unfreezeAction: 'write',
  // Terms 20.3 (legal Task 13): a warning on a TV or a household, and its end.
  warnPreviewAction: 'session',
  warnAction: 'write',
  unwarnPreviewAction: 'session',
  unwarnAction: 'write',
  licenceMovePreviewAction: 'session',
  licenceMoveAction: 'write',
  // Voucher batches (step 94d2): make and close as the desk's writes; showing a code is a reveal.
  batchMakePreviewAction: 'session',
  batchMakeAction: 'write',
  batchClosePreviewAction: 'session',
  batchCloseAction: 'write',
  voucherRevealAction: 'write',
  resealPreviewAction: 'session',
  resealAction: 'write',
  // The price book (step 94e2): each preview needs a session, each write a fresh step-up.
  priceChangePreviewAction: 'session',
  priceChangeAction: 'write',
  priceEndPreviewAction: 'session',
  priceEndAction: 'write',
  priceCountryPreviewAction: 'session',
  priceCountryAction: 'write',
  priceFloorPreviewAction: 'session',
  priceFloorAction: 'write',
  priceCopyPreviewAction: 'session',
  priceCopyAction: 'write',
  // The portal checklist (step 94e3): the preview needs a session, the tick a fresh step-up.
  portalDonePreviewAction: 'session',
  portalDoneAction: 'write',
  // The abuse watch's Close (step 94c5): a write to the panel's own database, audited.
  closeWatchAction: 'write',
  // The home's red list (step 94f3): Close with a reason, audited.
  closeRedAction: 'write',
  // The control room's draft (step 94g2b): start, save and discard, each a fresh step-up, audited.
  startDraftAction: 'write',
  saveDraftAction: 'write',
  discardDraftAction: 'write',
  // Step 94g3: a rollback's draft and the signed file's upload (the one write that reaches the TVs).
  rollbackDraftAction: 'write',
  uploadReleaseAction: 'write',
  // Step 94g4: a takedown recorded in the main database, audited.
  addTakedownAction: 'write',
  // Legal Task 13: what happens to a notice later (a decision, live, an objection, a lift), audited.
  addTakedownEventAction: 'write',
  // Step 94h2: a version's store status, in the panel's own database, audited.
  setReleaseStatusAction: 'write',
  // Step 94h3: the website notice set and ended, in the main database, audited without its text.
  setNoticeAction: 'write',
  endNoticeAction: 'write',
  // Step 94h5b: the reports' time zone and week start, in the panel's own database, audited.
  setReportSettingsAction: 'write',
  startAddPasskeyAction: 'write',
  addPasskeyAction: 'write',
};

/** A file's statements that start with `export`, one line each (the code's style: no line breaks before `=`). */
function exportsOf(source: string): string[] {
  return source.split('\n').filter((line) => /^\s*export\b/.test(line));
}

const DIRECTIVE = /^\s*(['"])use server\1;?\s*$/m;

/** Whether the file's first statement is `'use server'` (comments and blank lines may come before it). */
function isServerFile(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return /^\s*(['"])use server\1/.test(code);
}

/** What in a `'use server'` file skips the wrapper; and each guarded action's policy. */
function scanServerFile(source: string): { unguarded: string[]; policies: Record<string, string> } {
  const unguarded: string[] = [];
  const policies: Record<string, string> = {};
  for (const line of exportsOf(source)) {
    const guarded = /^export const (\w+) = guardedAction\('(public|session|write)', '[\w.-]+', /.exec(line);
    if (guarded === null) unguarded.push(line.trim());
    else policies[guarded[1] ?? ''] = guarded[2] ?? '';
  }
  return { unguarded, policies };
}

/** What in a `route.ts` skips the wrapper: a handler written as a function, or a method not wrapped. */
function scanRouteFile(source: string): string[] {
  const unguarded: string[] = [];
  for (const line of exportsOf(source)) {
    const named = /^export (?:async\s+)?(?:function|const|let|var)\s+(\w+)/.exec(line)?.[1];
    const wrapped = /^export const (\w+) = guardedRoute\('(public|session|write)', '[\w.-]+', /.test(line);
    if (named === undefined || /^export\s*(\{|\*|default)/.test(line)) unguarded.push(line.trim());
    else if (METHODS.includes(named) && !wrapped) unguarded.push(line.trim());
  }
  return unguarded;
}

/** An inline `'use server'` (inside a function) in a file that isn't a `'use server'` file, or a second one in one that is. */
function inlineDirectives(source: string): number {
  const all = source.split('\n').filter((line) => DIRECTIVE.test(line)).length;
  return isServerFile(source) ? all - 1 : all;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)]));
}

const SOURCES = filesUnder(join(import.meta.dirname, '..', 'src'))
  .filter((file) => /\.tsx?$/.test(file) && !file.includes(`${join('src', 'generated')}`))
  .map((file) => ({ file, rel: relative(APP, file).replace(/\\/g, '/'), source: readFileSync(file, 'utf8') }));

describe('the scan itself (each rule can fail)', () => {
  it('passes guarded actions and refuses every other export in a server file', () => {
    const good = "'use server';\nexport const a = guardedAction('write', 'factor.add', ({ deps }) => go(deps));\n";
    expect(scanServerFile(good)).toStrictEqual({ unguarded: [], policies: { a: 'write' } });
    for (const bad of [
      'export async function b(input: unknown) { return go(input); }',
      'export const c = async () => go();',
      "export const d = guardedRoute('public', 'x', h);",
      'export default async function e() {}',
      'export { f };',
      "export const g = guardedAction(policy, 'x', h);",
    ]) {
      expect(scanServerFile(`'use server';\n${bad}\n`).unguarded, bad).toStrictEqual([bad]);
    }
  });

  it('refuses a route handler written as a function or not wrapped, and passes segment settings', () => {
    expect(scanRouteFile("export const GET = guardedRoute('session', 'thing.read', h);\nexport const dynamic = 'force-dynamic';\n")).toStrictEqual([]);
    for (const bad of ['export async function POST(request: Request) {}', 'export function GET() {}', 'export const DELETE = handler;', 'export { GET } from "./x";']) {
      expect(scanRouteFile(bad), bad).toStrictEqual([bad]);
    }
  });

  it('finds an inline action', () => {
    expect(inlineDirectives("export default function Page() {\n  async function act() {\n    'use server';\n  }\n}\n")).toBe(1);
    expect(inlineDirectives("/** doc */\n'use server';\nexport const a = 1;\n")).toBe(0);
    expect(inlineDirectives("'use server';\nasync function x() {\n  \"use server\";\n}\n")).toBe(1);
  });
});

describe('the panel’s code', () => {
  it('has server actions, and each one is guarded with its pinned policy', () => {
    const servers = SOURCES.filter((s) => isServerFile(s.source));
    expect(servers.map((s) => s.rel)).toStrictEqual(['actions.ts']);
    const policies: Record<string, string> = {};
    for (const { rel, source } of servers) {
      const scanned = scanServerFile(source);
      expect(scanned.unguarded, rel).toStrictEqual([]);
      Object.assign(policies, scanned.policies);
    }
    expect(policies).toStrictEqual(POLICIES);
  });

  it('guards every route handler', () => {
    for (const { rel, source } of SOURCES.filter((s) => /(^|\/)route\.ts$/.test(s.rel))) expect(scanRouteFile(source), rel).toStrictEqual([]);
  });

  it('has no inline server action', () => {
    for (const { rel, source } of SOURCES) expect(inlineDirectives(source), rel).toBe(0);
  });

  it('asks every page but /login and /setup for a session', () => {
    const pages = SOURCES.filter((s) => /(^|\/)page\.tsx$/.test(s.rel)).map((s) => s.rel);
    // The desk's pages (steps 94b1, 94b3) are on the list by name, so a move or a rename can't drop one from the check.
    for (const page of ['page.tsx', 'security/page.tsx', 'household/[id]/page.tsx', 'tv/[tvIdHash]/page.tsx', 'order/[id]/page.tsx', 'report/[code]/page.tsx', 'email/page.tsx', 'watch/page.tsx', 'prices/page.tsx', 'portal/page.tsx', 'sales/page.tsx', 'licences/page.tsx', 'app-health/page.tsx', 'retention/page.tsx', 'vat/page.tsx', 'control/page.tsx', 'takedowns/page.tsx', 'releases/page.tsx', 'notice/page.tsx', 'links/page.tsx', 'settings/page.tsx', ...PUBLIC_PAGES]) expect(pages).toContain(page);
    for (const { rel, source } of SOURCES.filter((s) => pages.includes(s.rel))) {
      if (PUBLIC_PAGES.includes(rel)) continue;
      // The page's first statement asks for the session, before it reads anything.
      expect(source, rel).toMatch(/\) \{\n\s+(?:const \w+ = )?await requirePageSession\(\);\n/);
    }
  });
});
