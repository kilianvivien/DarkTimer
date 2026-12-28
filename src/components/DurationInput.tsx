import React, { useState } from 'react';
import { MinusIcon, PlusIcon } from './icons';

interface DurationInputProps {
  /** Names the fields, e.g. "Developer". */
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}

const STEP_SECONDS = 15;

interface PartProps {
  label: string;
  value: number;
  max?: number;
  onChange: (value: number) => void;
}

const Part: React.FC<PartProps> = ({ label, value, max, onChange }) => {
  // Seconds read as 05, but padding while someone types would fight them.
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      value={draft ?? (max ? String(value).padStart(2, '0') : value)}
      onFocus={(event) => {
        setDraft(String(value));
        event.target.select();
      }}
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Math.max(0, parseInt(event.target.value, 10) || 0);
        onChange(max ? Math.min(max, next) : next);
      }}
      min="0"
      max={max}
      className="mobile-form-control-inline nums h-11 w-11 rounded-md bg-transparent text-center font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
};

/** Minutes and seconds with 15-second steppers. */
export const DurationInput: React.FC<DurationInputProps> = ({ label, value, onChange }) => {
  const minutes = Math.floor(value / 60);
  const seconds = value % 60;
  const step = (direction: 1 | -1) => {
    const steps = value / STEP_SECONDS;
    const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
    onChange(Math.max(0, next * STEP_SECONDS));
  };

  return (
    <div className="flex h-12 items-center justify-between rounded-xl border border-dark-border bg-dark-bg focus-within:border-accent-red">
      <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label={`Shorten ${label}`}>
        <MinusIcon size={16} />
      </button>
      <div className="flex items-center">
        <Part label={`${label} minutes`} value={minutes} onChange={(next) => onChange(next * 60 + seconds)} />
        <span className="text-ui-gray" aria-hidden="true">:</span>
        <Part label={`${label} seconds`} value={seconds} max={59} onChange={(next) => onChange(minutes * 60 + next)} />
      </div>
      <button type="button" className="icon-btn" onClick={() => step(1)} aria-label={`Lengthen ${label}`}>
        <PlusIcon size={16} />
      </button>
    </div>
  );
};
