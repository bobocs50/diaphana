import { useEffect, useRef, type CSSProperties } from "react";
import { ClipboardList, MonitorPlay, Repeat, User } from "lucide-react";
import { motion } from "motion/react";
import { DURATION, EASE_ENTER, GlassMenu, type GlassMenuRow } from "../kit";
import { MENU_ROWS, menuCounter, type MenuRow } from "./machine";
import type { Patient } from "./profile";
import lockup from "../assets/diaphana-lockup.svg";
import styles from "./Home.module.css";

const ICON = { size: 16, strokeWidth: 1.7 } as const;

// The team's own line, from the top of the README: nothing is said here that the README does not say.
// One sentence a line, so each can arrive on its own. No other words on this screen (decided by Philipp).
const HEADLINE = ["Doctors explain once.", "Patients see through."] as const;

function isRow(id: string): id is MenuRow {
  return (MENU_ROWS as readonly string[]).includes(id);
}

/** When a piece of the home screen arrives, in ms after the first frame, and how far it rises. The
 * entrance is a CSS animation (Home.module.css "arrive"): the 3D scene sets itself up in these same
 * moments, and an animation run from script would wait for it and fall out of step with the rest. */
function arrive(wait: number, lift = 12, className = "") {
  return { className: `${className} ${styles.arrive}`.trim(), style: { "--wait": `${wait}ms`, "--lift": `${lift}px` } as CSSProperties };
}
/** Leaving is one quick fade, so the next phase never waits (docs/FRONTEND.md 4). */
const LEAVE = { initial: false, exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } } } as const;

export type VisitMenuProps = {
  patient: Patient;
  /** The other sample case, offered as a row of its own. */
  other?: Patient;
  focused: MenuRow;
  /** true when the menu is come back to after a visit: it arrives at once instead of as an opening. */
  quick?: boolean;
  onFocus: (row: MenuRow) => void;
  onTake: (row: MenuRow) => void;
};

// The first thing on the stage (docs/FRONTEND.md 3.1 "First visit", frontend_references/12 and 20): one
// line on the left, the body in the middle, the menu that starts a visit on the right.
export function VisitMenu({ patient, other, focused, quick = false, onFocus, onTake }: VisitMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The keyboard works without a click first: Enter takes the focused row straight away.
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }, []);
  const rows: GlassMenuRow[] = [
    { id: "patient", icon: <User {...ICON} />, label: "Patient", value: patient.sample ? `${patient.name} (sample)` : patient.name },
    { id: "case", icon: <ClipboardList {...ICON} />, label: "Case", value: patient.caseLabel },
    { id: "demo", icon: <MonitorPlay {...ICON} />, label: "Try the demo instead", apart: true },
    ...(other ? [{ id: "other", icon: <Repeat {...ICON} />, label: "Other sample", value: `${other.name}, ${other.caseLabel.toLowerCase()}` }] : []),
  ];
  return (
    <div className={styles.home} ref={ref} data-quick={quick}>
      <motion.div className={styles.wordmark} {...LEAVE}><span {...arrive(0, 0)}><img className={styles.lockup} src={lockup} alt="diaphana" /></span></motion.div>
      <motion.section className={styles.hero} {...LEAVE}>
        <h1 className={styles.headline}>
          {HEADLINE.map((line, i) => (
            <span key={line} {...arrive(180 + i * 110, 20, styles.line)}>{line} </span>
          ))}
        </h1>
      </motion.section>
      <div className={styles.side}>
        <div className={styles.menu}>
          <GlassMenu
            title="New visit"
            counter={menuCounter(focused)}
            rows={rows}
            focused={focused}
            onFocus={(id) => isRow(id) && onFocus(id)}
            onActivate={(id) => isRow(id) && onTake(id)}
          />
        </div>
      </div>
    </div>
  );
}
