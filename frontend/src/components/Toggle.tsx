import { cx } from "../lib/format";
import styles from "./Toggle.module.css";

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Renders a compact inline variant (used inside sheets). */
  compact?: boolean;
}

/** Accessible switch row (role="switch", aria-checked). Clicking the label or the track toggles it. */
export function Toggle({ checked, onChange, label, description, disabled = false, compact = false }: ToggleProps) {
  return (
    <div className={cx(styles.row, compact && styles.compact)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={cx(styles.switch, checked && styles.on)}
        onClick={() => onChange(!checked)}
      >
        <span className={styles.thumb} aria-hidden="true" />
      </button>
      <div className={styles.text}>
        <span className={styles.label} onClick={() => !disabled && onChange(!checked)} aria-hidden="true">
          {label}
        </span>
        {description ? <span className={styles.description}>{description}</span> : null}
      </div>
    </div>
  );
}
