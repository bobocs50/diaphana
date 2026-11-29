import { describe, expect, it } from "vitest";
import { aboutOf, kneeActionFor } from "./kneeAction";
import { SAMPLE_VISIT } from "./sample";
import type { Step } from "./treatment";

const ACL = "anterior_cruciate_ligament";
const box = (text: string, partIds: string[] = []) => ({ text, partIds });
const operation = (does: (string | Step["actions"][number])[]): Step => ({ id: "s", text: "", partIds: [], actions: does.map((d) => (typeof d === "string" ? { do: d } : d)), claims: [], variant: null, varies: null });
const pin = (bone: string, role: string): Step["actions"][number] => ({ do: "add_pin", id: `${bone}-${role}`, in: bone, role });

describe("what the knee shows while a slide is up", () => {
  it("stands still on what the sentence is about, lit, from the front, with the kneecap out of the way", () => {
    const act = kneeActionFor(box("Your left knee has a complete tear of the anterior cruciate ligament, the ACL.", [ACL]));
    expect(act).toMatchObject({ named: [ACL], lit: [ACL], view: { angle: "front" }, lifted: ["patella", "patellar_ligament"], animation: null });
  });

  it("names the structure first and then the bones it runs between, three at most", () => {
    const act = kneeActionFor(box("The ACL is the band inside the knee. It runs from the thigh bone to the shin bone.", [ACL]));
    expect(act.named).toEqual([ACL, "femur", "tibia"]);
    expect(act.animation).toBeNull();
  });

  it("slides the shin forward, seen from the side, when the sentence says the knee gives way or the shin slides", () => {
    expect(kneeActionFor(box("Without the ACL the shin bone can slide forward under the thigh bone, so the knee can give way when you turn.", [ACL]))).toMatchObject({ animation: { kind: "slides", motion: "anterior-drawer" }, view: { angle: "outer" }, lit: [ACL, "tibia"] });
    expect(kneeActionFor(box("The knee can feel unstable."))).toMatchObject({ animation: { kind: "slides" }, view: { angle: "outer" }, named: [] });
  });

  it("stands still when the sentence says what keeps the shin from sliding", () => {
    expect(kneeActionFor(box("The ACL is the band inside the knee that keeps the shin bone from sliding forward. It runs from the thigh bone to the shin bone.", [ACL]))).toMatchObject({ animation: null, view: { angle: "front" } });
    expect(kneeActionFor(box("It stops the shin from slipping forward.", [ACL])).animation).toBeNull();
  });

  it("lets what a step of the operation puts in go in, in the script's order, all from the one side that shows it", () => {
    const tunnels = kneeActionFor(box("A tunnel is drilled in the thigh bone and one in the shin bone.", ["femur", "tibia"]), operation([pin("femur", "tunnel"), pin("tibia", "tunnel")]));
    expect(tunnels).toMatchObject({ view: { angle: "outer" }, named: ["femur", "tibia"], animation: { kind: "goes-in", ids: ["femur-tunnel", "tibia-tunnel"] } });
    const graft = kneeActionFor(box("The graft is pulled through."), operation([{ do: "add_tube", id: "graft" }]));
    expect(graft).toMatchObject({ view: { angle: "outer" }, animation: { kind: "goes-in", ids: ["graft"] } });
    const fixed = kneeActionFor(box("The graft is fixed at both ends."), operation([pin("femur", "button"), pin("tibia", "screw")]));
    expect(fixed).toMatchObject({ view: { angle: "outer" }, animation: { kind: "goes-in", ids: ["femur-button", "tibia-screw"] } });
    // Two shapes take longer than one, so each is seen going in.
    expect(tunnels.animation!.seconds).toBeGreaterThan(graft.animation!.seconds);
  });

  it("keeps a step of the operation that puts nothing in still, also one the script bends the knee for", () => {
    expect(kneeActionFor(box("Over the following weeks the graft heals."), operation(["mark", "flex"])).animation).toBeNull();
    expect(kneeActionFor(box("The cuts are closed."), operation(["show"]))).toMatchObject({ animation: null, view: { angle: "front" } });
    expect(kneeActionFor(box("The remains of the torn ACL are cleared away.", [ACL]), operation([{ do: "fade", partId: ACL }])).animation).toBeNull();
  });

  it("shows the menisci from above and takes the thigh bone off them, once", () => {
    const menisci = box("The menisci are two C-shaped pads of cartilage.", ["medial_meniscus", "lateral_meniscus"]);
    const act = kneeActionFor(menisci);
    expect(act).toMatchObject({ view: { angle: "above" }, named: ["medial_meniscus", "lateral_meniscus"], lit: ["medial_meniscus", "lateral_meniscus"] });
    expect(act.lifted).toEqual(expect.arrayContaining(["femur", "patella"]));
    expect(act.lifted).not.toContain("tibia");
    expect(act.lifted).not.toContain("medial_meniscus");
    expect(act.animation).toMatchObject({ kind: "uncovers" });
    expect((act.animation as { ids: string[] }).ids).toContain("femur");
    // The thigh bone stood on the slide before: it comes off. It was already off: the slide stands still.
    expect(kneeActionFor(menisci, undefined, ["femur", "tibia", "medial_meniscus"]).animation).toMatchObject({ kind: "uncovers", ids: ["femur"] });
    expect(kneeActionFor(menisci, undefined, ["tibia", "medial_meniscus", "lateral_meniscus"]).animation).toBeNull();
  });

  it("shows the menisci between the bones, still, when the sentence names the bones with them", () => {
    const act = kneeActionFor(box("They sit between the thigh bone and the shin bone.", ["medial_meniscus", "lateral_meniscus", "femur", "tibia"]));
    expect(act).toMatchObject({ view: { angle: "front" }, animation: null });
    expect(act.lifted).not.toContain("femur");
  });

  it("lights what the slide is about and no bone that stands still, and nothing on a step of the operation, which has its own picture", () => {
    expect(kneeActionFor(box("It runs from the thigh bone to the shin bone.", [ACL])).lit).toEqual([ACL]);
    expect(kneeActionFor(box("A tunnel is drilled in the thigh bone.", ["femur"]), operation([pin("femur", "tunnel")])).lit).toEqual([]);
  });

  it("moves the sample visit's knee on one slide only: where the shin slides with no ACL to hold it", () => {
    const acts = SAMPLE_VISIT.summary.sections.slice(0, 3).map((s) => kneeActionFor(box(s.said, s.partIds)));
    expect(acts.every((a) => a.named.length > 0)).toBe(true);
    expect(acts.map((a) => a.animation?.kind ?? null)).toEqual([null, null, "slides"]);
  });

  it("names only structures the knee pack has, and none it was not given or told", () => {
    expect(aboutOf(box("The made-up band is fine.", ["made_up", ACL]))).toEqual([ACL]);
    expect(aboutOf(box("Nothing here."))).toEqual([]);
  });
});
