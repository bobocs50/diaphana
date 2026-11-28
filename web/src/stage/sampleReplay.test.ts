import { describe, expect, it } from "vitest";
import { KNEE_IDS } from "../body3d/atlas";
import { frameAt } from "./recording";
import { SAMPLE_SCRIPT } from "./sample";
import { SAMPLE_CUES, SAMPLE_RECORDING } from "./sampleReplay";

describe("the sample recording", () => {
  it("says it is a sample and holds every sentence of the sample script, in order", () => {
    expect(SAMPLE_RECORDING.sample).toBe(true);
    expect(SAMPLE_RECORDING.lines.map((l) => l.text)).toEqual(SAMPLE_SCRIPT.map((l) => l.text));
  });

  it("only names structures the knee pack has", () => {
    for (const cue of SAMPLE_CUES) {
      const ids = cue.change.key === "marked" ? cue.change.value.map((m) => m.id) : cue.change.key === "view" ? cue.change.value.parts : [];
      for (const id of ids) expect(KNEE_IDS.has(id), id).toBe(true);
    }
  });

  it("has every cue's sentence in the script, so none is silently dropped", () => {
    for (const cue of SAMPLE_CUES) expect(SAMPLE_SCRIPT.some((l) => cue.when.test(l.text)), String(cue.when)).toBe(true);
    expect(SAMPLE_RECORDING.changes).toHaveLength(SAMPLE_CUES.length + 1);
  });

  it("marks the ligament before the knee opens, and ends on the whole knee with everything back on", () => {
    const marked = SAMPLE_RECORDING.changes.find((c) => c.key === "marked")!, live = SAMPLE_RECORDING.changes.find((c) => c.key === "step" && c.value === "live")!;
    expect(marked.at).toBeLessThan(live.at);
    const end = frameAt(SAMPLE_RECORDING, SAMPLE_RECORDING.duration);
    expect(end.step).toBe("live");
    expect(end.camera?.view).toEqual({ parts: [] });
    expect(end.hidden).not.toContain("muscle");
    expect(end.lines).toHaveLength(SAMPLE_SCRIPT.length);
  });
});
