import React from 'react';
import type { DevPhase } from '../services/recipe';
import { cn, formatTime } from '../lib/utils';

interface RecipeDialProps {
  phases: DevPhase[];
  className?: string;
}

const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3.5;
const MIN_ARC = 4;

/** The bath a recipe is judged by: its developer, or else the first one. */
export function leadPhase(phases: DevPhase[]): DevPhase | undefined {
  return phases.find((phase) => phase.name.trim().toLowerCase() === 'developer') ?? phases[0];
}

/**
 * A recipe as a small timer face: one arc per bath, sized by duration, around
 * the developer time. The same clock the timer shows, before it starts.
 */
export const RecipeDial: React.FC<RecipeDialProps> = ({ phases, className }) => {
  const lead = leadPhase(phases);
  if (!lead) return null;

  const total = phases.reduce((sum, phase) => sum + phase.duration, 0) || 1;
  // Short baths get a minimum arc; the rest share what is left in proportion.
  const room = CIRCUMFERENCE - phases.length * (GAP + MIN_ARC);
  const arcs = phases.map((phase) => MIN_ARC + (phase.duration / total) * room);
  const time = formatTime(lead.duration);

  return (
    <span className={cn('relative inline-flex h-24 w-24 shrink-0 flex-col items-center justify-center', className)}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" fill="none" aria-hidden="true">
        {phases.map((phase, index) => {
          const start = arcs.slice(0, index).reduce((sum, arc) => sum + arc + GAP, GAP / 2);
          return (
            <circle
              key={index}
              cx="50"
              cy="50"
              r={RADIUS}
              stroke={phase === lead ? 'var(--color-accent-red)' : 'var(--color-ui-gray)'}
              strokeOpacity={phase === lead ? 1 : 0.55}
              strokeWidth="3.5"
              strokeDasharray={`${arcs[index]} ${CIRCUMFERENCE}`}
              strokeDashoffset={-start}
            />
          );
        })}
      </svg>
      <span className={cn('display-nums', time.length > 5 ? 'text-lg' : 'text-xl')}>{time}</span>
      <span className="mt-1 max-w-[4.25rem] truncate text-[0.6875rem] leading-none text-ui-gray">{lead.name}</span>
    </span>
  );
};
