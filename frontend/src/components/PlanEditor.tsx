import { memo, type ReactNode } from "react";
import { MAX_REQUEST_CHARS, PICTURE_KINDS, type Picture, type PictureKind } from "../api/types";

interface Props {
  index: number;
  picture: Picture;
  busy: boolean;
  onEdit: (id: string, patch: Partial<Picture>) => void;
  onRedraw: (id: string) => void;
  // A side view (D-016) renders compact, inside the card of the picture it measures,
  // so the plan does not read as two copies of one picture.
  side?: boolean;
  children?: ReactNode;
}

export const PlanCard = memo(function PlanCard({ index, picture, busy, onEdit, onRedraw, side, children }: Props) {
  const fieldId = `req-${picture.id}`;
  const Tag = side ? "section" : "article";
  return (
    <Tag className={side ? "plan-side" : "card plan-card"} aria-label={side ? "Side view of this picture" : undefined}>
      <header className="card-head">
        {side ? <span className="tag tag-quiet">Side view · used to measure depth</span> : <span className="index">{index + 1}</span>}
        <label className="sr-only" htmlFor={`kind-${picture.id}`}>
          Kind of picture
        </label>
        <select
          id={`kind-${picture.id}`}
          className="select"
          value={picture.kind}
          onChange={(e) => onEdit(picture.id, { kind: e.target.value as PictureKind })}
        >
          {PICTURE_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        {picture.make_3d && !side && <span className="tag">3D</span>}
      </header>
      <label className="field-label" htmlFor={fieldId}>
        What to draw
      </label>
      <textarea
        id={fieldId}
        className="textarea"
        rows={side ? 2 : 3}
        maxLength={MAX_REQUEST_CHARS}
        value={picture.request}
        onChange={(e) => onEdit(picture.id, { request: e.target.value })}
        onKeyDown={(e) => {
          // Enter alone keeps typing natural; Cmd/Ctrl+Enter redraws without the mouse.
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && picture.request.trim()) onRedraw(picture.id);
        }}
      />
      <div className="count">
        {picture.request.length} / {MAX_REQUEST_CHARS}
      </div>
      {picture.purpose && !side && <p className="purpose">{picture.purpose}</p>}
      {picture.structures.length > 0 && (
        <ul className="chips small" aria-label="Structures">
          {picture.structures.map((s) => (
            <li key={s} className="chip chip-static">
              {s}
            </li>
          ))}
        </ul>
      )}
      <div className="card-actions">
        <button
          type="button"
          className="btn btn-quiet"
          disabled={!picture.request.trim()}
          onClick={() => onRedraw(picture.id)}
          title={busy ? "Starts a fresh drawing of this picture only" : undefined}
        >
          {side ? "Redraw side view" : "Redraw"}
        </button>
      </div>
      {children}
    </Tag>
  );
});
