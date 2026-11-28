import { memo } from "react";
import { MAX_REQUEST_CHARS, PICTURE_KINDS, type Picture, type PictureKind } from "../api/types";

interface Props {
  index: number;
  picture: Picture;
  busy: boolean;
  onEdit: (id: string, patch: Partial<Picture>) => void;
  onRedraw: (id: string) => void;
}

export const PlanCard = memo(function PlanCard({ index, picture, busy, onEdit, onRedraw }: Props) {
  const fieldId = `req-${picture.id}`;
  return (
    <article className="card plan-card">
      <header className="card-head">
        <span className="index">{index + 1}</span>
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
        {picture.make_3d && <span className="tag">3D</span>}
      </header>
      <label className="field-label" htmlFor={fieldId}>
        What to draw
      </label>
      <textarea
        id={fieldId}
        className="textarea"
        rows={3}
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
      {picture.purpose && <p className="purpose">{picture.purpose}</p>}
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
          Redraw
        </button>
      </div>
    </article>
  );
});
