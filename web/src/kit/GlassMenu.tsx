import { Fragment, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import glassStyles from "./Glass.module.css";
import styles from "./GlassMenu.module.css";

export type GlassMenuRow = {
  id: string;
  icon: ReactNode;
  label: string;
  /** Shown on the right; a row without one gets a chevron. */
  value?: string;
  /** Draws a hairline above the row: it is a way round the rows before it, not one of them. */
  apart?: boolean;
};

export type GlassMenuProps = {
  title: string;
  /** Faint mono text on the right of the header, such as "1 / 2". */
  counter?: string;
  rows: GlassMenuRow[];
  focused: string;
  onFocus: (id: string) => void;
  onActivate: (id: string) => void;
  className?: string;
};

// The liquid-glass list of frontend_references/20: a faint header, rows of icon + label + value, the focused
// row a solid white pill. Arrow keys move the focus, Enter or a tap takes the row.
export function GlassMenu({ title, counter, rows, focused, onFocus, onActivate, className }: GlassMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // While the keyboard is in the menu, the DOM focus follows the white row, so Enter lands on the row the
  // eye is on: also when the caller moves it (a taken step hands the focus to the next one).
  useEffect(() => {
    const menu = ref.current;
    if (!menu || !menu.contains(document.activeElement)) return;
    const row = menu.querySelector<HTMLButtonElement>(`[data-row="${CSS.escape(focused)}"]`);
    if (row && row !== document.activeElement) row.focus({ preventScroll: true });
  }, [focused]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const at = rows.findIndex((r) => r.id === focused);
    onFocus(rows[(at + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length].id);
  };
  return (
    <div ref={ref} className={[glassStyles.glass, styles.menu, className].filter(Boolean).join(" ")} role="group" aria-label={title} onKeyDown={onKeyDown}>
      <div className={styles.head}>
        <span>{title}</span>
        {counter && <span className={styles.counter}>{counter}</span>}
      </div>
      {rows.map((row) => (
        <Fragment key={row.id}>
        {row.apart && <hr className={styles.rule} />}
        <button
          type="button"
          data-row={row.id}
          className={[styles.row, row.id === focused && styles.focused].filter(Boolean).join(" ")}
          aria-current={row.id === focused ? "true" : undefined}
          onFocus={() => onFocus(row.id)}
          onPointerEnter={() => onFocus(row.id)}
          onClick={() => onActivate(row.id)}
        >
          <span className={styles.icon} aria-hidden="true">{row.icon}</span>
          <span className={styles.label}>{row.label}</span>
          {row.value ? <span className={styles.value}>{row.value}</span> : <ChevronRight className={styles.value} size={14} strokeWidth={1.8} aria-hidden="true" />}
        </button>
        </Fragment>
      ))}
    </div>
  );
}
