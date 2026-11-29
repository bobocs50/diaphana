import { describe, expect, it } from "vitest";
import { parseSent, viewOf } from "./MriSubmit";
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

  it("marks the first place as the problem and the other flagged ones as worth pointing at, on the whole body for a spine", () => {
    const view = viewOf(parseSent(spine)!);
    expect(view.region).toBeNull();
    expect(view.bodyMarks).toEqual({ intervertebral_disk_of_third_lumbar_vertebra: "damaged", intervertebral_disk_of_fourth_lumbar_vertebra: "important" });
    expect(view.anchors.map((a) => a.id)).toEqual(["intervertebral_disk_of_third_lumbar_vertebra", "intervertebral_disk_of_fourth_lumbar_vertebra"]);
    expect(view.atHome).toBe(false);
  });

  it("opens the knee and looks at the ACL for a knee scan, and marks nothing on a knee the reader left alone", () => {
    const knee = parseSent({ region: "right-knee", pack: "knee", source: "model", context: ["femur"], preRead: [{ id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", rank: 1, flagged: true, note: "likely injured" }] })!;
    const view = viewOf(knee);
    expect(view.zoomed).toBe(true); expect(view.region).not.toBeNull();
    expect(view.marks).toEqual({ anterior_cruciate_ligament: "damaged" });
    expect(view.look).toEqual({ pack: "knee", id: "anterior_cruciate_ligament" });
    expect(viewOf(parseSent({ region: "right-knee", pack: "knee", source: "model", preRead: [] })!).marks).toEqual({});
  });
});
