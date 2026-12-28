import { useId } from 'react';
import { motion } from 'motion/react';
import { SLIDE } from '../lib/motion';
import { cn } from '../lib/utils';

interface SegmentedProps<T extends string | number> {
  options: readonly { value: T; label: string; ariaLabel?: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** Names the group for assistive technology. */
  label: string;
  className?: string;
}

/** One-of-many switch whose thumb slides to the selected option. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  className,
}: SegmentedProps<T>) {
  const thumbId = useId();

  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex gap-1 rounded-xl border border-dark-border bg-dark-bg p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={cn(
              'press-feedback relative min-w-0 flex-1 rounded-lg px-2 py-2 text-sm font-semibold leading-tight',
              selected ? 'text-white' : 'text-ui-gray hover:text-white',
            )}
          >
            {selected ? (
              <motion.span
                layoutId={thumbId}
                layoutDependency={value}
                transition={SLIDE}
                className="absolute inset-0 rounded-lg border border-white/15 bg-dark-raised"
              />
            ) : null}
            <span className="relative z-10">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
