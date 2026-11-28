import { Fragment, type HTMLAttributes, type ReactNode } from "react";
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
  /** The one row the card is about: the solid fill the menu gives its focused row. */
  lit?: boolean;
  /** Draws a hairline above the row. */
  apart?: boolean;
};

export type GlassListProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title: string;
  /** Faint mono text on the right of the header: a count, or "SAMPLE". */
  counter?: string;
  rows?: GlassListRow[];
  /** Anything that is not a row, under the rows: a picture, a strip of them. */
  children?: ReactNode;
};

// The home menu's card with nothing to press: the same glass, header and rows (it wears GlassMenu's own
// sheet, so the two cannot drift apart), for panels that only tell. One card style across the stage.
export function GlassList({ title, counter, rows = [], children, className, ...rest }: GlassListProps) {
  return (
    <div className={[glassStyles.glass, menu.menu, styles.list, className].filter(Boolean).join(" ")} role="group" aria-label={title} {...rest}>
      <div className={menu.head}>
        <span>{title}</span>
        {counter && <span className={menu.counter}>{counter}</span>}
      </div>
      {rows.map((row) => (
        <Fragment key={row.id}>
          {row.apart && <hr className={menu.rule} />}
          <div className={[menu.row, styles.row, row.note && styles.tall, row.lit && menu.focused].filter(Boolean).join(" ")}>
            {row.icon && <span className={menu.icon} aria-hidden="true">{row.icon}</span>}
            <span className={menu.label}>
              {row.label}
              {row.note && <span className={styles.note}>{row.note}</span>}
            </span>
            {row.value && <span className={menu.value}>{row.value}</span>}
          </div>
        </Fragment>
      ))}
      {children}
    </div>
  );
}
