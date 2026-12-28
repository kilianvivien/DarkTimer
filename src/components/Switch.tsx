import React from 'react';
import { cn } from '../lib/utils';

interface SwitchProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  describedBy?: string;
  onToggle: () => void;
}

export const Switch: React.FC<SwitchProps> = ({ id, checked, disabled = false, label, describedBy, onToggle }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    aria-describedby={describedBy}
    onClick={onToggle}
    disabled={disabled}
    className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
  >
    <span
      className={cn(
        'flex h-7 w-12 items-center rounded-full border transition-colors duration-200',
        checked ? 'border-accent-red bg-accent-red' : 'border-ui-gray bg-transparent',
      )}
    >
      <span
        className={cn(
          'h-5 w-5 rounded-full transition-transform duration-300 ease-out',
          checked ? 'translate-x-6 bg-black' : 'translate-x-1 bg-ui-gray',
        )}
      />
    </span>
  </button>
);
