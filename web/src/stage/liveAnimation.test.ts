import { describe, expect, it } from "vitest";
import { ACL, angleFor, followsTopic, SHOT_SECONDS, shotProgress, timelineAt, animatedSteps, asTrigger, liftedFor, matchShot, scrubPose, talksOfTheKnee, problemAnimation, problemShots, problemVisualFor, stillTorn, surgeryFrameFor, treatmentShots, treatmentToPlay, triggerFromText } from "./liveAnimation";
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

  it("plays the reconstruction only, with the graft the doctor named or the hamstring graft", () => {
    expect(treatmentToPlay(null)).toEqual({ treatment: "acl-reconstruction", variant: "hamstring", heard: null });
    expect(treatmentToPlay({ treatment: "acl-reconstruction", variant: null, heard: "a new ligament" }).variant).toBe("hamstring");
    expect(treatmentToPlay({ treatment: "acl-reconstruction", variant: "patellar-tendon", heard: null }).variant).toBe("patellar-tendon");
    expect(treatmentToPlay({ treatment: "acl-rehabilitation", variant: null, heard: null }).treatment).toBe("acl-reconstruction");
  });

  it("animates only the steps that draw, harvest, open keyhole, take away or move something", () => {
    const steps = [
      step("why", [{ do: "focus", id: ACL }, { do: "mark", id: ACL }]),
      step("note", [{ do: "fade" }]),
      step("keyhole", [{ do: "fade", group: "muscle" }]),
      step("harvest-hamstring", [{ do: "move", partId: "semitendinosus_tendon" }]),
      step("clear", [{ do: "fade", partId: ACL }]),
      step("tunnels", [{ do: "add_pin", id: "femoral-tunnel" }]),
      step("graft", [{ do: "add_tube", id: "graft" }]),
      step("heals", [{ do: "flex" }]),
    ];
    expect(animatedSteps(steps)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(animatedSteps([steps[0], steps[1]])).toEqual([0, 1]);
  });

  it("plays the chapters' focus and bend in the stage's knee, and the injury, Lachman, and pivot shift on the torn shin", () => {
    const shots = problemShots([
      step("acl-where", [{ do: "focus", partId: ACL }, { do: "mark", partId: ACL, kind: "important" }]),
      step("acl-job", [{ do: "flex", state: "healthy" }]),
      step("injury-movement", [{ do: "flex", state: "injury" }]),
      step("slides-forward", [{ do: "compare", a: "healthy", b: "torn", motion: "forward-slide" }]),
      step("pivot-shift", [{ do: "compare", a: "healthy", b: "torn", motion: "pivot-shift" }]),
      step("giving-way", [{ do: "caption", partId: "tibia" }]),
      step("partial-tear", [{ do: "compare", a: "healthy", b: "partial", motion: "forward-slide" }]),
    ]);
    expect(shots.map((s) => [s.index, s.view, s.mode])).toEqual([[0, "stage", "healthy"], [1, "stage", "healthy"], [2, "drag", "torn"], [3, "drag", "torn"], [4, "drag", "torn"]]);
    // How it happened plays the injury movement itself (D-032); pivot-shift plays rotatory subluxation + clunk.
    expect(shots.map((s) => !!s.injury)).toEqual([false, false, true, false, false]);
    expect(shots.map((s) => !!s.pivotShift)).toEqual([false, false, false, false, true]);
    // The ACL's job is a healthy pull on the shin, its place a still knee (D-032).
    expect(shots.map((s) => !!s.pull)).toEqual([false, true, false, false, false]);
  });

  it("picks the knee problem visuals by the shot that is up, and the meniscus only while its movement plays", () => {
    const shots = problemShots([
      step("acl-where", [{ do: "focus", partId: ACL }]),
      step("acl-job", [{ do: "flex", state: "healthy" }]),
      step("injury-movement", [{ do: "flex", state: "injury" }]),
      step("slides-forward", [{ do: "compare", a: "healthy", b: "torn", motion: "forward-slide" }]),
      step("pivot-shift", [{ do: "compare", a: "healthy", b: "torn", motion: "pivot-shift" }]),
    ]);
    expect(shots.map((s) => problemVisualFor(s, null))).toEqual(["healthy-check", "healthy-check", "injury", "lachman", "pivot-shift"]);
    // The telling outside a walk-through: one injury shot and no step (Stage.tsx, toldRef).
    expect(problemVisualFor({ index: 0, view: "drag", mode: "torn", injury: true }, null)).toBe("injury");
    // A shot wins over a movement; the treatment's shots draw none of the problem.
    expect(problemVisualFor(shots[0], "meniscus-load")).toBe("healthy-check");
    for (const s of treatmentShots([step("tunnels", [{ do: "add_pin", id: "t" }])])) expect(problemVisualFor(s, null)).toBeNull();
    expect(problemVisualFor(null, "meniscus-load")).toBe("meniscus-load");
    expect(problemVisualFor(null, "anterior-drawer")).toBeNull();
    expect(problemVisualFor(null, null)).toBeNull();
  });

  it("takes the route's trigger only when the chapter has a sentence for it", () => {
    expect(asTrigger("landing")).toBe("landing");
    expect(asTrigger("not known")).toBeNull();
    expect(asTrigger(null)).toBeNull();
  });

  it("ends the treatment with the new ligament holding in the drag", () => {
    const steps = [step("why", [{ do: "focus", id: ACL }]), step("tunnels", [{ do: "add_pin", id: "t" }]), step("graft", [{ do: "add_tube", id: "g" }])];
    expect(treatmentShots(steps).map((s) => [s.index, s.view])).toEqual([[1, "stage"], [2, "stage"], [2, "drag"]]);
    expect(treatmentShots([])).toEqual([]);
  });

  it("moves on when the doctor's words meet the next step's, never back and never far ahead", () => {
    const say = (id: string, text: string): ReturnType<typeof step> => ({ ...step(id, []), text });
    const steps = [
      say("clear", "The remains of the torn ACL are cleared away."),
      say("tunnels", "A tunnel is drilled in the thigh bone and one in the shin bone, so the graft can sit in the same place."),
      say("pass", "The graft is pulled through the tunnel in the shin bone first and then up into the tunnel in the thigh bone."),
      say("fix", "The graft is fixed at both ends, commonly with screws in the bone or with stitches tied to a small metal button."),
    ];
    const shots = steps.map((_, index) => ({ index, view: "stage" as const, mode: "graft" as const }));
    expect(matchShot("Two small tunnels are drilled into the bone.", steps, shots, 0)).toBe(1);
    expect(matchShot("Then the graft is pulled through.", steps, shots, 1)).toBe(2);
    expect(matchShot("It is fixed with a screw and a small button.", steps, shots, 1)).toBe(3);
    expect(matchShot("We clear away what is left of the torn ACL.", steps, shots, 2)).toBeNull();
    expect(matchShot("How are you feeling today?", steps, shots, 0)).toBeNull();
  });

  it("hears how the injury happened only when the doctor says it", () => {
    expect(triggerFromText("You twisted it when you changed direction.")).toBe("turning");
    expect(triggerFromText("It went when you landed from the jump.")).toBe("landing");
    expect(triggerFromText("This band in the middle is the ACL.")).toBeNull();
  });

  it("moves in to the knee when the talk reaches it, not on a greeting or the scan alone", () => {
    expect(talksOfTheKnee("Hello, thanks for coming in.")).toBe(false);
    expect(talksOfTheKnee("So I have looked at your MRI.")).toBe(false);
    expect(talksOfTheKnee("Your left knee has a complete tear of the anterior cruciate ligament, the ACL.")).toBe(true);
    expect(talksOfTheKnee("The ACL keeps the shin from sliding.")).toBe(true);
  });

  it("scrubs from rest to a readable peak and returns smoothly to rest, further and twisting when torn", () => {
    expect(scrubPose("torn", 0)).toEqual({ slide: 0, twist: 0, bend: 0 });
    expect(scrubPose("torn", 1)).toEqual({ slide: 0, twist: 0, bend: 0 });
    expect(scrubPose("healthy", 1)).toEqual({ slide: 0, twist: 0, bend: 0 });
    const torn = scrubPose("torn", 0.58), held = scrubPose("graft", 0.58), mid = scrubPose("torn", 0.3);
    expect(torn.slide).toBeGreaterThan(held.slide);
    expect(torn.twist).toBeGreaterThan(0);
    expect(held.twist).toBe(0);
    expect(mid.slide).toBeGreaterThan(0);
    expect(mid.slide).toBeLessThan(torn.slide);
  });

  it("holds a calm plateau at peak and unwinds back to rest with no snap at the step boundary", () => {
    for (const mode of ["torn", "healthy", "graft"] as const) {
      const at = (t: number) => scrubPose(mode, t).slide;
      expect(at(0), mode).toBe(0);
      expect(at(0.5), mode).toBeGreaterThan(0);
      expect(at(0.65), mode).toBeCloseTo(at(0.55), 5);
      expect(at(0.85), mode).toBeLessThan(at(0.65));
      expect(at(1), mode).toBe(0);
    }
  });

  it("lifts the kneecap off what is behind it, and sees each step from its best side", () => {
    expect(liftedFor([ACL, null])).toEqual(["patella", "patellar_ligament"]);
    expect(liftedFor(["patella", ACL])).toEqual(["patellar_ligament"]);
    expect(liftedFor(["tibia"])).toEqual([]);
    expect(angleFor(step("heals", [{ do: "flex" }]))).toBeUndefined();
  });

  it("watches an operation in one turn round the knee: the front of the joint and the tendons from the inner side, the tunnels and the graft from the front", () => {
    const keyhole = step("keyhole", [{ do: "fade", group: "muscle" }, { do: "focus", partId: ACL }]);
    const harvest = step("harvest-hamstring", [{ do: "move", partId: "semitendinosus_tendon" }]);
    const clear = step("clear-remnant", [{ do: "fade", partId: ACL }]);
    const tunnels = step("tunnels", [{ do: "add_pin", id: "t" }]);
    const graft = step("pass-graft", [{ do: "add_tube", id: "g" }]);
    const fix = step("fix-hamstring", [{ do: "add_pin", id: "b" }]);
    expect([keyhole, harvest, clear].map(angleFor)).toEqual(["inner", "inner", "inner"]);
    expect([tunnels, graft, fix].map(angleFor)).toEqual(["front", "front", "front"]);
    expect(angleFor(step("why", [{ do: "focus", partId: ACL }]))).toBe("front");
    // The camera frames the instruments' way in, then the tunnels; taking the tendons frames the tendons themselves.
    expect([keyhole, clear].map(surgeryFrameFor)).toEqual(["portals", "portals"]);
    expect([tunnels, graft, fix].map(surgeryFrameFor)).toEqual(["hardware", "hardware", "hardware"]);
    expect(surgeryFrameFor(harvest)).toBeNull();
    expect(surgeryFrameFor(step("heals", [{ do: "flex" }]))).toBeNull();
    expect(surgeryFrameFor(undefined)).toBeNull();
    // Until its ends are cleared away the ligament is the torn one the problem part left; from the tunnels on it is gone.
    expect([keyhole, harvest, clear].map(stillTorn)).toEqual([true, true, true]);
    expect([tunnels, graft, fix, undefined].map(stillTorn)).toEqual([false, false, false, false]);
  });

  it("lays a part's steps end to end on the slider", () => {
    expect(timelineAt(0, 4)).toEqual({ index: 0, within: 0 });
    expect(timelineAt(0.375, 4)).toEqual({ index: 1, within: 0.5 });
    expect(timelineAt(1, 4)).toEqual({ index: 3, within: 1 });
    expect(timelineAt(0.5, 0)).toEqual({ index: 0, within: 0 });
  });

  it("paces each step through arrival, full motion, and dwell before advancing", () => {
    expect(SHOT_SECONDS).toBe(7);
    expect(shotProgress(-0.25)).toBe(0);
    expect(shotProgress(0)).toBe(0);
    expect(shotProgress(0.14)).toBe(0);
    expect(shotProgress(0.5)).toBeCloseTo(0.5, 10);
    expect(shotProgress(0.86)).toBe(1);
    expect(shotProgress(1)).toBe(1);
    expect(shotProgress(1.5)).toBe(1);
    // Monotonic non-decreasing across the full step and strictly increasing in the motion window.
    let prev = shotProgress(0);
    for (let i = 1; i <= 100; i++) {
      const next = shotProgress(i / 100);
      expect(next).toBeGreaterThanOrEqual(prev);
      prev = next;
    }
    expect(shotProgress(0.5)).toBeGreaterThan(shotProgress(0.2));
    expect(shotProgress(0.8)).toBeGreaterThan(shotProgress(0.5));
  });
});

describe("the topic the live visit follows", () => {
  it("follows an answer for talk it has not moved for yet", () => {
    expect(followsTopic("We will do a reconstruction.", "")).toBe(true);
  });
  it("does not pull back a part chosen by hand for the talk said before the press", () => {
    const beforePress = "The ACL is torn. We will do a reconstruction.";
    // The doctor pressed Back to the problem while the route was still answering for this talk.
    expect(followsTopic(beforePress, beforePress)).toBe(false);
    expect(followsTopic(`${beforePress} The shin slides forward.`, beforePress)).toBe(true);
  });
  it("has nothing to follow without an answer", () => {
    expect(followsTopic(undefined, "")).toBe(false);
  });
});
