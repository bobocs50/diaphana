import { describe, expect, it } from "vitest";
import { parsePlayed, pictureOf, stepsFor, treatmentFromText, type Choice, type Step } from "./treatment";

const recon = (variant: Choice["variant"] = null): Choice => ({ treatment: "acl-reconstruction", variant, heard: null });

describe("treatmentFromText", () => {
  it("hears a reconstruction, and the graft only when it is named", () => {
    expect(treatmentFromText("We would reconstruct the ligament.")).toMatchObject({ treatment: "acl-reconstruction", variant: null });
    expect(treatmentFromText("I'd recommend surgery with a hamstring tendon graft.")).toMatchObject({ treatment: "acl-reconstruction", variant: "hamstring" });
    expect(treatmentFromText("The operation uses a graft from your patellar tendon.")).toMatchObject({ treatment: "acl-reconstruction", variant: "patellar-tendon" });
  });

  it("keeps the sentence that said it", () => {
    expect(treatmentFromText("We would reconstruct the ligament.")?.heard).toBe("We would reconstruct the ligament.");
  });

  it("hears rehabilitation", () => {
    expect(treatmentFromText("We start with physiotherapy.")).toMatchObject({ treatment: "acl-rehabilitation", variant: null });
    expect(treatmentFromText("You do not need surgery, rehab is the plan.")).toMatchObject({ treatment: "acl-rehabilitation" });
  });

  it("does not take surgery that is ruled out for a choice of surgery", () => {
    expect(treatmentFromText("You do not need an operation.")).toBeNull();
    expect(treatmentFromText("We can try without surgery first.")).toBeNull();
  });

  it("lets a sentence that only names a graft set the graft of a reconstruction already chosen", () => {
    expect(treatmentFromText("We take a piece of your hamstring tendon.", recon())).toMatchObject({ treatment: "acl-reconstruction", variant: "hamstring" });
    expect(treatmentFromText("We take a piece of your hamstring tendon.")).toBeNull();
  });

  it("keeps a graft that was named when a later sentence only says surgery", () => {
    expect(treatmentFromText("The surgery takes about an hour.", recon("patellar-tendon"))).toMatchObject({ variant: "patellar-tendon" });
  });

  it("does not turn a reconstruction into rehabilitation because physiotherapy follows it", () => {
    expect(treatmentFromText("Afterwards you will have physiotherapy.", recon("hamstring"))).toBeNull();
    expect(treatmentFromText("On second thought, no surgery: physiotherapy first.", recon("hamstring"))).toMatchObject({ treatment: "acl-rehabilitation" });
  });

  it("does not hear a hamstring graft in strengthening the hamstrings", () => {
    expect(treatmentFromText("We will strengthen your hamstrings.")).toMatchObject({ treatment: "acl-rehabilitation", variant: null });
  });

  it("hears nothing in a sentence about the injury", () => {
    expect(treatmentFromText("Your left knee has a complete tear of the anterior cruciate ligament.")).toBeNull();
    expect(treatmentFromText("The menisci look fine.")).toBeNull();
  });
});

const claim = { id: "nhs-how", publisher: "NHS", title: "ACL surgery", year: 2025, url: "https://www.nhs.uk/x", quote: "The graft is put in the same place as the damaged ACL" };
const raw = (over: Record<string, unknown>) => ({ id: "s", text: "A sentence.", partIds: [], actions: [], claims: [claim], ...over });

describe("parsePlayed", () => {
  it("keeps a sourced step and its ids of the knee pack", () => {
    const played = parsePlayed({ id: "acl-reconstruction", kind: "surgical", title: "ACL reconstruction", summary: "", review: { status: "unreviewed" }, steps: [raw({ partIds: ["femur", "left_humerus", 7] })], tradeoffs: [] })!;
    expect(played.steps[0].partIds).toEqual(["femur"]);
    expect(played.steps[0].claims[0].publisher).toBe("NHS");
    expect(played.reviewed).toBe(false);
  });

  it("never shows a sentence without a source", () => {
    const played = parsePlayed({ steps: [raw({ id: "a" }), raw({ id: "b", claims: [] }), raw({ id: "c", claims: [{ ...claim, quote: " " }] }), raw({ id: "d", claims: [{ ...claim, url: "javascript:alert(1)" }] })] })!;
    expect(played.steps.map((s) => s.id)).toEqual(["a"]);
  });

  it("drops a note that surgeons differ when the note has no source", () => {
    const played = parsePlayed({ steps: [raw({ id: "a", varies: { text: "Some keep it.", claims: [] } }), raw({ id: "b", varies: { text: "Some keep it.", claims: [claim] } })] })!;
    expect(played.steps[0].varies).toBeNull();
    expect(played.steps[1].varies?.text).toBe("Some keep it.");
  });

  it("is nothing when no step can be shown, or the answer is not a treatment", () => {
    expect(parsePlayed({ steps: [raw({ claims: [] })] })).toBeNull();
    expect(parsePlayed(null)).toBeNull();
    expect(parsePlayed({ error: { code: "no_treatment" } })).toBeNull();
  });

  it("says reviewed only when the library does", () => {
    expect(parsePlayed({ review: { status: "reviewed" }, steps: [raw({})] })!.reviewed).toBe(true);
  });
});

