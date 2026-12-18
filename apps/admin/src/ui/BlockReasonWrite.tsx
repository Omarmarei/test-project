'use client';
/**
 * A block or a freeze with its reason (legal Task 13): the terms' closed list (article 19.2) as a
 * choice, sent in the write's target beside the TV or the household. The TV shows the reason and
 * where to write. The write itself is `DeskWrite`'s: a preview, then the step-up and the audit.
 */
import type { BlockReason } from '@lablo/protocol';
import { BLOCK_REASONS } from '@lablo/protocol';
import { useState } from 'react';
import { DeskWrite } from './DeskWrite';
import { WORDS } from './words';

export function BlockReasonWrite({ write, target, label, testId }: { readonly write: 'block' | 'freeze'; readonly target: Readonly<Record<string, string>>; readonly label: string; readonly testId: string }) {
  const [why, setWhy] = useState<BlockReason>('misuse');
  const id = `${testId}-why`;
  return (
    <>
      <p>
        <label htmlFor={id}>{WORDS.deskWrite.why}</label>{' '}
        <select id={id} value={why} onChange={(event) => setWhy(BLOCK_REASONS.find((one) => one === event.target.value) ?? 'misuse')} data-testid={id}>
          {BLOCK_REASONS.map((one) => (
            <option key={one} value={one}>
              {WORDS.deskWrite.whys[one]}
            </option>
          ))}
        </select>
      </p>
      <DeskWrite write={write} target={{ ...target, why }} label={label} testId={testId} />
    </>
  );
}
