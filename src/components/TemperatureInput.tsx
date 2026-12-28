import React from 'react';
import { MinusIcon, PlusIcon } from './icons';

interface TemperatureInputProps {
  value: number;
  onChange: (value: number) => void;
  step?: number;
}

export const TemperatureInput: React.FC<TemperatureInputProps> = ({ value, onChange, step = 0.5 }) => {
  const decrement = () => onChange(Math.round((value - step) * 10) / 10);
  const increment = () => onChange(Math.round((value + step) * 10) / 10);

  return (
    <div className="flex h-12 items-center justify-between rounded-xl border border-dark-border bg-dark-bg focus-within:border-accent-red">
      <button type="button" onClick={decrement} className="icon-btn" aria-label="Decrease temperature">
        <MinusIcon size={16} />
      </button>
      <input
        type="number"
        aria-label="Temperature in °C"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="mobile-form-control-inline nums h-11 min-w-0 flex-1 rounded-md bg-transparent text-center font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        step={step}
      />
      <button type="button" onClick={increment} className="icon-btn" aria-label="Increase temperature">
        <PlusIcon size={16} />
      </button>
    </div>
  );
};
