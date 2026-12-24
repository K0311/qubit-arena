type Props = {
  label: string;
  /** Small second line under the label. */
  note?: string;
  checked: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
};

export function Toggle({ label, note, checked, onChange, disabled = false }: Props) {
  return (
    <label className={`toggle${disabled ? ' toggle--disabled' : ''}`}>
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`toggle__track${checked ? ' toggle__track--on' : ''}`}
        onClick={() => onChange?.(!checked)}
      >
        <span className="toggle__thumb" />
      </button>
    </label>
  );
}
