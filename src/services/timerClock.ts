// Treat a late tick as an interruption even when the browser dropped visibility events.
export function phaseClock(start: number, duration: number, now: number, interrupted: boolean) {
  const deadline = start + duration * 1000;
  const left = Math.max(0, Math.min(duration, Math.ceil((deadline - now) / 1000)));
  const transition = left > 0 ? 'tick' : interrupted || now - deadline >= 5000 ? 'review' : 'advance';
  return { deadline, left, transition };
}

export function nextAgitation(duration: number, left: number, interval: number | null) {
  if (!interval) return null;
  const seconds = interval - (duration - left) % interval;
  return seconds < left ? seconds : null;
}
