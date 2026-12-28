import React, { useMemo } from 'react';
import { useReducedMotion } from 'motion/react';

interface TimerDialProps {
  /** Phase length and time left, in seconds. */
  duration: number;
  timeLeft: number;
  agitationInterval: number | null;
  isRunning: boolean;
  isAgitating: boolean;
  /** Remounts the hand per phase, so it never winds backwards to zero. */
  phaseKey: string | number;
  children: React.ReactNode;
}

const RADIUS = 93;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const MAX_MARKS = 240;

/**
 * Clock face for one bath. The full circle is the bath's duration: the ring
 * empties clockwise and the hand crosses a mark each time agitation is due.
 */
export const TimerDial: React.FC<TimerDialProps> = ({
  duration,
  timeLeft,
  agitationInterval,
  isRunning,
  isAgitating,
  phaseKey,
  children,
}) => {
  const reduceMotion = useReducedMotion();
  const marks = useMemo(() => {
    if (!agitationInterval || duration / agitationInterval > MAX_MARKS) return [];
    const points: number[] = [];
    for (let at = agitationInterval; at < duration; at += agitationInterval) points.push(at);
    return points;
  }, [agitationInterval, duration]);

  const elapsed = duration - timeLeft;
  // While running, aim one second ahead: the linear transition then arrives
  // exactly as the displayed second changes. Reduced motion steps instead.
  const target = duration > 0 ? Math.min(1, (isRunning && !reduceMotion ? elapsed + 1 : elapsed) / duration) : 0;

  return (
    <div className="timer-dial" data-agitating={isAgitating || undefined}>
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {isAgitating ? (
          <circle cx="100" cy="100" r={RADIUS} fill="var(--color-cue)" className="timer-cue-disc" />
        ) : null}
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--color-dark-raised)" strokeWidth="5" />
        <circle
          cx="100"
          cy="100"
          r={RADIUS}
          fill="none"
          stroke="var(--color-accent-red)"
          strokeWidth="5"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={-CIRCUMFERENCE * target}
          transform="rotate(-90 100 100)"
          className="timer-arc"
          data-running={isRunning}
        />
        {marks.map((at) => {
          const passed = at <= elapsed;
          return (
            <line
              key={at}
              x1="100"
              y1="15"
              x2="100"
              y2={marks.length > 60 ? 18 : 21}
              stroke={passed ? 'var(--color-dark-border)' : 'var(--color-ui-gray)'}
              strokeWidth={marks.length > 60 ? 0.7 : 1.4}
              strokeLinecap="round"
              transform={`rotate(${(at / duration) * 360} 100 100)`}
            />
          );
        })}
        <g
          key={phaseKey}
          style={{
            transform: `rotate(${target * 360}deg)`,
            transformOrigin: '100px 100px',
            transition: isRunning ? 'transform 1s linear' : 'transform 500ms var(--ease-out)',
          }}
        >
          <line x1="100" y1="3" x2="100" y2="25" stroke="var(--color-white)" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
};
