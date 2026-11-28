import { describe, expect, it } from "vitest";
import { findingRows, findingStatus } from "./findingRows";
import type { Finding } from "./visit";

const f = (id: string, kind: Finding["kind"], note = ""): Finding => ({ id, pack: "knee", label: id.replace(/_/g, " "), kind, note });

describe("findingStatus", () => {
  it("is what the doctor said of the structure when that is a word or two", () => {
    expect(findingStatus(f("posterior_cruciate_ligament", "important", "intact"))).toBe("intact");
    expect(findingStatus(f("femoral_cartilage", "important", " looks fine "))).toBe("looks fine");
  });

  it("is the kind of mark when nothing was said, or more than fits a row", () => {
    expect(findingStatus(f("anterior_cruciate_ligament", "damaged"))).toBe("Problem");
    expect(findingStatus(f("patella", "important", "  "))).toBe("Named");
    expect(findingStatus(f("medial_meniscus", "damaged", "small tear at the back"))).toBe("Problem");
  });
});

describe("findingRows", () => {
  it("gives one row a finding, with a hairline above every row but the first", () => {
    const rows = findingRows([f("anterior_cruciate_ligament", "damaged"), f("medial_meniscus", "damaged", "small tear"), f("patella", "important")]);
    expect(rows.map((r) => [r.label, r.value, !!r.apart])).toEqual([["anterior cruciate ligament", "Problem", false], ["medial meniscus", "small tear", true], ["patella", "Named", true]]);
  });

  it("keeps rows apart when two packs have a structure of the same id", () => {
    const rows = findingRows([f("femur", "important"), { ...f("femur", "important"), pack: "body" }]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  it("is empty for no findings", () => {
    expect(findingRows([])).toEqual([]);
  });
});
