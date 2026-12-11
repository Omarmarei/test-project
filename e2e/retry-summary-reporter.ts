/**
 * The tests that passed only on their retry, in the CI job's summary (RELAY step 95b; Omar's
 * decision 3 of 2026-12-11). CI retries a failed e2e test once (both Playwright configs'
 * `retries`); a test that passes on the retry no longer turns the run red, so this report is what
 * keeps it from going unseen: each becomes a RELAY item to fix, and the same test flaky twice is
 * fixed before the next feature PR. Nothing is written when every test passed at once, or outside
 * a GitHub Actions job (no `GITHUB_STEP_SUMMARY`). Local runs keep zero retries.
 */
import { appendFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/** The summary's Markdown for these tests (one line each), or nothing when there are none. */
export function retrySummary(tests: readonly string[]): string {
  if (tests.length === 0) return '';
  const lines = [
    `### e2e: ${tests.length} passed only on the retry`,
    '',
    'Each is a RELAY item to fix (decision 3, step 95b); the same test flaky twice is fixed before the next feature PR.',
    '',
    ...tests.map((test) => `- ${test}`),
  ];
  return `${lines.join('\n')}\n\n`;
}

export default class RetrySummaryReporter implements Reporter {
  private readonly flaky: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    // A retry's pass (`test.outcome()` is then 'flaky'); a failed retry fails the run as before.
    if (result.status !== 'passed' || result.retry === 0) return;
    const where = `${relative(process.cwd(), test.location.file).replaceAll('\\', '/')}:${test.location.line}`;
    this.flaky.push(`\`${where}\` ${test.titlePath().filter((part) => part !== '').join(' › ')}`);
  }

  onEnd(): void {
    const text = retrySummary(this.flaky);
    const file = process.env.GITHUB_STEP_SUMMARY;
    if (text !== '' && file !== undefined && file !== '') appendFileSync(file, text);
  }

  printsToStdio(): boolean {
    return false;
  }
}
