import type { ElementType, HTMLAttributes, ReactNode } from "react";
import styles from "./DataCard.module.css";

export type DataCardProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  /** Nothing in it yet: the dashed card of frontend_references/16. */
  dashed?: boolean;
  /** The card the stage is pointing at. */
  selected?: boolean;
  children?: ReactNode;
};

// The darker violet glass that numbers and topics sit on (docs/FRONTEND.md 4, frontend_references/03, 16).
export function DataCard({ as: Tag = "div", dashed = false, selected = false, className, ...rest }: DataCardProps) {
  const cls = [styles.card, dashed && styles.dashed, selected && styles.selected, className].filter(Boolean).join(" ");
  // A card that is a button must never submit a form it happens to sit in.
  return <Tag className={cls} {...(Tag === "button" ? { type: "button" } : {})} {...rest} />;
}
