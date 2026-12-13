'use client';
/**
 * The batch form (RELAY step 94d2): kind, how many codes, uses per code, name, purpose, notes and
 * an optional redeem-by day. Its write is a desk write (`DeskWrite`, `make`): the preview counts
 * the codes, "Do it" with a step-up makes them, and the answer lists them here once. The server
 * checks every field again.
 */
import { useState } from 'react';
import { DeskWrite } from './DeskWrite';
import { WORDS } from './words';

const words = WORDS.batches;
const KINDS = ['one', 'home', 'pass', 'lock'] as const;

export function BatchMake({ countMax, usesMax, textMax }: { readonly countMax: number; readonly usesMax: number; readonly textMax: { readonly name: number; readonly purpose: number; readonly notes: number } }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>('one');
  const [count, setCount] = useState('1');
  const [uses, setUses] = useState('1');
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [redeemBy, setRedeemBy] = useState('');

  return (
    <div className="admin-form" data-testid="batch-form">
      <label className="admin-field">
        {words.kind}
        <select value={kind} name="kind" onChange={(event) => setKind(KINDS.find((one) => one === event.target.value) ?? 'one')}>
          {KINDS.map((one) => (
            <option key={one} value={one}>
              {words.kinds[one]}
            </option>
          ))}
        </select>
      </label>
      <label className="admin-field">
        {words.count(countMax)}
        <input type="number" name="count" min={1} max={countMax} value={count} onChange={(event) => setCount(event.target.value)} />
      </label>
      <label className="admin-field">
        {words.uses(usesMax)}
        <input type="number" name="uses" min={1} max={usesMax} value={uses} onChange={(event) => setUses(event.target.value)} />
      </label>
      <label className="admin-field">
        {words.name}
        <input type="text" name="name" maxLength={textMax.name} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="admin-field">
        {words.purpose}
        <input type="text" name="purpose" maxLength={textMax.purpose} value={purpose} onChange={(event) => setPurpose(event.target.value)} />
      </label>
      <label className="admin-field">
        {words.notes}
        <textarea name="notes" maxLength={textMax.notes} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </label>
      <label className="admin-field">
        {words.redeemBy}
        <input type="date" name="redeemBy" value={redeemBy} onChange={(event) => setRedeemBy(event.target.value)} />
      </label>
      <DeskWrite write="make" target={{ kind, count, uses, name, purpose, notes, redeemBy }} label={words.make} testId="batch-make" />
    </div>
  );
}
