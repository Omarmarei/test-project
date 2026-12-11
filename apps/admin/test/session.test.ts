import { describe, expect, it } from 'vitest';
import { requireStepUp, SESSION_COOKIE, SESSION_IDLE_MS, SESSION_MAX_MS, sessionCookie, sessionState, STEP_UP_MS, StepUpNeeded, steppedUp } from '../src/server/session';

const START = Date.UTC(2026, 11, 11, 9, 0, 0);
const row = (createdAt: number, lastSeenAt: number, endedAt: number | null = null) => ({
  createdAt: new Date(createdAt),
  lastSeenAt: new Date(lastSeenAt),
  stepUpAt: null,
  endedAt: endedAt === null ? null : new Date(endedAt),
});

describe('session rules (RELAY step 94a3)', () => {
  it('ends a session 30 minutes after its last request', () => {
    expect(sessionState(row(START, START), START + SESSION_IDLE_MS - 1)).toBe('live');
    expect(sessionState(row(START, START), START + SESSION_IDLE_MS)).toBe('idle');
    expect(SESSION_IDLE_MS).toBe(30 * 60_000);
  });

  it('ends a session 8 hours after it began, however busy', () => {
    const busy = row(START, START + SESSION_MAX_MS - 60_000);
    expect(sessionState(busy, START + SESSION_MAX_MS - 1)).toBe('live');
    expect(sessionState(busy, START + SESSION_MAX_MS)).toBe('expired');
    expect(SESSION_MAX_MS).toBe(8 * 60 * 60_000);
  });

  it('keeps a signed-out session ended', () => {
    expect(sessionState(row(START, START, START + 1000), START + 2000)).toBe('ended');
  });

  it('counts a step-up for 5 minutes, and none before it happened or without one', () => {
    const at = { stepUpAt: new Date(START) };
    expect(steppedUp(at, START)).toBe(true);
    expect(steppedUp(at, START + STEP_UP_MS - 1)).toBe(true);
    expect(steppedUp(at, START + STEP_UP_MS)).toBe(false);
    expect(steppedUp(at, START - 1)).toBe(false);
    expect(steppedUp({ stepUpAt: null }, START)).toBe(false);
    expect(STEP_UP_MS).toBe(5 * 60_000);
  });

  it('requireStepUp throws StepUpNeeded without a fresh step-up', () => {
    expect(() => requireStepUp({ stepUpAt: new Date(START) }, START + 1000)).not.toThrow();
    expect(() => requireStepUp({ stepUpAt: new Date(START) }, START + STEP_UP_MS)).toThrow(StepUpNeeded);
    expect(() => requireStepUp({ stepUpAt: null }, START)).toThrow(StepUpNeeded);
  });

  it('sets the cookie __Host-, httpOnly, Secure, SameSite=Strict, Path=/, for 8 hours at most', () => {
    expect(sessionCookie('t')).toStrictEqual({ name: SESSION_COOKIE, value: 't', httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 });
    expect(SESSION_COOKIE).toBe('__Host-lablo_admin');
  });
});
