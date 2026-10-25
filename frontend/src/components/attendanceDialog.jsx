import React, { useEffect, useRef } from 'react';

/** Native modal keeps keyboard focus inside and restores it when closed. */
export default function AttendanceDialog({ children, label, onClose, busy = false, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={`m-auto max-h-[98dvh] w-full ${wide ? 'max-w-6xl' : 'max-w-lg'} border-0 bg-transparent p-4 backdrop:bg-black/70`}
    >
      {children}
    </dialog>
  );
}
