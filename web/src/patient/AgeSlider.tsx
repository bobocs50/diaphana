import type { CSSProperties } from "react";
import { Eyebrow } from "../kit";
import { LEVELS, LEVEL_LABEL, type Level } from "./sample";
import styles from "./AgeSlider.module.css";

// One slider restyles the same board from picture book to senior (docs/PRODUCT.md 4.2).
export function AgeSlider({ value, onChange }: { value: Level; onChange: (level: Level) => void }) {
  const index = LEVELS.indexOf(value);
  return (
    <label className={styles.slider}>
      <Eyebrow>Read it as</Eyebrow>
      <input
        type="range"
        min={0}
        max={LEVELS.length - 1}
        step={1}
        value={index}
        aria-valuetext={LEVEL_LABEL[value]}
        style={{ "--fill": `${(index / (LEVELS.length - 1)) * 100}%` } as CSSProperties}
        onChange={(e) => onChange(LEVELS[Number(e.target.value)])}
      />
      <span className={styles.ticks} aria-hidden="true">
        {LEVELS.map((l) => (
          <span key={l} className={l === value ? styles.on : undefined}>{LEVEL_LABEL[l]}</span>
        ))}
      </span>
    </label>
  );
}
