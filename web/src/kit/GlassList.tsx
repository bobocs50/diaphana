import { Fragment, useId, useState, type HTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE } from "./easing";
import glassStyles from "./Glass.module.css";
import menu from "./GlassMenu.module.css";
import styles from "./GlassList.module.css";

export type GlassListRow = {
  id: string;
  icon?: ReactNode;
  label: string;
  /** Shown on the right. */
  value?: string;
  /** A second, quieter line under the label. */
  note?: string;
  /** Draws a hairline above the row. */
  apart?: boolean;
};

export type GlassListProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title: string;
  /** Faint mono text on the right of the header: a count, or "SAMPLE". */
  counter?: string;
  /** What the card is about, as its own line under the header: a name. It is a title, not a row. */
  lead?: string;
  rows?: GlassListRow[];
  /** The row under the pointer, or null when it has left the rows. */
  onRowHover?: (id: string | null) => void;
  /** Anything that is not a row, under the rows: a picture, a strip of them. */
  children?: ReactNode;
};

// The home menu's card with nothing to press: the same glass, header and rows (it wears GlassMenu's own
// sheet, so the two cannot drift apart), for panels that only tell. One card style across the stage.
// Nothing here is a button, so nothing is filled like one: the row under the pointer gets a soft highlight
// that glides from row to row, and the card lifts a hair.
export function GlassList({ title, counter, lead, rows = [], onRowHover, children, className, ...rest }: GlassListProps) {
  const [over, setOver] = useState<string | null>(null);
  const still = useReducedMotion() ?? false;
  const pill = useId();
  const point = (id: string | null) => {
    setOver(id);
    onRowHover?.(id);
  };
  return (
    <div className={[glassStyles.glass, menu.menu, styles.list, className].filter(Boolean).join(" ")} role="group" aria-label={title} {...rest}>
      <div className={menu.head}>
        <span>{title}</span>
        {counter && <span className={menu.counter}>{counter}</span>}
      </div>
      {lead && <p className={styles.lead}>{lead}</p>}
      <div className={styles.rows} onPointerLeave={() => point(null)}>
        {rows.map((row) => (
          <Fragment key={row.id}>
            {row.apart && <hr className={menu.rule} />}
            <div className={[menu.row, styles.row, row.note && styles.tall].filter(Boolean).join(" ")} onPointerEnter={(e) => { if (e.pointerType === "mouse") point(row.id); }}>
              <AnimatePresence>
                {over === row.id && (
                  <motion.span
                    layoutId={pill}
                    className={styles.over}
                    aria-hidden="true"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    // The glide is the movement; with reduced motion the highlight is simply on the row.
                    transition={still ? { duration: 0 } : { duration: 0.18, ease: EASE }}
                  />
                )}
              </AnimatePresence>
              {row.icon && <span className={menu.icon} aria-hidden="true">{row.icon}</span>}
              <span className={menu.label}>
                {row.label}
                {row.note && <span className={styles.note}>{row.note}</span>}
              </span>
              {row.value && <span className={menu.value}>{row.value}</span>}
            </div>
          </Fragment>
        ))}
      </div>
      {children}
    </div>
  );
}
