'use client';
/**
 * The settings page's form for the reports' time zone and week start (RELAY step 94h5b): a zone as
 * Intl names it and a weekday. The server checks both (`report-settings.ts`); the page reloads after
 * a save. It needs a step-up from the last 5 minutes. The two fields are keyed on the saved values and
 * the saves made, so after a save they show what was stored (Intl's own name), not what was typed: a
 * page refresh keeps an uncontrolled field's typed value otherwise.
 */
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { setReportSettingsAction } from '../app/actions';
import { isRefused } from '../server/refusal';
import type { ReportSettingsAnswer } from '../server/report-settings';
import { WEEK_DAYS } from '../server/report-settings';
import { WEEK_DAY_NAMES, WORDS } from './words';

const words = WORDS.settings;

/** What the note says for an answer. */
function noteOf(answer: unknown): string {
  if (isRefused(answer)) return answer.refused === 'stepup' ? WORDS.control.stepUp : WORDS.control.failed;
  const saved = answer as ReportSettingsAnswer;
  if (saved.ok) return words.zoneSaved;
  if (saved.reason === 'bad-input') return words.zoneBad(words.zoneFields[saved.field] ?? saved.field);
  return WORDS.control.failed;
}

export function ReportSettingsForm({ zone, weekStart }: { readonly zone: string; readonly weekStart: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  const key = `${zone}:${weekStart}:${saves}`;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget).entries()) if (typeof value === 'string') values[name] = value;
    setBusy(true);
    setNote(null);
    try {
      const answer = await setReportSettingsAction(values);
      setNote(noteOf(answer));
      if ((answer as { ok?: unknown }).ok === true) {
        setSaves((count) => count + 1);
        router.refresh();
      }
    } catch {
      setNote(WORDS.control.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} data-testid="settings-zone-form">
      <h3>{words.zoneForm}</h3>
      <p>
        <label htmlFor="settings-zone-name">{words.zoneFields.zone}</label>{' '}
        <input key={key} id="settings-zone-name" name="zone" type="text" defaultValue={zone} autoComplete="off" maxLength={64} data-testid="settings-zone-name" />
      </p>
      <p>
        <label htmlFor="settings-week-start">{words.zoneFields.weekStart}</label>{' '}
        <select key={key} id="settings-week-start" name="weekStart" defaultValue={WEEK_DAYS[weekStart]} data-testid="settings-week-start">
          {WEEK_DAYS.map((day, index) => (
            <option key={day} value={day}>
              {WEEK_DAY_NAMES[index]}
            </option>
          ))}
        </select>
      </p>
      <button type="submit" disabled={busy} data-testid="settings-zone-save">
        {busy ? words.zoneSaving : words.zoneSave}
      </button>
      {note === null ? null : (
        <p role="status" data-testid="settings-zone-note">
          {note}
        </p>
      )}
    </form>
  );
}