const step = (id: string, over: Partial<Step> = {}): Step => ({ id, text: id, partIds: [], actions: [], claims: [claim], variant: null, varies: null, ...over });

describe("stepsFor", () => {
  const played = { id: "acl-reconstruction", kind: "surgical", title: "", summary: "", reviewed: false, steps: [step("keyhole"), step("harvest-hamstring", { variant: "hamstring" }), step("tunnels")], tradeoffs: [step("graft-choice"), step("donor-hamstring", { variant: "hamstring" })] };

  it("leaves out what belongs to one graft while no graft is named", () => {
    const shown = stepsFor(played, recon());
    expect(shown.steps.map((s) => s.id)).toEqual(["keyhole", "tunnels"]);
    expect(shown.tradeoffs.map((s) => s.id)).toEqual(["graft-choice"]);
  });

  it("shows every step of the graft that is named", () => {
    expect(stepsFor(played, recon("hamstring")).steps).toHaveLength(3);
  });
});

describe("pictureOf", () => {
  const steps: Step[] = [
    step("why", { partIds: ["anterior_cruciate_ligament"] }),
    step("clear", { partIds: ["anterior_cruciate_ligament"], actions: [{ do: "fade", partId: "anterior_cruciate_ligament" }] }),
    step("tunnels", { partIds: ["femur", "tibia"], actions: [{ do: "add_pin", id: "femoral-tunnel", in: "femur", role: "tunnel" }, { do: "add_pin", id: "tibial-tunnel", in: "tibia", role: "tunnel" }] }),
    step("pass", { partIds: ["tibia", "femur"], actions: [{ do: "add_tube", id: "graft", role: "graft" }] }),
    step("fix", { partIds: ["femur", "tibia"], actions: [{ do: "add_pin", id: "femoral-fixation", in: "femur", role: "button" }, { do: "add_pin", id: "tibial-fixation", in: "tibia", role: "screw" }] }),
    step("heals", { partIds: ["femur", "tibia"], actions: [{ do: "flex", state: "healthy" }] }),
  ];

  it("draws nothing before a step that draws", () => {
    expect(pictureOf(steps, 0)).toEqual({ implants: [], gone: [], lit: ["anterior_cruciate_ligament"], look: ["anterior_cruciate_ligament"], motion: null });
  });

  it("adds up the shapes and the removals step by step", () => {
    expect(pictureOf(steps, 1).gone).toEqual(["anterior_cruciate_ligament"]);
    expect(pictureOf(steps, 2).implants.map((i) => `${i.kind}:${i.bone}`)).toEqual(["tunnel:femur", "tunnel:tibia"]);
    expect(pictureOf(steps, 3).implants.map((i) => i.kind)).toEqual(["tunnel", "tunnel", "graft"]);
    expect(pictureOf(steps, 4).implants.map((i) => i.kind)).toEqual(["tunnel", "tunnel", "graft", "button", "screw"]);
  });

  it("takes a shape away again on the way back", () => {
    expect(pictureOf(steps, 2).implants.some((i) => i.kind === "graft")).toBe(false);
  });

  it("does not light what a step has taken away", () => {
    expect(pictureOf(steps, 1).lit).toEqual([]);
  });

  it("looks at a bone but never lights it, so the tunnels inside it can be seen", () => {
    expect(pictureOf(steps, 2)).toMatchObject({ lit: [], look: ["femur", "tibia"] });
    expect(pictureOf([step("x", { partIds: ["femur", "medial_meniscus"] })], 0)).toMatchObject({ lit: ["medial_meniscus"], look: ["medial_meniscus"] });
  });

  it("plays the bend for a knee that is steady again, the slide for one that gives way, and pivot shift for rotatory slip", () => {
    expect(pictureOf(steps, 5).motion).toBe("knee-bend");
    expect(pictureOf([step("x", { actions: [{ do: "compare", motion: "forward-slide" }] })], 0).motion).toBe("anterior-drawer");
    expect(pictureOf([step("x", { actions: [{ do: "compare", motion: "pivot-shift" }] })], 0).motion).toBe("pivot-shift");
  });

  it("skips an action the stage cannot draw and a pin with no bone", () => {
    const p = pictureOf([step("x", { actions: [{ do: "move", partId: "gracilis_tendon" }, { do: "add_pin", id: "loose", role: "screw" }, { do: "compare", motion: "unknown-motion" }] })], 0);
    expect(p).toEqual({ implants: [], gone: [], lit: [], look: [], motion: null });
  });

  it("is an empty picture past the last step", () => {
    expect(pictureOf(steps, 9)).toEqual({ implants: [], gone: [], lit: [], look: [], motion: null });
  });
});
