import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, CornerDownLeft } from "lucide-react";
import styles from "./AskPalette.module.css";

/** A question offered under the ask box: what it says there, and what is asked when it is taken. */
export interface Offer { label: string; question: string }

export type AskPaletteProps = {
  /** What stands in the ask box; a tap on a structure in 3D writes a question into it. */
  draft: string;
  /** A question is being answered right now. */
  busy: boolean;
  offers: readonly Offer[];
  onDraft: (text: string) => void;
  /** Ask; `title` is what the slides call the question when that is shorter than what is asked. */
  onAsk: (question: string, title?: string) => void;
};

// The one ask box of the take-home, under the deck (frontend_references/21: the ask palette). At rest it is
// one line. With the keyboard in it, it opens: up to three numbered questions to take with the arrow keys or
// a tap, and the keys that work here. Whatever is asked is answered on the slides above, never in here.
export function AskPalette({ draft, busy, offers, onDraft, onAsk }: AskPaletteProps) {
  const field = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // The offer the arrow keys are on; -1 while the patient's own words are what Enter sends.
  const [chosen, setChosen] = useState(-1);

  const take = (o: Offer) => {
    if (busy) return;
    onAsk(o.question, o.label);
    onDraft("");
    setChosen(-1);
    field.current?.blur();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (chosen >= 0 && offers[chosen]) return take(offers[chosen]);
    const q = draft.trim();
    if (!q) return;
    onAsk(q);
    onDraft("");
    field.current?.blur();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setChosen(-1);
      field.current?.blur();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && offers.length) {
      e.preventDefault();
      const by = e.key === "ArrowDown" ? 1 : -1;
      // From the box down into the offers and back up out of them: the box itself is one of the stops.
      setChosen((at) => Math.min(offers.length - 1, Math.max(-1, at + by)));
    }
  };

  return (
    <form
      className={styles.palette}
      data-open={open}
      onSubmit={submit}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setOpen(false);
        setChosen(-1);
      }}
      onKeyDown={keys}
    >
      <div className={styles.row}>
        <input
          ref={field}
          value={draft}
          onChange={(e) => {
            onDraft(e.target.value);
            setChosen(-1);
          }}
          maxLength={500}
          placeholder="Ask your own question"
          aria-label="Ask your own question"
          aria-expanded={open}
          aria-controls="ask-offers"
          aria-activedescendant={chosen >= 0 ? `ask-offer-${chosen}` : undefined}
          role="combobox"
          aria-autocomplete="none"
          enterKeyHint="send"
        />
        <button type="submit" className={styles.send} disabled={busy || (!draft.trim() && chosen < 0)} aria-label="Ask"><ArrowUp size={16} strokeWidth={2.2} aria-hidden="true" /></button>
      </div>
      <div className={styles.more} inert={!open}>
        <div>
          <ul id="ask-offers" className={styles.offers} role="listbox" aria-label="Questions to take">
            {offers.map((o, i) => (
              <li key={o.label} id={`ask-offer-${i}`} role="option" aria-selected={chosen === i}>
                {/* The keyboard stays in the box: a tap takes the offer without taking the keyboard away first */}
                <button type="button" tabIndex={-1} disabled={busy} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setChosen(i)} onClick={() => take(o)}>
                  <span className={styles.number}>[{i + 1}]</span>
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.hints} aria-hidden="true">
            <span>Choose <kbd><ArrowUp size={11} strokeWidth={2.4} /></kbd><kbd><ArrowDown size={11} strokeWidth={2.4} /></kbd></span>
            <span>Ask <kbd><CornerDownLeft size={11} strokeWidth={2.4} /></kbd></span>
            <span>Close <kbd>Esc</kbd></span>
          </p>
        </div>
      </div>
    </form>
  );
}
