import { describe, expect, it } from "vitest";
import { frameAt, hasVisit, poseMoved, sampleRecording, tighten, type Recording } from "./recording";

const ACL = { part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament", at: 8 };
const rec: Recording = {
  sample: false,
  duration: 40,
  lines: [{ at: 2, id: 0, text: "Hello.", said: 1 }, { at: 9, id: 1, text: "The ACL is torn.", said: 8 }, { at: 30, id: 2, text: "The menisci look fine.", said: 29 }],
  changes: [
    { at: 0, key: "step", value: "mark" },
    { at: 10, key: "marked", value: [ACL] },
    { at: 12, key: "step", value: "live" },
    { at: 13, key: "pose", value: { at: [0.2, 0.5, 0.5], look: [0.09, 0.44, 0] } },
    { at: 15, key: "hidden", value: ["muscle"] },
    { at: 16, key: "apart", value: 0.4 },
    { at: 18, key: "pose", value: { at: [0.5, 0.5, 0.1], look: [0.09, 0.44, 0] } },
    { at: 20, key: "apart", value: 0 },
    { at: 21, key: "hidden", value: [] },
  ],
};

describe("frameAt", () => {
  it("starts with nothing said and nothing shown", () => {
    expect(frameAt(rec, 1)).toEqual({ step: "mark", lines: [], marked: [], route: null, hidden: null, apart: 0, camera: null });
  });

  it("has every sentence said so far, and not one that is still to come", () => {
    expect(frameAt(rec, 9).lines.map((l) => l.id)).toEqual([0, 1]);
    expect(frameAt(rec, 8.99).lines.map((l) => l.id)).toEqual([0]);
  });

  it("shows a mark from the moment it was made", () => {
    expect(frameAt(rec, 9.9).marked).toEqual([]);
    expect(frameAt(rec, 10).marked).toEqual([ACL]);
  });

  it("holds each thing at its newest value: the step, the switches, the pull-apart, the camera", () => {
    expect(frameAt(rec, 17)).toMatchObject({ step: "live", hidden: ["muscle"], apart: 0.4, camera: { at: 13 } });
    expect(frameAt(rec, 19).camera).toEqual({ at: 18, pose: { at: [0.5, 0.5, 0.1], look: [0.09, 0.44, 0] } });
    expect(frameAt(rec, 40)).toMatchObject({ hidden: [], apart: 0 });
  });
});

describe("tighten", () => {
  it("cuts a long silence short and leaves the order and the short gaps alone", () => {
    const t = tighten(rec, 3, 0.5);
    // 2 s of quiet before "Hello" stay; the 7 s before the second sentence and the 9 s before the third become 3.
    expect(t.lines.map((l) => l.at)).toEqual([2.5, 5.5, 20.5]);
    expect(t.changes.map((c) => c.at)).toEqual([0.5, 6.5, 8.5, 9.5, 11.5, 12.5, 14.5, 16.5, 17.5]);
    expect(t.duration).toBe(23.5);
  });

  it("shows the same things in the same order after it", () => {
    const t = tighten(rec);
    const order = (r: Recording) => [...r.lines.map((l) => [l.at, `line ${l.id}`] as const), ...r.changes.map((c) => [c.at, c.key] as const)].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    expect(order(t)).toEqual(order(rec));
    const end = (r: Recording) => { const f = frameAt(r, r.duration); return { ...f, lines: f.lines.map((l) => l.text), camera: f.camera?.pose }; };
    expect(end(t)).toEqual(end(rec));
  });

  it("makes nothing of an empty recording", () => {
    expect(tighten({ sample: false, duration: 90, lines: [], changes: [] }).duration).toBe(0);
  });
});

describe("hasVisit", () => {
  it("needs at least one sentence", () => {
    expect(hasVisit(rec)).toBe(true);
    expect(hasVisit({ ...rec, lines: [] })).toBe(false);
    expect(hasVisit(null)).toBe(false);
  });
});

describe("poseMoved", () => {
  it("is the larger of the camera's move and the move of what it looks at", () => {
    expect(poseMoved({ at: [0, 0, 1], look: [0, 0, 0] }, { at: [0, 0, 1], look: [0, 0, 0] })).toBe(0);
    expect(poseMoved({ at: [0, 0, 1], look: [0, 0, 0] }, { at: [0, 0, 1.5], look: [0, 0.1, 0] })).toBeCloseTo(0.5, 9);
  });
});

describe("sampleRecording", () => {
  const script = [{ at: 1, text: "Hello." }, { at: 8, text: "Your knee has a tear of the ACL." }, { at: 31, text: "The menisci look fine." }];
  const made = sampleRecording(script, 0.5, [
    { when: /ACL/, after: 1, change: { key: "marked", value: [{ part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament" }] } },
    { when: /ACL/, after: 2, change: { key: "step", value: "live" } },
    { when: /menisci/, after: 0.5, change: { key: "view", value: { parts: ["medial_meniscus"], angle: "above" } } },
    { when: /never said/, after: 0, change: { key: "hidden", value: ["muscle"] } },
  ]);

  it("says it is a sample", () => {
    expect(made.sample).toBe(true);
  });

  it("has the script's sentences at the pace given, each with the visit clock it was written with", () => {
    expect(made.lines.map((l) => [l.at, l.said])).toEqual([[0.5, 1], [4, 8], [15.5, 31]]);
  });

  it("puts each cue behind the sentence it goes with, and leaves out a cue whose sentence is not there", () => {
    expect(made.changes.map((c) => [c.at, c.key])).toEqual([[0, "step"], [5, "marked"], [6, "step"], [16, "view"]]);
    expect(frameAt(made, 5).marked).toEqual([{ part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament", at: 8 }]);
  });

  it("ends a little after its last moment", () => {
    expect(made.duration).toBe(19);
  });
});
