import type { ReactNode } from 'react';
import { en } from '../../i18n/en';
import { Button } from './button';

/** Top of a page: its number and name ("No. 02 — Play"), a serif title and the way back. */
export function PageHead({
  eyebrow,
  title,
  aside,
  actions,
  onBack,
}: {
  eyebrow: string;
  title: string;
  /** Small extra beside the title, such as the chosen mode. */
  aside?: ReactNode;
  /** Buttons at the right end, in place of the Back button. */
  actions?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <header className="page-head">
      <div>
        <p className="page-head__eyebrow">{eyebrow}</p>
        <div className="page-head__row">
          <h1 title={title}>{title}</h1>
          {aside}
        </div>
      </div>
      {actions ?? (
        <Button variant="secondary" onClick={onBack}>
          {en.common.back}
        </Button>
      )}
    </header>
  );
}
