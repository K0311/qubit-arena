import { useEffect, useRef, type ReactNode } from 'react';
import { PanelHead } from './panel';

/** Full-screen dim with a centred panel (Leave, gate reference, "waiting for server"). */
export function Modal({
  open,
  title,
  aside,
  wide = false,
  onClose,
  children,
}: {
  open: boolean;
  title?: string;
  /** Extra information at the right end of the header band. */
  aside?: ReactNode;
  /** For the gate reference; the default fits a question and two buttons. */
  wide?: boolean;
  /** Esc closes the modal when this is given. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    // Keyboard players land in the modal, and go back to where they were when it closes.
    const before = document.activeElement;
    body.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className={`modal__body panel${wide ? ' modal__body--wide' : ''}`}
        ref={body}
        tabIndex={-1}
      >
        {title && <PanelHead title={title} aside={aside} />}
        {children}
      </div>
    </div>
  );
}
