import type { HTMLAttributes, ReactNode } from 'react';

type Props = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title?: ReactNode;
  /** Extra information at the right end of the header band. */
  aside?: ReactNode;
  /** Coloured frame: a team, or gold for "this is what counts now" (ui-spec §2.4). */
  accent?: 'gold' | 'blue' | 'red';
};

/** The violet header band, for panels that are not a plain <Panel>. */
export function PanelHead({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  return (
    <div className="panel__head">
      <h2 className="panel__title">{title}</h2>
      {aside && <div className="panel__aside">{aside}</div>}
    </div>
  );
}

/** Closes a floating window from its header band. */
export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="panel__close" aria-label={label} onClick={onClick}>
      ×
    </button>
  );
}

export function Panel({ title, aside, accent, className, children, ...rest }: Props) {
  const classes = ['panel', accent ? `panel--${accent}` : '', className].filter(Boolean).join(' ');
  return (
    <section className={classes} {...rest}>
      {title && <PanelHead title={title} aside={aside} />}
      {children}
    </section>
  );
}
