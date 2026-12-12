'use client';
/**
 * A text to copy (RELAY step 94b3): a support report's reply template in its own language and
 * direction, and a button that puts it on the clipboard. Where the clipboard refuses, the text is
 * selected for Ctrl+C instead.
 */
import { useRef, useState } from 'react';
import { WORDS } from './words';

export function CopyText({ text, lang, dir, testId }: { readonly text: string; readonly lang: string; readonly dir: 'ltr' | 'rtl'; readonly testId: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState('');

  async function copy(): Promise<void> {
    setNote('');
    try {
      await navigator.clipboard.writeText(text);
      setNote(WORDS.report.copied);
    } catch {
      box.current?.select();
      setNote(WORDS.report.copyFailed);
    }
  }

  return (
    <div className="admin-copy" data-testid={testId}>
      <textarea ref={box} className="admin-reply" lang={lang} dir={dir} readOnly value={text} rows={14} data-testid={`${testId}-text`} />
      <div className="admin-actions">
        <button className="admin-button" type="button" onClick={() => void copy()} data-testid={`${testId}-copy`}>
          {WORDS.report.copy}
        </button>
        {note === '' ? null : (
          <span className="admin-status" role="status" data-testid={`${testId}-note`}>
            {note}
          </span>
        )}
      </div>
    </div>
  );
}
