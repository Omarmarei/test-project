import { frenchLegal } from '@lablo/protocol/legal-fr';
import { frenchKeys } from '@lablo/protocol/legal-key-fr';
import type { LegalFile } from '../i18n/loaded';

/** legal-fr.js: the terms of use, the privacy policy and the key points in this language (./legal-files.ts loads it). */
export const FILE: LegalFile = { texts: frenchLegal, keys: frenchKeys };
