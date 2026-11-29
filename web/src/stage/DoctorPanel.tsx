import { Glass } from "../kit";
import { LAYERS, changed, type Layer, type Layers } from "./kneeLayers";
import styles from "./DoctorPanel.module.css";

export type DoctorPanelProps = {
  layers: Layers;
  onLayer: (layer: Layer, on: boolean) => void;
  /** How far the knee is pulled apart, 0 to 1. */
  apart: number;
  onApart: (apart: number) => void;
  onShowAll: () => void;
  /** Parts the doctor hid with a click, which `Show all` brings back too. */
  partsHidden: boolean;
  /** Whether the stage moves on the doctor's words, and its switch: a mic, nothing written (captain, D-031). */
  voice?: { on: boolean; onToggle: () => void };
};

// The doctor's hands on the knee (D-040; captain, 2026-11-29): pull it apart, switch groups off and on, while
// the animation plays or stands still, so the doctor examines the knee instead of watching a film.
export function DoctorPanel({ layers, onLayer, apart, onApart, onShowAll, partsHidden, voice }: DoctorPanelProps) {
  return (
    <Glass className={styles.panel}>
      {voice && (
        <button type="button" className={styles.mic} aria-pressed={voice.on} aria-label="Follow the doctor's words" onClick={voice.onToggle}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" />
            <path d="M3.2 7.6a4.8 4.8 0 0 0 9.6 0M8 12.4v2.1" />
            {!voice.on && <path d="M2.5 2.5l11 11" />}
          </svg>
        </button>
      )}
      <label className={styles.apart}>
        <span>Pull apart</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={apart}
          onChange={(e) => onApart(Number(e.target.value))}
          className={styles.range}
        />
      </label>
      <ul className={styles.layers}>
        {LAYERS.map((l) => (
          <li key={l.id}>
            <button type="button" className={styles.layer} aria-pressed={layers[l.id]} onClick={() => onLayer(l.id, !layers[l.id])}>
              <i aria-hidden="true" />
              {l.label}
            </button>
          </li>
        ))}
      </ul>
      {(changed(layers, apart) || partsHidden) && (
        <button type="button" className={styles.showAll} onClick={onShowAll}>Show all</button>
      )}
    </Glass>
  );
}
