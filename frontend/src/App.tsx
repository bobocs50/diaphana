import { useEffect, useMemo, useState } from "react";
import { AskBar } from "./components/AskBar";
import { PictureCard } from "./components/PictureCard";
import { PlanCard } from "./components/PlanEditor";
import { useExplain } from "./lib/useExplain";
import { AnatomyViewer, type ViewerSource } from "./viewer/AnatomyViewer";

export function App({ mock }: { mock: boolean }) {
  const { phase, plan, slots, problem, explain, editPicture, redraw, dismissProblem } = useExplain();
  const [viewerId, setViewerId] = useState<string | null>(null);

  const order = plan?.order ?? [];
  // A side view (D-016) belongs to the picture it measures: it shares that picture's
  // number and sits next to it. One whose front picture is missing stands alone.
  const sideOf = (id: string) => {
    const of = slots[id]?.picture.side_of;
    return of && of !== id && slots[of] ? of : null;
  };
  const mains = order.filter((id) => !sideOf(id));
  const sidesOf = (id: string) => order.filter((s) => sideOf(s) === id);
  const display = mains.flatMap((id) => [id, ...sidesOf(id)]);
  const number = (id: string) => mains.indexOf(sideOf(id) ?? id);
  const with3d = order.filter((id) => !slots[id]?.picture.side_of && slots[id]?.status?.glb_url && slots[id]?.status?.manifest);
  // One viewer, one WebGL context: the first finished model shows until the user picks another.
  const activeId = viewerId && with3d.includes(viewerId) ? viewerId : with3d[0] ?? null;
  const active = activeId ? slots[activeId]?.status : null;

  useEffect(() => {
    if (phase === "planning") setViewerId(null);
  }, [phase]);

  const source = useMemo<ViewerSource | null>(
    () =>
      active?.glb_url && active.manifest
        ? {
            key: `${active.id}:${active.svg_id}`,
            glbUrl: active.glb_url,
            manifest: active.manifest,
            svgId: active.svg_id || null,
            svgUrl: active.svg_url,
            mock: active.mock,
            layout: active.layout ?? null,
          }
        : null,
    // Rebuilt only when the shown model changes, not on every poll.
    [active?.id, active?.svg_id, active?.glb_url, active?.manifest, active?.svg_url, active?.mock, active?.layout],
  );

  return (
    <div className="page">
      <header className="masthead">
        <div className="brand">
          <span className="mark" aria-hidden>
            <svg viewBox="0 0 24 24" width="18" height="18">
              <circle cx="12" cy="5.5" r="3" fill="currentColor" />
              <path d="M5 11c2.2-1 4.5-1.4 7-1.4s4.8.4 7 1.4l-.6 1.8c-1.6-.6-3.2-.9-4.6-1v10.2h-2.1v-5.2h-.4V22H9.2V11.8c-1.4.1-3 .4-4.6 1z" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-name">Body Explained</span>
          {mock && <span className="badge-sample">Sample data</span>}
        </div>
        <span className="eyebrow">Pictures and 3D for any question about the body</span>
      </header>

      <main>
        <h1 className="headline">What would you like to understand?</h1>
        <AskBar busy={phase === "planning"} onAsk={explain} />

        {problem && (
          <div className="notice" role="alert">
            <span>{problem.message}</span>
            <span className="notice-actions">
              <button type="button" className="btn btn-small btn-primary" onClick={problem.retry}>
                Try again
              </button>
              <button type="button" className="btn btn-small btn-quiet" onClick={dismissProblem}>
                Dismiss
              </button>
            </span>
          </div>
        )}

        {phase === "planning" && (
          <section className="section">
            <p className="muted planning-line">
              <span className="pulse" aria-hidden /> Planning the pictures that explain this best…
            </p>
          </section>
        )}

        {plan && (
          <>
            <section className="section" aria-labelledby="plan-title">
              <div className="section-head">
                <h2 id="plan-title">The plan</h2>
                {plan.mock && <span className="badge-sample">Sample data</span>}
                <span className="muted small">{plan.topic}</span>
              </div>
              <div className="grid">
                {mains.map((id, i) =>
                  slots[id] ? (
                    <PlanCard key={id} index={i} picture={slots[id].picture} busy={phase !== "ready"} onEdit={editPicture} onRedraw={redraw}>
                      {sidesOf(id).map((sid) => (
                        <PlanCard key={sid} index={i} picture={slots[sid].picture} busy={phase !== "ready"} onEdit={editPicture} onRedraw={redraw} side />
                      ))}
                    </PlanCard>
                  ) : null,
                )}
              </div>
            </section>

            <section className="section" aria-labelledby="pictures-title">
              <div className="section-head">
                <h2 id="pictures-title">Pictures</h2>
              </div>
              <div className="grid">
                {display.map((id) => {
                  const s = slots[id]?.status;
                  return s ? (
                    <PictureCard
                      key={id}
                      index={number(id)}
                      status={s}
                      sideOf={slots[id].picture.side_of ?? null}
                      slotId={id}
                      onRedraw={redraw}
                      hasViewer={with3d.includes(id)}
                      viewerActive={activeId === id}
                      onShow3d={() => {
                        setViewerId(id);
                        document.getElementById("viewer")?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    />
                  ) : null;
                })}
              </div>
            </section>

            {source && (
              <section className="section" id="viewer" aria-labelledby="viewer-title">
                <div className="section-head">
                  <h2 id="viewer-title">Explore in 3D</h2>
                  {with3d.length > 1 && (
                    <div className="segmented" role="tablist" aria-label="Choose a model">
                      {with3d.map((id) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={id === activeId}
                          className={id === activeId ? "is-on" : ""}
                          onClick={() => setViewerId(id)}
                        >
                          Picture {number(id) + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <AnatomyViewer source={source} />
              </section>
            )}
          </>
        )}
      </main>

      <footer className="page-foot muted small">
        Not medical advice. Pictures are generated to help you understand; ask your doctor about your own body.
      </footer>
    </div>
  );
}
