'use client';

import { useId, useRef, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';

import { springs } from '../motion-primitives';

/** A few exclusive choices, all visible. Arrows move and choose, like radio buttons. */
export function SegmentedControl<Value extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const thumb = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(event: KeyboardEvent, index: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    buttons.current[next]?.focus();
  }

  // Equal widths in one row; what does not fit (a small phone, enlarged text) goes to the next one.
  // Past four choices a phone gets an even grid, instead of one choice left alone on a line.
  const layout = options.length > 4 ? 'grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] sm:flex sm:flex-wrap' : 'flex flex-wrap';

  return <div role="radiogroup" aria-label={label} className={`${layout} rounded-control bg-surface-2 p-0.5`}>
    {options.map((option, index) => {
      const selected = option.value === value;
      return <button
        key={option.value}
        ref={(element) => { buttons.current[index] = element; }}
        type="button"
        role="radio"
        aria-checked={selected}
        tabIndex={selected ? 0 : -1}
        onClick={() => onChange(option.value)}
        onKeyDown={(event) => handleKeyDown(event, index)}
        className={`relative min-h-tap min-w-max flex-1 basis-0 rounded-[calc(var(--radius-control)-2px)] px-3 text-body desk:min-h-8 ${selected ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}
      >
        {selected ? <motion.span aria-hidden="true" layoutId={thumb} transition={springs.ui} className="absolute inset-0 rounded-[inherit] bg-surface-3 shadow-raised" /> : null}
        <span className="relative">{option.label}</span>
      </button>;
    })}
  </div>;
}
