import { englishLegal } from '@lablo/protocol/legal-en';
import { englishKeys } from '@lablo/protocol/legal-key-en';
import type { LegalFile } from '../i18n/loaded';

/** legal-en.js: the terms of use, the privacy policy and the key points in this language (./legal-files.ts loads it). */
export const FILE: LegalFile = { texts: englishLegal, keys: englishKeys };
