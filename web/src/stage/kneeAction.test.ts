import { describe, expect, it } from "vitest";
import { ATLAS } from "../body3d/atlas";
import { aboutOf, kneeActionFor, labelsFor } from "./kneeAction";
import { SAMPLE_VISIT } from "./sample";
import type { Step } from "./treatment";

const ACL = "anterior_cruciate_ligament";
const box = (text: string, partIds: string[] = []) => ({ text, partIds });
const operation = (does: (string | Step["actions"][number])[]): Step => ({ id: "s", text: "", partIds: [], actions: does.map((d) => (typeof d === "string" ? { do: d } : d)), claims: [], variant: null, varies: null });
const pin = (bone: string, role: string): Step["actions"][number] => ({ do: "add_pin", id: `${bone}-${role}`, in: bone, role });

describe("what the knee does while a slide is up", () => {
  it("lights and names what the sentence is about, from the front, with the kneecap out of the way", () => {
    const act = kneeActionFor(box("Your left knee has a complete tear of the anterior cruciate ligament, the ACL.", [ACL]));
    expect(act).toMatchObject({ named: [ACL], views: [{ angle: "front" }], lifted: ["patella", "patellar_ligament"], motion: null });
  });

  it("names the structure first and then the bones it runs between, three at most", () => {
    const act = kneeActionFor(box("The ACL is the band inside the knee. It runs from the thigh bone to the shin bone.", [ACL]));
    expect(act.named).toEqual([ACL, "femur", "tibia"]);
    expect(act.motion).toBeNull();
  });

  it("slides the shin forward when the sentence says the knee gives way or the shin slides: from the front while a structure inside is named, else from the side", () => {
    expect(kneeActionFor(box("Without the ACL the shin bone can slide forward under the thigh bone, so the knee can give way when you turn.", [ACL]))).toMatchObject({ motion: "anterior-drawer", views: [{ angle: "front" }] });
    expect(kneeActionFor(box("The knee can feel unstable."))).toMatchObject({ motion: "anterior-drawer", views: [{ angle: "outer" }], named: [] });
  });

  it("moves the camera through a step of the operation: the tunnels from the side then from behind, the graft the other way round", () => {
    expect(kneeActionFor(box("A tunnel is drilled in the thigh bone and one in the shin bone.", ["femur", "tibia"]), operation([pin("femur", "tunnel"), pin("tibia", "tunnel")]))).toMatchObject({ views: [{ angle: "outer" }, { angle: "back" }], motion: null, named: ["femur", "tibia"] });
    expect(kneeActionFor(box("The graft is pulled through."), operation(["add_tube"])).views).toEqual([{ angle: "back" }, { angle: "outer" }]);
  });

  it("goes near to what fixes the graft, one piece after the other, each in its own bone", () => {
    const act = kneeActionFor(box("The graft is fixed at both ends."), operation([pin("femur", "button"), pin("tibia", "screw")]));
    expect(act.views).toEqual([{ angle: "outer", parts: ["femur"] }, { angle: "front", parts: ["tibia"] }]);
  });

  it("bends the knee only where the script does, seen from the side, and shows any other step from the front", () => {
    expect(kneeActionFor(box("Over the following weeks the graft heals."), operation(["mark", "flex"]))).toMatchObject({ motion: "knee-bend", views: [{ angle: "outer" }] });
    expect(kneeActionFor(box("The cuts are closed."), operation(["show"]))).toMatchObject({ motion: null, views: [{ angle: "front" }] });
  });

  it("shows the menisci from above with the thigh bone and the kneecap lifted off them, and lit", () => {
    const act = kneeActionFor(box("The menisci are two C-shaped pads of cartilage.", ["medial_meniscus", "lateral_meniscus"]));
    expect(act).toMatchObject({ views: [{ angle: "above" }], named: ["medial_meniscus", "lateral_meniscus"], lit: ["medial_meniscus", "lateral_meniscus"], motion: null });
    expect(act.lifted).toEqual(expect.arrayContaining(["femur", "patella"]));
    expect(act.lifted).not.toContain("tibia");
    expect(act.lifted).not.toContain("medial_meniscus");
  });

  it("lights what the slide is about and never a bone, and nothing on a step of the operation, which has its own picture", () => {
    expect(kneeActionFor(box("It runs from the thigh bone to the shin bone.", [ACL])).lit).toEqual([ACL]);
    expect(kneeActionFor(box("A tunnel is drilled in the thigh bone.", ["femur"]), operation([pin("femur", "tunnel")])).lit).toEqual([]);
  });

  it("gives every slide of the sample visit something to show", () => {
    const acts = SAMPLE_VISIT.summary.sections.slice(0, 3).map((s) => kneeActionFor(box(s.said, s.partIds)));
    expect(acts.every((a) => a.named.length > 0)).toBe(true);
    expect(acts.map((a) => a.motion)).toEqual([null, "anterior-drawer", "anterior-drawer"]);
  });

  it("names only structures the knee pack has, and none it was not given or told", () => {
    expect(aboutOf(box("The made-up band is fine.", ["made_up", ACL]))).toEqual([ACL]);
    expect(aboutOf(box("Nothing here."))).toEqual([]);
  });
});

describe("the names beside the knee", () => {
  it("are the pack's own labels of what the slide names", () => {
    expect(labelsFor(kneeActionFor(box("The ACL is torn.", [ACL])))).toEqual([{ id: ACL, label: ATLAS.knee.find((p) => p.id === ACL)!.label }]);
    expect(labelsFor(kneeActionFor(box("Nothing here.")))).toEqual([]);
  });
});
