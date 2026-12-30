'use client';

/** On or off, at once. The row around it says what it is; `label` says it to screen readers. */
export function Switch({ label, checked, onChange, disabled, describedBy }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={describedBy} disabled={disabled}
    onClick={() => onChange(!checked)} className="flex min-h-tap shrink-0 items-center disabled:pointer-events-none disabled:opacity-45">
    <span aria-hidden="true" className={`flex h-[31px] w-[51px] rounded-full p-0.5 transition-colors duration-200 motion-reduce:transition-none contrast-more:outline contrast-more:outline-1 contrast-more:outline-ink ${checked ? 'bg-brand' : 'bg-surface-3'}`}>
      {/* A white knob in both themes, as on iPhone; over the brand it takes the colour that reads on it. */}
      <span className={`size-[27px] rounded-full shadow-float transition-transform duration-200 motion-reduce:transition-none ${checked ? 'translate-x-5 bg-on-brand' : 'bg-[#fff]'}`} />
    </span>
  </button>;
}
