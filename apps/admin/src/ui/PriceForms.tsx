'use client';
/**
 * The prices page's forms (RELAY step 94e2): a new price, a country's rules, a floor, and the copy
 * from `LABLO_WEB_PRICES`. Each write is a desk write (`DeskWrite`): the preview counts what it
 * changes and warns (the book's first website price, the sale opening), "Do it" with a step-up
 * writes it. The server checks every field and rule again.
 */
import { useState } from 'react';
import { DeskWrite } from './DeskWrite';
import { WORDS } from './words';

const words = WORDS.prices;
const PRODUCTS = ['one', 'home', 'upgrade'] as const;
const CHANNELS = ['web', 'lg', 'samsung'] as const;

/** A text field. */
function Field({ label, name, value, set, type = 'text', max }: { readonly label: string; readonly name: string; readonly value: string; readonly set: (value: string) => void; readonly type?: string; readonly max?: number }) {
  return (
    <label className="admin-field">
      {label}
      <input type={type} name={name} value={value} maxLength={max} onChange={(event) => set(event.target.value)} />
    </label>
  );
}

/** A choice among `options`. */
function Choice<T extends string>({ label, name, value, options, names, set }: { readonly label: string; readonly name: string; readonly value: T; readonly options: readonly T[]; readonly names: Readonly<Record<string, string>>; readonly set: (value: T) => void }) {
  return (
    <label className="admin-field">
      {label}
      <select name={name} value={value} onChange={(event) => set(options.find((one) => one === event.target.value) ?? options[0]!)}>
        {options.map((one) => (
          <option key={one} value={one}>
            {names[one] ?? one}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PriceChange({ noteMax }: { readonly noteMax: number }) {
  const [product, setProduct] = useState<(typeof PRODUCTS)[number]>('one');
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>('web');
  const [country, setCountry] = useState('*');
  const [currency, setCurrency] = useState('USD');
  const [amount, setAmount] = useState('');
  const [usd, setUsd] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="admin-form" data-testid="price-form">
      <Choice label={words.product} name="product" value={product} options={PRODUCTS} names={words.products} set={setProduct} />
      <Choice label={words.channel} name="channel" value={channel} options={CHANNELS} names={words.channels} set={setChannel} />
      <Field label={words.country} name="country" value={country} set={(value) => setCountry(value.trim().toUpperCase())} max={2} />
      <Field label={words.currency} name="currency" value={currency} set={(value) => setCurrency(value.trim().toUpperCase())} max={3} />
      <Field label={words.amount} name="amount" value={amount} set={(value) => setAmount(value.trim())} max={9} />
      <Field label={words.usd} name="usd" value={usd} set={(value) => setUsd(value.trim())} max={9} />
      <Field label={words.from} name="from" type="datetime-local" value={from} set={setFrom} />
      <Field label={words.to} name="to" type="datetime-local" value={to} set={setTo} />
      <Field label={words.note} name="note" value={note} set={setNote} max={noteMax} />
      <DeskWrite write="priceChange" target={{ product, channel, country, currency, amount, usd, from, to, note }} label={words.change} testId="price-change" />
    </div>
  );
}

export function CountrySet() {
  const [country, setCountry] = useState('');
  const [lock, setLock] = useState(false);
  const [qrOnly, setQrOnly] = useState(false);
  return (
    <div className="admin-form" data-testid="country-form">
      <Field label={words.countryForm} name="flagCountry" value={country} set={(value) => setCountry(value.trim().toUpperCase())} max={2} />
      <label className="admin-choice">
        <input type="checkbox" name="lock" checked={lock} onChange={(event) => setLock(event.target.checked)} />
        <span>{words.lock}</span>
      </label>
      <label className="admin-choice">
        <input type="checkbox" name="qrOnly" checked={qrOnly} onChange={(event) => setQrOnly(event.target.checked)} />
        <span>{words.qrOnly}</span>
      </label>
      <DeskWrite write="priceCountry" target={{ country, lock, qrOnly }} label={words.countrySet} testId="country-set" />
    </div>
  );
}

export function FloorSet() {
  const [product, setProduct] = useState<(typeof PRODUCTS)[number]>('one');
  const [usd, setUsd] = useState('');
  return (
    <div className="admin-form" data-testid="floor-form">
      <Choice label={words.product} name="floorProduct" value={product} options={PRODUCTS} names={words.products} set={setProduct} />
      <Field label={words.floorUsd} name="floorUsd" value={usd} set={(value) => setUsd(value.trim())} max={9} />
      <DeskWrite write="priceFloor" target={{ product, usd }} label={words.floorSet} testId="floor-set" />
    </div>
  );
}

export function PriceCopy() {
  const [value, setValue] = useState('');
  const [rates, setRates] = useState('');
  return (
    <div className="admin-form" data-testid="copy-form">
      <label className="admin-field">
        {words.copyValue}
        <textarea name="copyValue" rows={3} value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <Field label={words.copyRates} name="copyRates" value={rates} set={setRates} />
      <DeskWrite write="priceCopy" target={{ value, rates }} label={words.copy} testId="price-copy" />
    </div>
  );
}
