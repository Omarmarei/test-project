'use client';
/**
 * A warning on a TV or a household (terms 20.3, legal Task 13): the reason from the terms' closed
 * list and the days to put it right (1 to `WARN_DAYS_MAX`), sent in the write's target. The TV's
 * Licence page opens with them once a day until the date. The write itself is `DeskWrite`'s: a
 * preview, then the step-up and the audit.
 */
import type { BlockReason } from '@lablo/protocol';
import { BLOCK_REASONS, WARN_DAYS_MAX } from '@lablo/protocol';
import { useState } from 'react';
import { DeskWrite } from './DeskWrite';
import { WORDS } from './words';

/** The days a new warning offers first: two weeks. */
const WARN_DAYS_FIRST = '14';

export function WarnWrite({ target, label, testId }: { readonly target: Readonly<Record<string, string>>; readonly label: string; readonly testId: string }) {
  const [why, setWhy] = useState<BlockReason>('misuse');
  const [days, setDays] = useState(WARN_DAYS_FIRST);
  const whyId = `${testId}-why`;
  const daysId = `${testId}-days`;
  return (
    <>
      <p>
        <label htmlFor={whyId}>{WORDS.deskWrite.why}</label>{' '}
        <select id={whyId} value={why} onChange={(event) => setWhy(BLOCK_REASONS.find((one) => one === event.target.value) ?? 'misuse')} data-testid={whyId}>
          {BLOCK_REASONS.map((one) => (
            <option key={one} value={one}>
              {WORDS.deskWrite.whys[one]}
            </option>
          ))}
        </select>
      </p>
      <p>
        <label htmlFor={daysId}>{WORDS.deskWrite.warnDays}</label>{' '}
        <input id={daysId} type="number" min={1} max={WARN_DAYS_MAX} value={days} onChange={(event) => setDays(event.target.value)} data-testid={daysId} />
      </p>
      <DeskWrite write="warn" target={{ ...target, why, days }} label={label} testId={testId} />
    </>
  );
}
