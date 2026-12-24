import type { ReactNode } from 'react';
import { PanelHead } from './panel';

/** Full-screen dim with a centred panel (Challenge, Result, "waiting for server"). */
export function Modal({
  open,
  title,
  wide = false,
  children,
}: {
  open: boolean;
  title?: string;
  /** For lists such as the gate reference; the default fits a question and two buttons. */
  wide?: boolean;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`modal__body panel${wide ? ' modal__body--wide' : ''}`}>
        {title && <PanelHead title={title} />}
        {children}
      </div>
    </div>
  );
}
