import { BACKUP_CODE_LENGTH, readBackupCode } from '@lablo/crypto/backup-code';
import { codeGroups } from '../backup/code-groups';

/**
 * How a typed backup code reads (RELAY step 96a: out of restore-code.ts, which onboarding.js
 * holds, since licence.js's code fields read them too).
 */

export type CodeProblem = 'required' | 'length' | 'invalid';

function skipped(char: string): boolean {
  return char === ' ' || char === '-' || char === '\t' || char === '\n';
}

/** The field's text as drawn: spaces and dashes dropped, upper case, in groups of four. */
export function codeTyped(value: string): string {
  let plain = '';
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    if (!skipped(char)) plain += char.toUpperCase();
  }
  return codeGroups(plain);
}

/** Why `typed` can't be a code (`null`: it can). */
export function codeProblem(typed: string): CodeProblem | null {
  if (readBackupCode(typed) !== null) return null;
  let count = 0;
  for (let i = 0; i < typed.length; i++) if (!skipped(typed.charAt(i))) count += 1;
  if (count === 0) return 'required';
  return count === BACKUP_CODE_LENGTH ? 'invalid' : 'length';
}
