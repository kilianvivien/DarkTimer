import { useEffect, type RefObject } from 'react';
import type { DevPhase } from '../services/recipe';
import { getPhaseCues } from '../services/cueSchedule';
import { clearNotifications, setIconBadge, showNotification } from '../services/notifications';

interface AwayAlertsOptions {
  enabled: boolean;
  isActive: boolean;
  phase: DevPhase | undefined;
  nextPhase: DevPhase | null;
  agitationInterval: number | null;
  startedAt: RefObject<number | null>;
}

/**
 * Covers a running bath while the app is in the background. The end time is
 * posted on the way out, because a phone may freeze the page after that; the
 * later cues are a bonus for as long as it keeps running. They never touch the
 * timer, which reviews what was missed on return.
 */
export function useAwayAlerts({ enabled, isActive, phase, nextPhase, agitationInterval, startedAt }: AwayAlertsOptions) {
  const name = phase?.name;
  const duration = phase?.duration;
  const next = nextPhase?.name;

  useEffect(() => {
    if (!enabled || !isActive || !name || !duration) return;
    let timeouts: number[] = [];
    let away = false;

    const returned = () => {
      if (!away) return; // leave in-app alerts alone
      away = false;
      timeouts.forEach((timeout) => window.clearTimeout(timeout));
      timeouts = [];
      setIconBadge(false);
      clearNotifications();
    };

    const handleVisibility = () => {
      returned();
      const start = startedAt.current;
      if (!document.hidden || start === null) return;

      away = true;
      const endsAt = start + duration * 1000;
      const clock = new Date(endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const then = next ? `Next: ${next}.` : 'This is the last bath.';
      setIconBadge(true);
      showNotification(`${name} runs until ${clock}`, then);

      for (const cue of getPhaseCues(duration, agitationInterval)) {
        const delay = start + cue.atSeconds * 1000 - Date.now();
        if (delay <= 0) continue;
        timeouts.push(window.setTimeout(() => {
          if (cue.kind === 'phase-end') showNotification(`${name} is done`, `${then} Open DarkTimer to continue.`, { silent: false });
          else showNotification('Agitate now', `${name} runs until ${clock}`, { silent: false });
        }, delay));
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    handleVisibility();
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      returned();
    };
  }, [agitationInterval, duration, enabled, isActive, name, next, startedAt]);
}
