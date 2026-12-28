import { CheckIcon } from './icons';
import { cn } from '../lib/utils';

interface OptionCardsProps<T extends string> {
  options: readonly { value: T; title: string; description: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

/** One-of-many choice where each option needs a sentence of explanation. */
export function OptionCards<T extends string>({ options, value, onChange, label }: OptionCardsProps<T>) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-1 gap-2 md:grid-cols-2">
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
            className={cn(
              'press-feedback flex items-start gap-3 rounded-xl border p-4 text-left',
              selected ? 'border-accent-red bg-dark-raised' : 'border-dark-border hover:border-ui-gray',
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{option.title}</span>
              <span className="mt-1 block text-sm leading-relaxed text-ui-gray">{option.description}</span>
            </span>
            <CheckIcon
              size={20}
              className={cn(
                'shrink-0 text-accent-red transition-[transform,opacity] duration-200',
                selected ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
