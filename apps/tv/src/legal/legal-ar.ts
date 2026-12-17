import { arabicLegal } from '@lablo/protocol/legal-ar';
import { arabicKeys } from '@lablo/protocol/legal-key-ar';
import type { LegalFile } from '../i18n/loaded';

/** legal-ar.js: the terms of use, the privacy policy and the key points in this language (./legal-files.ts loads it). */
export const FILE: LegalFile = { texts: arabicLegal, keys: arabicKeys };
