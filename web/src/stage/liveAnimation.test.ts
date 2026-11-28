import { describe, expect, it } from "vitest";
import { ACL, animatedSteps, problemAnimation, treatmentToPlay } from "./liveAnimation";
import type { Step } from "./treatment";

const step = (id: string, actions: Step["actions"]): Step => ({ id, text: id, partIds: [], actions, claims: [], variant: null, varies: null });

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
});
