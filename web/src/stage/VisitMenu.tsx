import { useEffect, useRef, type CSSProperties } from "react";
import { ClipboardList, MonitorPlay, User } from "lucide-react";
import { motion } from "motion/react";
import { DURATION, EASE_ENTER, GlassMenu, type GlassMenuRow } from "../kit";
import { MENU_ROWS, menuCounter, type MenuRow } from "./machine";
import type { Patient } from "./profile";
import styles from "./Home.module.css";

const ICON = { size: 16, strokeWidth: 1.7 } as const;

// What diaphana does, said the way the README says it and held to what is built (docs/FRONTEND.md
// "Redirect" 2): the doctor talks, the named structures are marked on the body, the patient gets a report.
// No medical claim and no number. The lines are broken by hand so each one can arrive on its own.
const HEADLINE = ["What the doctor", "says, shown", "on the body."] as const;
const LEDE = "diaphana listens during the visit, marks what the doctor names on a 3D body, and turns the talk into a report the patient takes home.";
/** The phases after this screen, by the names their own buttons use. */
const STEPS = ["Profile", "Live visit", "Take-home report"] as const;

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
  focused: MenuRow;
  /** true when the menu is come back to after a visit: it arrives at once instead of as an opening. */
  quick?: boolean;
  onFocus: (row: MenuRow) => void;
  onTake: (row: MenuRow) => void;
};

// The first thing on the stage (docs/FRONTEND.md 3.1 "First visit", frontend_references/12 and 20): what
// diaphana does on the left, the body in the middle, the menu that starts a visit on the right.
export function VisitMenu({ patient, focused, quick = false, onFocus, onTake }: VisitMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The keyboard works without a click first: Enter takes the focused row straight away.
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }, []);
  const rows: GlassMenuRow[] = [
    { id: "patient", icon: <User {...ICON} />, label: "Patient", value: patient.sample ? `${patient.name} (sample)` : patient.name },
    { id: "case", icon: <ClipboardList {...ICON} />, label: "Case", value: patient.caseLabel },
    { id: "demo", icon: <MonitorPlay {...ICON} />, label: "Try the demo instead", apart: true },
  ];
  return (
    <div className={styles.home} ref={ref} data-quick={quick}>
      <motion.div className={styles.wordmark} {...LEAVE}><span {...arrive(0, 0)}>diaphana</span></motion.div>
      <motion.section className={styles.hero} aria-label="What diaphana does" {...LEAVE}>
        {/* The focus of the build: orthopaedics, the knee first (D-017) */}
        <p {...arrive(100, 8, styles.eyebrow)}>Orthopaedics · Knee demo</p>
        <h1 className={styles.headline}>
          {HEADLINE.map((line, i) => (
            <span key={line} {...arrive(180 + i * 90, 20, styles.line)}>{line} </span>
          ))}
        </h1>
        <p {...arrive(500, 12, styles.lede)}>{LEDE}</p>
        <ol {...arrive(600, 12, styles.steps)} aria-label="The steps of a visit">
          {STEPS.map((step, i) => (
            <li key={step}><span className={styles.stepNo} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>{step}</li>
          ))}
        </ol>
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
        <motion.div {...LEAVE}>
          <p {...arrive(900, 6, styles.hints)}>
            <span><kbd>↑</kbd><kbd>↓</kbd>Choose</span>
            <span><kbd>↵</kbd>Open</span>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
