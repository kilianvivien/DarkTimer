import React from 'react';
import type { DevPhase } from '../services/recipe';
import { cn } from '../lib/utils';

interface PhaseBarProps {
  phases: DevPhase[];
  /** While running: the current phase and how much of it has elapsed (0–1). */
  current?: { index: number; elapsed: number };
  className?: string;
}

/**
 * The whole process at a glance: one segment per bath, sized by duration.
 * Short baths keep a minimum width so they never vanish beside a long wash.
 */
export const PhaseBar: React.FC<PhaseBarProps> = ({ phases, current, className }) => (
  <div aria-hidden="true" className={cn('flex h-1.5 w-full gap-1', className)}>
    {phases.map((phase, index) => {
      const fill = !current ? 1 : index < current.index ? 1 : index > current.index ? 0 : current.elapsed;
      const isDeveloper = phase.name.trim().toLowerCase() === 'developer';

      return (
        <span
          key={index}
          className="relative min-w-2 overflow-hidden rounded-full bg-dark-border"
          style={{ flex: `${Math.max(phase.duration, 1)} 1 0` }}
        >
          <span
            className={cn(
              'timer-segment absolute inset-0 origin-left',
              (current ? index === current.index : isDeveloper) ? 'bg-accent-red' : 'bg-ui-gray',
            )}
            style={{ transform: `scaleX(${fill})` }}
          />
        </span>
      );
    })}
  </div>
);
