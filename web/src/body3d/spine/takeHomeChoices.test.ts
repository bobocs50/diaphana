import { describe, expect, it, vi } from "vitest";
import spinePack from "../../../../server/treatments/spine.json";
import type { TakeHome } from "../../stage/takeHome";
import type { Choice } from "../../stage/treatment";
import { EMPTY_VISIT } from "../../stage/visit";
import { MICRODISCECTOMY, namedAfter, restoredChoices, sheetsFor, spineSheetMotion, spineTreatmentBoards, spineTreatmentFromText } from "./voice";

/** A treatment of the spine pack as GET /api/treatments answers it. */
const wire = (id: string) => {
  const t = spinePack.treatments.find((x) => x.id === id)!;
  return { ...t, steps: t.steps.map((s) => ({ ...s, claims: s.claims.map((c) => ({ ...spinePack.sources[c.source as keyof typeof spinePack.sources], id: c.source, quote: c.quote })) })) };
};
/** The take-home as the server keeps it: JSON, written by the doctor's stage and read on the patient's device. */
const throughServer = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("the lumbar options in the take-home saved for another device", () => {
  // SAMPLE sentences of a doctor, in the order a visit could say them; not anyone's visit.
  const said = ["For now I would suggest staying active and an exercise programme.", "No surgery for now.", "If that does not help, we could talk about a microdiscectomy."];
  const named = said.reduce<{ up: Choice | null; all: readonly Choice[] }>((v, line) => {
    const c = spineTreatmentFromText(line, v.up);
    return c && c.treatment !== v.up?.treatment ? { up: c, all: namedAfter(v.all, c) } : v;
  }, { up: null, all: [] });

  it("comes back in the order discussed, with `choice` the last one named", () => {
    const saved: TakeHome = { visit: EMPTY_VISIT, route: null, choice: named.up, choices: [...named.all], turns: [], mriRead: null, trigger: null };
    const opened = throughServer(saved);
    expect(restoredChoices(opened.choices, opened.choice)).toEqual(named.all);
    expect(named.all.map((c) => c.treatment)).toEqual(["lumbar-exercise", "lumbar-microdiscectomy"]);
    expect(opened.choice?.treatment).toBe("lumbar-microdiscectomy");
  });

  it("opens a save made before the list was kept on its one choice, and with none on nothing", () => {
    expect(restoredChoices(undefined, { treatment: "lumbar-exercise", variant: null, heard: null })).toEqual([{ treatment: "lumbar-exercise", variant: null, heard: null }]);
    expect(restoredChoices(undefined, null)).toEqual([]);
    expect(restoredChoices([], MICRODISCECTOMY)).toEqual([]);
    // A knee visit's choice is not the spine's to bring back.
    expect(restoredChoices(undefined, { treatment: "acl-reconstruction", variant: "hamstring", heard: null })).toEqual([]);
  });

  it("draws one sheet per option on the new device, each script fetched again from the spine pack, with its movement", async () => {
    const opened = throughServer<TakeHome>({ visit: EMPTY_VISIT, route: null, choice: named.up, choices: [...named.all], turns: [], mriRead: null, trigger: null });
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => Response.json(wire(new URL(String(url), "http://x").searchParams.get("treatment")!)));
    try {
      const sheets = await sheetsFor(restoredChoices(opened.choices, opened.choice));
      expect(fetch.mock.calls.map((c) => c[0])).toEqual(["/api/treatments?pack=spine&treatment=lumbar-exercise", "/api/treatments?pack=spine&treatment=lumbar-microdiscectomy"]);
      const boards = spineTreatmentBoards(sheets);
      expect(boards.map((b) => b.title)).toEqual(["Activity and exercise", "How microdiscectomy works"]);
      expect(boards.map((b) => b.steps.map((s) => s.text))).toEqual(spinePack.treatments.map((t) => t.steps.map((s) => s.text)));
      expect(boards.map((b) => b.steps.map((_, at) => spineSheetMotion(b.key, at, sheets)))).toEqual([[null, null], ["remove", "bend"]]);
    } finally {
      fetch.mockRestore();
    }
  });
});
