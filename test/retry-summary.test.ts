// The e2e's retry report (RELAY step 95b): a test that passed only on CI's one retry goes into the
// job's summary; a first-try pass or a failed retry doesn't, and nothing is written without one.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RetrySummaryReporter, { retrySummary } from '../e2e/retry-summary-reporter';

const root = join(import.meta.dirname, '..');
const test = (title: string, line: number) =>
  ({ location: { file: join(root, 'e2e', 'home.spec.ts'), line, column: 1 }, titlePath: () => ['', 'chromium', 'e2e/home.spec.ts', 'Home', title] }) as unknown as TestCase;
const result = (status: TestResult['status'], retry: number) => ({ status, retry }) as TestResult;

describe('the retry report (step 95b)', () => {
  let dir = '';
  let summary = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'retry-summary-'));
    summary = join(dir, 'summary.md');
    writeFileSync(summary, '');
    vi.stubEnv('GITHUB_STEP_SUMMARY', summary);
    vi.spyOn(process, 'cwd').mockReturnValue(root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it('lists each test that passed only on its retry, with its file, line and titles', () => {
    const reporter = new RetrySummaryReporter();
    reporter.onTestEnd(test('first try', 10), result('passed', 0));
    reporter.onTestEnd(test('on the retry', 20), result('passed', 1));
    reporter.onTestEnd(test('failed twice', 30), result('failed', 1));
    reporter.onTestEnd(test('failed once', 30), result('failed', 0));
    reporter.onEnd();
    const text = readFileSync(summary, 'utf8');
    expect(text).toContain('### e2e: 1 passed only on the retry');
    expect(text).toContain('- `e2e/home.spec.ts:20` chromium › e2e/home.spec.ts › Home › on the retry\n');
    expect(text).not.toMatch(/first try|failed twice|failed once/);
  });

  it('writes nothing when every test passed at once, or outside a CI job', () => {
    const reporter = new RetrySummaryReporter();
    reporter.onTestEnd(test('first try', 10), result('passed', 0));
    reporter.onEnd();
    expect(readFileSync(summary, 'utf8')).toBe('');
    vi.stubEnv('GITHUB_STEP_SUMMARY', '');
    const outside = new RetrySummaryReporter();
    outside.onTestEnd(test('on the retry', 20), result('passed', 1));
    outside.onEnd();
    expect(readFileSync(summary, 'utf8')).toBe('');
    expect(retrySummary([])).toBe('');
  });

  it('is in both Playwright configs, which retry once in CI only', async () => {
    for (const file of ['playwright.config.ts', 'playwright.web.config.ts']) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text, file).toContain('retries: process.env.CI !== undefined ? 1 : 0,');
      expect(text, file).toContain("['./e2e/retry-summary-reporter.ts']");
    }
    vi.stubEnv('CI', '');
    vi.resetModules();
    const { default: config } = await import('../playwright.config');
    expect(config.retries).toBe(1);
    expect(JSON.stringify(config.reporter)).toContain('retry-summary-reporter');
  });
});
