import { describe, expect, it } from "vitest";
import { ACL, animatedSteps, asTrigger, problemAnimation, problemShots, treatmentToPlay, triggerFromText } from "./liveAnimation";
import type { Step } from "./treatment";

type Act = Step["actions"][number] & { a?: string; b?: string };
const step = (id: string, actions: Act[]): Step => ({ id, text: id, partIds: [], actions, claims: [], variant: null, varies: null });

describe("the live visit's animations", () => {
  it("tears the ACL in the drag when the visit is about it, and moves another damaged structure otherwise", () => {
    expect(problemAnimation([])).toEqual({ kind: "drag" });
    expect(problemAnimation(["medial_meniscus", ACL])).toEqual({ kind: "drag" });
    expect(problemAnimation(["medial_meniscus"])).toEqual({ kind: "motion", motion: "meniscus-load", part: "medial_meniscus" });
    expect(problemAnimation(["patellar_ligament"])).toEqual({ kind: "motion", motion: "anterior-drawer", part: "patellar_ligament" });
  });

  it("plays what the doctor named, and a reconstruction with a hamstring graft when nothing was named", () => {
    expect(treatmentToPlay(null)).toEqual({ treatment: "acl-reconstruction", variant: "hamstring", heard: null });
    expect(treatmentToPlay({ treatment: "acl-reconstruction", variant: null, heard: "a new ligament" }).variant).toBe("hamstring");
    expect(treatmentToPlay({ treatment: "acl-reconstruction", variant: "patellar-tendon", heard: null }).variant).toBe("patellar-tendon");
    expect(treatmentToPlay({ treatment: "acl-rehabilitation", variant: null, heard: null })).toEqual({ treatment: "acl-rehabilitation", variant: null, heard: null });
  });

  it("animates only the steps that draw, take away or move something", () => {
    const steps = [
      step("why", [{ do: "focus", id: ACL }, { do: "mark", id: ACL }]),
      step("keyhole", [{ do: "fade" }]),
      step("clear", [{ do: "fade", partId: ACL }]),
      step("tunnels", [{ do: "add_pin", id: "femoral-tunnel" }]),
      step("graft", [{ do: "add_tube", id: "graft" }]),
      step("heals", [{ do: "flex" }]),
    ];
    expect(animatedSteps(steps)).toEqual([2, 3, 4, 5]);
    expect(animatedSteps([steps[0], steps[1]])).toEqual([0, 1]);
  });

  it("plays the chapters' focus and bend in the stage's knee, and the injury and giving way in the torn drag", () => {
    const shots = problemShots([
      step("acl-where", [{ do: "focus", partId: ACL }, { do: "mark", partId: ACL, kind: "important" }]),
      step("acl-job", [{ do: "flex", state: "healthy" }]),
      step("injury-movement", [{ do: "flex", state: "injury" }]),
      step("slides-forward", [{ do: "compare", a: "healthy", b: "torn", motion: "forward-slide" }]),
      step("giving-way", [{ do: "caption", partId: "tibia" }]),
      step("partial-tear", [{ do: "compare", a: "healthy", b: "partial", motion: "forward-slide" }]),
    ]);
    expect(shots.map((s) => [s.index, s.view])).toEqual([[0, "stage"], [1, "stage"], [2, "drag"], [3, "drag"]]);
    expect(shots.every((s) => s.seconds > 2)).toBe(true);
    expect(shots.map((s) => !!s.injury)).toEqual([false, false, true, false]);
  });

  it("plays how it happened once, whichever trigger was told with it (D-032)", () => {
    const shots = problemShots([
      step("acl-job", [{ do: "flex", state: "healthy" }]),
      step("trigger-turning", [{ do: "flex", state: "injury" }, { do: "mark", partId: ACL, kind: "damaged" }]),
      step("injury-movement", [{ do: "flex", state: "injury" }]),
      step("slides-forward", [{ do: "compare", a: "healthy", b: "torn", motion: "forward-slide" }]),
    ]);
    expect(shots.map((s) => [s.index, s.view, !!s.injury])).toEqual([[0, "stage", false], [1, "drag", true], [3, "drag", false]]);
  });

  it("takes the route's trigger only when the chapter has a sentence for it", () => {
    expect(asTrigger("landing")).toBe("landing");
    expect(asTrigger("not known")).toBeNull();
    expect(asTrigger(null)).toBeNull();
  });

  it("hears how the injury happened only when the doctor says it", () => {
    expect(triggerFromText("You twisted it when you changed direction.")).toBe("turning");
    expect(triggerFromText("It went when you landed from the jump.")).toBe("landing");
    expect(triggerFromText("This band in the middle is the ACL.")).toBeNull();
  });
});
