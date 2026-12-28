import React, { useEffect, useRef } from 'react';

/** Native modal, so it shows above the timer even in browser fullscreen. */
export function RunDialog({ children, close, label = 'Run controls' }: { children: React.ReactNode; close?: () => void; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal?.();
    if (!dialog.open) dialog.open = true;
    return () => dialog.close?.();
  }, []);
  return <dialog ref={ref} aria-label={label} onCancel={event => {
    event.preventDefault();
    close?.();
  }} className="run-dialog m-auto w-88 max-w-[94vw] rounded-3xl bg-dark-panel p-5 text-white">
    <div className="grid gap-2">{children}</div>
  </dialog>;
}
