import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDownIcon } from './icons';
import { reveal } from '../lib/motion';
import { cn, formatTime } from '../lib/utils';
import { Segmented } from './Segmented';
import type { StoredChem } from '../services/chemTypes';

export type CompensationMode = 'off' | 'custom' | 'chems';

interface DeveloperCompensationInputProps {
  developerName: string;
  mode: CompensationMode;
  customPercent: number;
  perRollPercent: number;
  matchedChem: StoredChem | null;
  totalPercent: number;
  addedSeconds: number;
  onModeChange: (mode: CompensationMode) => void;
  onCustomPercentChange: (value: number) => void;
  onPerRollPercentChange: (value: number) => void;
}

const MODES: { value: CompensationMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'custom', label: 'Custom' },
  { value: 'chems', label: 'Auto' },
];

const QUICK_PERCENTS = [2, 5, 10, 15];

export const DeveloperCompensationInput: React.FC<DeveloperCompensationInputProps> = ({
  developerName,
  mode,
  customPercent,
  perRollPercent,
  matchedChem,
  totalPercent,
  addedSeconds,
  onModeChange,
  onCustomPercentChange,
  onPerRollPercentChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const isActive = mode !== 'off' && addedSeconds > 0;

  const summary = isActive
    ? `+${formatTime(addedSeconds)}`
    : mode === 'chems' && !matchedChem
      ? 'No match'
      : mode === 'off'
        ? 'Off'
        : `${totalPercent}%`;

  // Whether the current custom % is a quick-pick value
  const isQuickPick = QUICK_PERCENTS.includes(customPercent);

  return (
    <div className="border-t border-dark-border pt-2">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="press-feedback flex min-h-11 w-full items-center justify-between gap-3 text-left"
      >
        <span className="font-semibold">Reuse compensation</span>
        <span className="flex items-center gap-2 text-sm">
          <span className={cn('nums font-medium', isActive ? 'text-accent-red' : 'text-ui-gray')}>{summary}</span>
          <ChevronDownIcon size={18} className={cn('text-ui-gray transition-transform duration-300', isOpen && 'rotate-180')} />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {isOpen ? (
          <motion.div {...reveal}>
            <div className="space-y-3 pt-2">
              <Segmented label="Compensation mode" options={MODES} value={mode} onChange={onModeChange} />

              {mode === 'custom' ? (
                <div className="flex items-stretch gap-1.5">
                  {QUICK_PERCENTS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={customPercent === pct}
                      onClick={() => onCustomPercentChange(pct)}
                      className={cn('btn nums min-w-0 flex-1 px-1', customPercent === pct && 'border-accent-red text-accent-red')}
                    >
                      {pct}%
                    </button>
                  ))}
                  <label
                    className={cn(
                      'flex min-w-0 flex-1 items-center justify-center rounded-xl border bg-dark-bg px-1 focus-within:border-accent-red',
                      !isQuickPick && customPercent > 0 ? 'border-accent-red text-accent-red' : 'border-dark-border text-ui-gray',
                    )}
                  >
                    <input
                      type="number"
                      aria-label="Custom percentage"
                      value={customPercent === 0 || isQuickPick ? '' : customPercent}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        onCustomPercentChange(Number.isFinite(v) && v >= 0 ? v : 0);
                      }}
                      onFocus={(e) => e.target.select()}
                      placeholder="…"
                      min={0}
                      max={100}
                      className="nums w-8 bg-transparent text-center text-sm font-semibold outline-none [appearance:textfield]"
                    />
                    <span className="text-sm">%</span>
                  </label>
                </div>
              ) : null}

              {mode === 'chems' ? (
                matchedChem ? (
                  <div className="space-y-2">
                    <p className="flex justify-between gap-3 text-sm">
                      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{matchedChem.name}</span>
                      <span className="nums shrink-0 text-ui-gray">{matchedChem.rollCount} rolls</span>
                    </p>
                    <div className="flex items-center gap-3">
                      <label className="input-field flex flex-1 items-center gap-1">
                        <input
                          type="number"
                          value={perRollPercent}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            onPerRollPercentChange(Number.isFinite(v) && v >= 0 ? v : 0);
                          }}
                          onFocus={(e) => e.target.select()}
                          min={0}
                          max={100}
                          step={0.5}
                          className="nums w-12 bg-transparent text-center outline-none"
                        />
                        <span className="text-sm text-ui-gray">% per roll</span>
                      </label>
                      <span className="nums shrink-0 font-semibold">= {totalPercent.toFixed(0)}%</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-ui-gray">
                    No chem found for &ldquo;{developerName}&rdquo;. Add one in Chems or use Custom.
                  </p>
                )
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
