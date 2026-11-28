import { describe, expect, it } from "vitest";
import { boardReducer, bodyMarks, initialBoard, type BoardState } from "./boardState";

const drawn: BoardState = boardReducer(initialBoard, { type: "drawDone", svgText: "<svg/>", source: "sample", seconds: null });

describe("boardReducer", () => {
  it("tapping toggles a colour and switching colour keeps the note", () => {
    let s = boardReducer(drawn, { type: "tap", partId: "left-atrium", kind: "damaged" });
    s = boardReducer(s, { type: "note", partId: "left-atrium", note: "flutters" });
    s = boardReducer(s, { type: "tap", partId: "left-atrium", kind: "important" });
    expect(s.marks["left-atrium"]).toMatchObject({ kind: "important", note: "flutters", source: "doctor" });
    s = boardReducer(s, { type: "tap", partId: "left-atrium", kind: "important" });
    expect(s.marks["left-atrium"]).toBeUndefined();
  });

  it("a live mark never overrides the doctor's own tap", () => {
    let s = boardReducer(drawn, { type: "tap", partId: "aorta", kind: "important" });
    s = boardReducer(s, {
      type: "live",
      update: { marks: [{ partId: "aorta", kind: "damaged" }, { partId: "septum", kind: "unknown-kind" }] },
    });
    expect(s.marks.aorta.kind).toBe("important");
    expect(s.marks.septum).toMatchObject({ kind: "important", source: "live" });
  });

  it("a new drawing drops the doctor's marks but keeps what the transcript heard", () => {
    let s = boardReducer(drawn, { type: "tap", partId: "aorta", kind: "damaged" });
    s = boardReducer(s, { type: "live", update: { marks: [{ partId: "left-atrium", kind: "damaged" }] } });
    s = boardReducer(s, { type: "drawDone", svgText: "<svg/>", source: "f13", seconds: 4 });
    expect(Object.keys(s.marks)).toEqual(["left-atrium"]);
  });

  it("the board is frozen after sending", () => {
    const s = boardReducer(drawn, { type: "sent" });
    expect(boardReducer(s, { type: "tap", partId: "aorta", kind: "damaged" })).toBe(s);
  });

  it("the 3D body gets marks, circled parts as info, and atlas names when given", () => {
    let s = boardReducer(drawn, { type: "ring", points: [[0, 0], [1, 0], [1, 1]], partIds: ["aorta", "septum"] });
    s = boardReducer(s, { type: "tap", partId: "aorta", kind: "damaged" });
    s = boardReducer(s, { type: "live", update: { atlasNames: { septum: "Interventricular septum" } } });
    expect(bodyMarks(s)).toEqual(
      expect.arrayContaining([
        { part: "aorta", kind: "damaged" },
        { part: "Interventricular septum", kind: "info" },
      ]),
    );
  });
});
