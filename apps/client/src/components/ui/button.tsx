import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Smaller height for rows and toolbars; ui-spec §2.4 gives the default. */
  size?: 'normal' | 'small';
};

/** ui-spec §2.4: Primary (light fill, arrow at the right end) and Secondary (thin outline). */
export function Button({ variant = 'primary', size = 'normal', className, ...rest }: Props) {
  const classes = ['btn', `btn--${variant}`, size === 'small' ? 'btn--small' : '', className]
    .filter(Boolean)
    .join(' ');
  return <button type="button" className={classes} {...rest} />;
}
