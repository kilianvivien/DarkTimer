import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { SETTLE } from '../lib/motion';
import { cn } from '../lib/utils';

interface SheetProps {
  /** Omit when the person has to choose an action inside the sheet. */
  onClose?: () => void;
  label: string;
  className?: string;
  children: React.ReactNode;
}

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select, textarea';

/** Modal that rises from the bottom edge on phones and centres elsewhere. */
export const Sheet: React.FC<SheetProps> = ({ onClose, label, className, children }) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current?.();
        return;
      }

      const items = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (event.key !== 'Tab' || !items?.length) return;

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !panelRef.current?.contains(active) || active === panelRef.current;

      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[65] flex items-end justify-center bg-black/75 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:items-center md:p-6"
      onClick={onClose}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        initial={{ y: 48 }}
        animate={{ y: 0 }}
        exit={{ y: 32, transition: { duration: 0.16, ease: 'easeIn' } }}
        transition={SETTLE}
        className={cn('w-full max-w-md rounded-3xl bg-dark-panel outline-none', className)}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};
