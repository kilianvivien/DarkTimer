import type { Transition } from 'motion/react';

/** Shared motion vocabulary, so every surface moves the same way. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** Selection thumbs and other things that slide between positions. */
export const SLIDE: Transition = { type: 'spring', stiffness: 520, damping: 42, mass: 0.8 };

/** Sheets, cards and banners settling into place. */
export const SETTLE: Transition = { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 };

export const ENTER: Transition = { duration: 0.24, ease: EASE_OUT };
/** Exits are shorter: whatever replaces the content matters more. */
export const EXIT: Transition = { duration: 0.11, ease: 'easeIn' };

/** Horizontal page change. `direction` is -1, 0 or 1. */
export const pageVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 24 }),
  center: { opacity: 1, x: 0, transition: ENTER },
  exit: (direction: number) => ({ opacity: 0, x: direction * -12, transition: EXIT }),
};

/**
 * Height reveal for disclosures and inline forms. Clips only while moving, so
 * menus inside can still open past the edge once it has settled.
 */
export const reveal = {
  initial: { height: 0, opacity: 0, overflow: 'hidden' },
  animate: {
    height: 'auto',
    opacity: 1,
    transition: { height: { duration: 0.3, ease: EASE_OUT }, opacity: { duration: 0.2, delay: 0.06 } },
    transitionEnd: { overflow: 'visible' },
  },
  exit: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
    transition: { height: { duration: 0.2, ease: EASE_OUT }, opacity: { duration: 0.1 } },
  },
};
