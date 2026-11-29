import { describe, expect, it } from "vitest";
import { litView, parseSent, viewOf } from "./MriSubmit";
import { isScanFile } from "./sentScan";

const spine = { name: "4_t2.mha", region: "lumbar-spine", pack: "body", source: "model", context: ["sacrum", "no_such_part"], images: ["data:image/png;base64,AAAA", "javascript:alert(1)"],
  preRead: [
    { id: "intervertebral_disk_of_third_lumbar_vertebra", label: "L3-L4 disc", rank: 1, flagged: true, note: "look here first" },
    { id: "intervertebral_disk_of_fourth_lumbar_vertebra", label: "L4-L5 disc", rank: 2, flagged: true, note: "next to check" },
    { id: "intervertebral_disk_of_fifth_lumbar_vertebra", label: "L5-S1 disc", rank: 3, flagged: false, note: "next to check" },
    { id: "made_up_disc", label: "L9", rank: 4, flagged: true, note: "" },
  ] };

describe("a scan sent in from the home screen", () => {
  it("takes only the formats the readers know, before anything is sent", () => {
    expect(["4_t2.mha", "spine.nii", "SPINE.NII.GZ", "knee.npy", "knee.pck"].every(isScanFile)).toBe(true);
    expect(["report.pdf", "scan.zip", "photo.png", "archive.gz", "mha"].some(isScanFile)).toBe(false);
  });
  it("keeps only structures the anatomy pack has, and only PNG pictures", () => {
    const sent = parseSent(spine)!;
    expect(sent.items.map((p) => p.label)).toEqual(["L3-L4 disc", "L4-L5 disc", "L5-S1 disc"]);
    expect(sent.context).toEqual(["sacrum"]);
    expect(sent.images).toEqual(["data:image/png;base64,AAAA"]);
    expect(parseSent({ ...spine, source: "report" })).toBeNull();
    expect(parseSent({ ...spine, pack: "elbow" })).toBeNull();
  });

  it("marks and names nothing on the body: the scan's pictures are shown, what is on them is the doctor's to say", () => {
    const view = viewOf(parseSent(spine)!);
    expect(view.region).toBeNull();
    expect(view.marks).toEqual({});
    expect(view.bodyMarks).toBeUndefined();
    expect(view.anchors).toEqual([]);
    expect(view.atHome).toBe(false);
  });

  it("goes to the knee for a knee scan, in the glass look, with nothing marked and nothing looked at", () => {
    const knee = parseSent({ region: "right-knee", pack: "knee", source: "model", context: ["femur"], preRead: [{ id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", rank: 1, flagged: true, note: "likely injured" }] })!;
    const view = viewOf(knee);
    expect(view.zoomed).toBe(true); expect(view.region).not.toBeNull();
    expect(view.marks).toEqual({});
    expect(view.look).toBeNull();
    expect(view.anchors).toEqual([]);
    expect(view.calm).toBe(true);
    expect(view.hiddenGroups).toContain("muscle");
  });
});

describe("litView", () => {
  it("lights what a tapped sentence of a knee report is about and looks at it, in the same glass knee", () => {
    const view = litView("knee", [{ id: "anterior_cruciate_ligament", pack: "knee", kind: "damaged" }]);
    expect(view.marks).toEqual({ anterior_cruciate_ligament: "damaged" });
    expect(view.look).toEqual({ pack: "knee", id: "anterior_cruciate_ligament" });
    expect(view.zoomed).toBe(true); expect(view.calm).toBe(true); expect(view.anchors).toEqual([]);
    // Nothing tapped: the knee stands with nothing marked, as it does behind any scan.
    expect(litView("knee").marks).toEqual({});
    expect(litView("knee").look).toBeNull();
  });

  it("looks at a bone a sentence names and does not light it", () => {
    const view = litView("knee", [{ id: "femur", pack: "knee", kind: "damaged" }, { id: "tibia", pack: "knee", kind: "damaged" }]);
    expect(view.marks).toEqual({});
    expect(view.look).toEqual({ pack: "knee", id: "femur" });
  });

  it("lights a lumbar disc among the lumbar spine, and leaves the body as it stands when nothing is tapped", () => {
    const disc = "intervertebral_disk_of_third_lumbar_vertebra";
    const view = litView("body", [{ id: disc, pack: "body", kind: "damaged" }]);
    expect(view.bodyMarks).toEqual({ [disc]: "damaged" });
    expect(view.bodyContext).toContain("sacrum");
    expect(view.region).toBeNull(); expect(view.marks).toEqual({});
    expect(litView("body").bodyMarks).toBeUndefined();
  });
});
