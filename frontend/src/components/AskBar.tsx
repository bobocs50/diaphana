import { useState } from "react";
import { MAX_TEXT_CHARS } from "../api/types";

const EXAMPLES = ["explain a torn ACL", "how does the heart pump blood", "what happens in a heart attack"];

export function AskBar({ busy, onAsk }: { busy: boolean; onAsk: (text: string) => void }) {
  const [text, setText] = useState("");
  const submit = (value: string) => {
    const t = value.trim();
    if (t && !busy) onAsk(t);
  };
  return (
    <section className="ask" aria-label="Ask a question">
      <form
        className="ask-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <label className="sr-only" htmlFor="ask-input">
          Ask anything about the human body
        </label>
        <input
          id="ask-input"
          className="ask-input"
          type="text"
          placeholder="Ask anything about the human body"
          value={text}
          maxLength={MAX_TEXT_CHARS}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()}>
          {busy ? "Planning…" : "Explain"}
        </button>
      </form>
      <div className="chips" aria-label="Examples">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            className="chip chip-button"
            disabled={busy}
            onClick={() => {
              setText(ex);
              submit(ex);
            }}
          >
            {ex}
          </button>
        ))}
      </div>
    </section>
  );
}
