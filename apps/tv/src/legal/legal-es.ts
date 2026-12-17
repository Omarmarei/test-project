import { spanishLegal } from '@lablo/protocol/legal-es';
import { spanishKeys } from '@lablo/protocol/legal-key-es';
import type { LegalFile } from '../i18n/loaded';

/** legal-es.js: the terms of use, the privacy policy and the key points in this language (./legal-files.ts loads it). */
export const FILE: LegalFile = { texts: spanishLegal, keys: spanishKeys };
