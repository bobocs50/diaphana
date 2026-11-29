import { describe, expect, it } from "vitest";
import knee from "../../../server/treatments/knee.json";
import heard from "./cueHeard.json";
import { ACL, angleFor, followsTopic, SHOT_SECONDS, shotProgress, timelineAt, animatedSteps, asksForNext, asTrigger, cueShot, CUED_SHOT_SECONDS, CUES, holdAt, liftedFor, matchShot, opensPart, waitsForCues, scrubPose, talksOfTheKnee, problemAnimation, problemShots, problemVisualFor, stillTorn, surgeryFrameFor, treatmentShots, treatmentToPlay, triggerFromText } from "./liveAnimation";
import type { Step } from "./treatment";

type Act = Step["actions"][number] & { a?: string; b?: string };
const step = (id: string, actions: Act[]): Step => ({ id, text: id, partIds: [], actions, claims: [], variant: null, varies: null });

/** The presenter's cue card (D-045): the short line that calls each step up, in the order of the walk. */
const PROBLEM_CARD = ["It stops the shin bone sliding forward.", "You twisted it when you landed.", "The knee buckles inward.", "Without it, the shin bone slides forward.", "This is the pivot shift."];
const TREATMENT_CARD = ["We take a piece of your hamstring.", "We clear away the remains.", "Next we drill two tunnels.", "The graft is pulled through.", "We fix it with a screw and a button.", "Over the next weeks it heals.", "And now the knee holds again."];
/** The same card in other words, none with a comma a pause could split it at. */
const PROBLEM_CARD_2 = ["Its job is to stop the shin sliding forward.", "Here is how it happens.", "The knee buckles inward.", "Without it the shin slides further forward.", "This is the pivot shift."];
const TREATMENT_CARD_2 = ["First we take the hamstring graft.", "Then we clear the old ligament away.", "Then we make the tunnels.", "Then we pull the graft through.", "Then we fix both ends.", "Then the graft heals.", "Now the new ligament holds."];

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

  // The knee's two parts as the live visit walks them, from the library itself (server/treatments/knee.json).
  const chapter = (id: string, trigger?: string) =>
    (knee.chapters.find((c) => c.id === id)?.steps ?? []).filter((s) => !("trigger" in s) || s.trigger === trigger) as unknown as Step[];
  const problemWalk = (trigger?: string) => {
    const steps = [...chapter("what-the-acl-does"), ...chapter("how-it-happened", trigger), ...chapter("why-it-gives-way")];
    return { steps, shots: problemShots(steps) };
  };
  const treatmentWalk = (variant: string) => {
    const steps = knee.treatments[0].steps.filter((s) => !("variant" in s) || s.variant === variant) as unknown as Step[];
    return { steps, shots: treatmentShots(steps) };
  };
  /** Says the lines one after another and returns the shot each one leaves the walk on. */
  const walkOn = (w: { steps: Step[]; shots: ReturnType<typeof problemShots> }, lines: string[]) => {
    let at = 0;
    return lines.map((line) => (at = cueShot(line, w.steps, w.shots, at) ?? at));
  };

  it("waits for the doctor's word at every step of the knee's two parts, and plays a script without cues through (D-045)", () => {
    expect(waitsForCues(problemWalk().steps, problemWalk().shots)).toBe(true);
    expect(waitsForCues(problemWalk("turning").steps, problemWalk("turning").shots)).toBe(true);
    expect(waitsForCues(treatmentWalk("hamstring").steps, treatmentWalk("hamstring").shots)).toBe(true);
    expect(waitsForCues(treatmentWalk("patellar-tendon").steps, treatmentWalk("patellar-tendon").shots)).toBe(true);
    const spine = [step("see-the-disc", [{ do: "focus" }]), step("free-the-nerve", [{ do: "move" }])];
    expect(waitsForCues(spine, spine.map((_, index) => ({ index, view: "stage" as const, mode: "healthy" as const })))).toBe(false);
    const alone = [step("injury-movement", [{ do: "flex", state: "injury" }])];
    expect(waitsForCues(alone, problemShots(alone))).toBe(false);
  });

  it("moves one step on the next step's cue, and on no other step's (D-045)", () => {
    const problem = problemWalk();
    expect(problem.shots.map((s) => problem.steps[s.index].id)).toEqual(["acl-where", "acl-job", "injury-movement", "slides-forward", "pivot-shift"]);
    expect(walkOn(problem, PROBLEM_CARD)).toEqual([1, 2, 2, 3, 4]);
    // Told before the problem opened, the injury is shown twice: the telling opens the first, the movement's words the second.
    expect(walkOn(problemWalk("turning"), PROBLEM_CARD)).toEqual([1, 2, 3, 4, 5]);
    expect(walkOn(problem, PROBLEM_CARD_2)).toEqual([1, 2, 2, 3, 4]);
    expect(walkOn(problemWalk("landing"), PROBLEM_CARD_2)).toEqual([1, 2, 3, 4, 5]);
    const treatment = treatmentWalk("hamstring");
    expect(treatment.shots.map((s) => treatment.steps[s.index].id)).toEqual(["keyhole", "harvest-hamstring", "clear-remnant", "tunnels", "pass-graft", "fix-hamstring", "graft-heals", "graft-heals"]);
    expect(walkOn(treatment, TREATMENT_CARD)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(walkOn(treatment, TREATMENT_CARD_2)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Words that read back to the step before, or look ahead without naming it, move nothing.
    expect(cueShot("Keep in mind, this is a reference knee.", problem.steps, problem.shots, 0)).toBeNull();
    expect(cueShot("Once it's removed, it's folded over into four strands.", treatment.steps, treatment.shots, 1)).toBeNull();
    expect(cueShot("And the screws are holding it the whole time.", treatment.steps, treatment.shots, 6)).toBeNull();
    // The ACL's job told again while the injury is up is not the torn shin sliding; the same words with nothing stopping it are.
    expect(cueShot("The ligament that stops the shinbone sliding forward tore.", problem.steps, problem.shots, 2)).toBeNull();
    expect(cueShot("Watch the shinbone sliding forward.", problem.steps, problem.shots, 2)).toBe(3);
    expect(cueShot("The ACL keeps the shinbone from sliding forward.", problem.steps, problem.shots, 0)).toBe(1);
    // A cue said before its step is up is lost: the tunnels' word at the keyhole moves nothing, and a phrase
    // with two cues moves one step.
    expect(cueShot("Next we drill two tunnels.", treatment.steps, treatment.shots, 0)).toBeNull();
    expect(cueShot("We drill two tunnels and pull the graft through.", treatment.steps, treatment.shots, 2)).toBe(3);
    expect(cueShot("And now the knee holds again.", treatment.steps, treatment.shots, 7)).toBeNull();
    expect(cueShot("How are you feeling today?", treatment.steps, treatment.shots, 3)).toBeNull();
  });

  it("opens the problem on where the ACL is and the treatment on the operation named, each only when it comes next (D-045)", () => {
    const where = knee.chapters[0].steps[0].text, keyhole = knee.treatments[0].steps[1].text;
    for (const line of ["This is your ACL.", "Here's your ACL.", where, "It runs from the thigh bone to the shin bone.", "The ACL sits in the middle of the knee."]) {
      expect(opensPart(line, "problem", "idle"), line).toBe("problem");
    }
    // Naming the ligament, or the scan, is not saying where it is.
    for (const line of ["Hello, thanks for coming in.", "So I have looked at your MRI.", "Your left knee has a complete tear of the anterior cruciate ligament, the ACL.", "Your ACL is torn.", "This is keyhole surgery."]) {
      expect(opensPart(line, "problem", "idle"), line).toBeNull();
    }
    for (const line of ["This is keyhole surgery.", "The treatment is an ACL reconstruction.", keyhole, "So do I need surgery?"]) {
      expect(opensPart(line, "problem", "done"), line).toBe("treatment");
    }
    // The problem's own last sentences, and its cue, leave the treatment shut; so does a part still playing or already open.
    const last = knee.chapters[2].steps.map((s) => s.text);
    for (const line of [...last, "This is the pivot shift.", "This is your ACL."]) expect(opensPart(line, "problem", "done"), line).toBeNull();
    expect(opensPart("This is keyhole surgery.", "problem", "playing")).toBeNull();
    expect(opensPart("This is your ACL.", "problem", "playing")).toBeNull();
    expect(opensPart("This is keyhole surgery.", "treatment", "done")).toBeNull();
  });

  it("follows a doctor talking freely, not only the card's lines (D-045)", () => {
    expect(opensPart("this is the acl", "problem", "idle")).toBe("problem");
    expect(opensPart("Let me show you the ACL.", "problem", "idle")).toBe("problem");
    expect(opensPart("So this is the A.C.L. here.", "problem", "idle")).toBe("problem");
    expect(walkOn(problemWalk(), [
      "the acl is responsible for keeping the shin in place",
      "Yours tore when you fell.",
      "Now the shin moves forward, the knee is unstable.",
      "And it can give out when you rotate.",
    ])).toEqual([1, 2, 3, 4]);
    expect(opensPart("We repair it with an operation.", "problem", "done")).toBe("treatment");
    expect(walkOn(treatmentWalk("hamstring"), [
      "We use one of your own tendons.",
      "We remove what is left of the old one.",
      "Then two small holes in the bone.",
      "We insert the new ligament.",
      "And we attach it at both ends.",
      "Then comes rehab with the physio.",
      "After that it is strong again.",
    ])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("hears a plain ask to move on, and nothing else, as one (D-045)", () => {
    for (const line of ["Let's go to the next step.", "Lets go to the next step", "Next step.", "OK, moving on.", "Let’s move on.", "Let's continue.", "Go to the next one.", "The next step is the tunnels."]) {
      expect(asksForNext(line), line).toBe(true);
    }
    // What moves is the knee, not the visit; and no line of the card or sentence of the library asks.
    for (const line of ["The shin bone moves forward.", "Next we drill two tunnels.", "You can continue sport after rehabilitation.", "How are you feeling today?"]) {
      expect(asksForNext(line), line).toBe(false);
    }
    const texts = (part: { steps: { text: string }[] }) => part.steps.map((s) => s.text);
    const library = [...knee.chapters.flatMap(texts), ...knee.treatments.flatMap(texts)];
    for (const line of [...library, ...PROBLEM_CARD, ...TREATMENT_CARD, ...PROBLEM_CARD_2, ...TREATMENT_CARD_2, "This is your ACL.", "This is keyhole surgery."]) {
      expect(asksForNext(line), line).toBe(false);
    }
  });

  it("still finds each step's cue in the card's lines as the transcript route wrote them down (D-045)", () => {
    // Generated speech, a sample and not a person (cueHeard.json, server/test/live_cues_eval.mjs). The German and
    // the Brazilian voice read the English with their own language's sounds and came back in that language,
    // so their rows are kept as the record of that and are not asked to match.
    expect(heard.sample).toBe(true);
    const english = heard.rows.filter((r) => ["Samantha", "Daniel", "Rishi"].includes(r.voice));
    expect(english).toHaveLength(33);
    for (const r of english) expect(CUES[r.step].test(r.heard.toLowerCase()), `${r.step} / ${r.voice}: ${r.heard}`).toBe(true);
  });

  it("is not moved on by a step's own sentence read aloud (D-045)", () => {
    for (const w of [problemWalk(), problemWalk("turning"), problemWalk("landing"), problemWalk("contact"), treatmentWalk("hamstring"), treatmentWalk("patellar-tendon")]) {
      w.shots.forEach((shot, at) => {
        // The one sentence that does: fixing the patellar graft says it "heals bone to bone", the next step's own word.
        if (w.steps[shot.index].id === "fix-patellar") return;
        expect(cueShot(w.steps[shot.index].text, w.steps, w.shots, at), w.steps[shot.index].id).toBeNull();
      });
    }
  });

  it("holds just short of the next step's first frame, on the finished pose (D-045)", () => {
    for (let at = 0; at < 7; at++) {
      const { index, within } = timelineAt(holdAt(at, 8), 8);
      expect(index).toBe(at);
      expect(shotProgress(within)).toBe(1);
      expect(shotProgress(within, true)).toBe(1);
    }
    expect(holdAt(7, 8)).toBe(1);
    expect(holdAt(0, 1)).toBe(1);
    const five = timelineAt(holdAt(0, 5), 5);
    expect(shotProgress(five.within, true)).toBe(1);
  });

  it("plays a step of a part that waits in half the time, its movement at twice the speed, the camera still arriving first (D-045)", () => {
    expect(CUED_SHOT_SECONDS).toBe(SHOT_SECONDS / 2);
    // Seconds from the first frame of the movement to its last, at each pace.
    const span = (cued: boolean, seconds: number) => {
      let from = 1, to = 0;
      for (let i = 0; i <= 1000; i++) {
        const p = shotProgress(i / 1000, cued);
        if (p > 0 && p < 1) { from = Math.min(from, i / 1000); to = Math.max(to, i / 1000); }
      }
      return (to - from) * seconds;
    };
    expect(span(false, SHOT_SECONDS) / span(true, CUED_SHOT_SECONDS)).toBeCloseTo(2, 1);
    expect(shotProgress(0.25, true)).toBe(0);
    expect(0.26 * CUED_SHOT_SECONDS).toBeGreaterThan(0.9);
    expect(shotProgress(0.62, true)).toBeCloseTo(0.5, 5);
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
