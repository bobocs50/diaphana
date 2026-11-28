import { Fragment, type HTMLAttributes, type PointerEvent, type ReactNode } from "react";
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
  /** What stands in the card while it has no rows yet. */
  empty?: string;
  /** The row under the pointer, or null when it has left the rows. */
  onRowHover?: (id: string | null) => void;
  /** Anything that is not a row, under the rows: a picture, a strip of them. */
  children?: ReactNode;
};

// The home menu's card with nothing to press: the same glass, header and rows (it wears GlassMenu's own
// sheet, so the two cannot drift apart), for panels that only tell. One card style across the stage.
// Nothing here is a button, so nothing moves or fills like one. Under the pointer the glass catches a soft
// light that follows it and its edge grows a little stronger; a row at most darkens its text.
export function GlassList({ title, counter, lead, rows = [], empty, onRowHover, children, className, ...rest }: GlassListProps) {
  // Where the light falls is written straight onto the card: it changes with every pointer event, and a
  // render for each would be work for nothing.
  const light = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--light-x", `${Math.round(e.clientX - box.left)}px`);
    e.currentTarget.style.setProperty("--light-y", `${Math.round(e.clientY - box.top)}px`);
  };
  return (
    <div className={[glassStyles.glass, menu.menu, styles.list, className].filter(Boolean).join(" ")} role="group" aria-label={title} onPointerMove={light} onPointerEnter={light} {...rest}>
      <div className={menu.head}>
        <span>{title}</span>
        {counter && <span className={menu.counter}>{counter}</span>}
      </div>
      {lead && <p className={styles.lead}>{lead}</p>}
      {rows.length === 0 && empty && <p className={styles.empty}>{empty}</p>}
      <div className={styles.rows} onPointerLeave={() => onRowHover?.(null)}>
        {rows.map((row) => (
          <Fragment key={row.id}>
            {row.apart && <hr className={menu.rule} />}
            <div className={[menu.row, styles.row, row.note && styles.tall].filter(Boolean).join(" ")} onPointerEnter={(e) => { if (e.pointerType === "mouse") onRowHover?.(row.id); }}>
              {row.icon && <span className={menu.icon} aria-hidden="true">{row.icon}</span>}
              <span className={[menu.label, styles.label].join(" ")} title={row.note ? undefined : row.label}>
                {row.label}
                {row.note && <span className={styles.note}>{row.note}</span>}
              </span>
              {row.value && <span className={[menu.value, styles.value].join(" ")} title={row.value}>{row.value}</span>}
            </div>
          </Fragment>
        ))}
      </div>
      {children}
    </div>
  );
}
