import { useLayoutEffect, useRef } from 'react';

import type { ReactNode } from 'react';

interface DialogProps {
  /** Accessible name. */
  label: string;
  /** Id of the element that gets focus on closing when a link, not a click, opened the dialog. */
  opener?: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A modal on the native `<dialog>`: open while mounted. Focus is kept inside,
 * Escape and a click on the backdrop close it, and focus returns to the opener.
 */
function Dialog({ label, opener, className = '', onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  // A layout effect, because closing hands focus back only while the element is in the page.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (opener && document.activeElement === document.body) {
      document.getElementById(opener)?.focus({ preventScroll: true });
    }
    dialog?.showModal();
    return () => dialog?.close();
  }, [opener]);

  return (
    <dialog
      ref={ref}
      className={`cyber-dialog cyber-dialog--lg ${className}`.trim()}
      aria-label={label}
      closedby="any"
      onClose={(event) => {
        // StrictMode closes and reopens it; that close event arrives late.
        if (!event.currentTarget.open) {
          onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}

export default Dialog;
