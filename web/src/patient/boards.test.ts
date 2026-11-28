import { describe, expect, it } from "vitest";
import { addBoard, checkBoard, childrenOf, currentBoard, goTo, pathTo, startTree, type Board } from "./boards";

const make = (boardId: string, parentId: string | null): Board => ({
  boardId, parentId, kind: parentId ? "why" : "home", about: parentId ? "why" : "home", question: boardId,
  level: "adult", svg: null, parts: [], focus: null, source: { kind: "text" }, check: { ok: true, notes: [] },
});

describe("board map", () => {
  it("adds each board under the one it came from and makes it current", () => {
    let t = startTree(make("home", null));
    t = addBoard(t, make("why", "home"));
    t = addBoard(t, make("simpler", "why"));
    expect(currentBoard(t).boardId).toBe("simpler");
    expect(childrenOf(t, "home").map((b) => b.boardId)).toEqual(["why"]);
    expect(pathTo(t, "simpler").map((b) => b.boardId)).toEqual(["home", "why", "simpler"]);
  });

  it("goes back to a board without dropping the others", () => {
    let t = addBoard(startTree(make("home", null)), make("why", "home"));
    t = goTo(t, "home");
    expect(currentBoard(t).boardId).toBe("home");
    expect(t.boards).toHaveLength(2);
    expect(goTo(t, "missing")).toBe(t);
  });
});

describe("board check", () => {
  const parts = [{ id: "aorta", label: "Aorta" }];
  it("passes a drawing with parts and the asked-for focus", () => {
    expect(checkBoard("<svg/>", parts, "aorta").ok).toBe(true);
  });
  it("withholds a drawing without parts or without the focus", () => {
    expect(checkBoard("<svg/>", [], null).ok).toBe(false);
    expect(checkBoard("<svg/>", parts, "left-atrium").notes).toEqual(["The drawing does not show left-atrium"]);
  });
  it("lets a words-only board through", () => {
    expect(checkBoard(null, [], null).ok).toBe(true);
  });
});
