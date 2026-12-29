'use client';

import { useState, type InputHTMLAttributes } from 'react';

import { parseMoney } from '@/lib/company-fields';

/** A money field that hands the number to a numeric state while keeping what is being typed. */
export function MoneyInput({ value, onValue, ...props }: { value: number; onValue: (value: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [draft, setDraft] = useState('');
  const stored = Number.isFinite(value) ? value : null;
  const shown = parseMoney(draft) === stored ? draft : stored === null ? '' : String(stored).replace('.', ',');
  return <input {...props} type="text" inputMode="decimal" value={shown} onChange={(event) => { setDraft(event.target.value); onValue(parseMoney(event.target.value) ?? Number.NaN); }} />;
}
