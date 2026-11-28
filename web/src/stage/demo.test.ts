import { describe, expect, it } from "vitest";
import { KNEE_IDS } from "../body3d/atlas";
import { conduct, demoScanOf, demoWish, hasModelKey, readingMs, DEMO_CLOSING, DEMO_OPENING, DEMO_TREATMENT_LINES, type Conducted } from "./demo";
import { talksOfTheKnee, treatmentToPlay, type Shot } from "./liveAnimation";
import type { MriCase } from "./mri";
import { SAMPLE_SCRIPT } from "./sample";
import { treatmentFromText, type Choice, type Step } from "./treatment";

describe("demoWish", () => {
  it("is on with ?demo, whatever it is set to", () => {
    expect(demoWish("?demo")).toBe("on");
    expect(demoWish("?demo=1")).toBe("on");
    expect(demoWish("?x=1&demo=knee")).toBe("on");
  });
  it("is left to the server without it, and for the spine visit's own switch", () => {
    expect(demoWish("")).toBe("auto");
    expect(demoWish("?demo=spine")).toBe("auto");
  });
  it("can be kept off", () => {
    expect(demoWish("?demo=off")).toBe("off");
    expect(demoWish("?demo=0")).toBe("off");
  });
});

describe("hasModelKey", () => {
  it("reads the health report's model key and nothing else", () => {
    expect(hasModelKey({ ok: true, gemini: true })).toBe(true);
    expect(hasModelKey({ ok: true, gemini: false, treatments: ["knee"], assistant: true })).toBe(false);
    expect(hasModelKey(null)).toBe(false);
    expect(hasModelKey("up")).toBe(false);
  });
});

describe("the scripted doctor's own lines", () => {
  const all = [...DEMO_OPENING, ...DEMO_TREATMENT_LINES, ...DEMO_CLOSING];
  it("are sentences of the sample visit, in its order", () => {
    const at = all.map((text) => SAMPLE_SCRIPT.findIndex((l) => l.text === text));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("greet on the whole body and reach the knee with the finding", () => {
    expect(DEMO_OPENING.map(talksOfTheKnee)).toEqual([false, false, true]);
  });
  it("name the reconstruction with the hamstring graft, as a doctor's words would", () => {
    let up: Choice | null = null;
    for (const text of DEMO_TREATMENT_LINES) up = treatmentFromText(text, up) ?? up;
    expect(treatmentToPlay(up)).toMatchObject({ treatment: "acl-reconstruction", variant: "hamstring" });
  });
});

describe("readingMs", () => {
  it("gives a longer sentence more time, within bounds", () => {
    expect(readingMs("Hello.")).toBe(2400);
    expect(readingMs("x".repeat(80))).toBeGreaterThan(readingMs("x".repeat(40)));
    expect(readingMs("x".repeat(900))).toBe(6500);
  });
});

const step = (text: string): Step => ({ id: text, text, partIds: [], actions: [], claims: [], variant: null, varies: null });
const stage = (index: number): Shot => ({ index, view: "stage", mode: "healthy" });

/** A stage that does what the visit's buttons do, at once, and never waits. */
function fakeStage(scripts: { problem: string[]; treatment: string[] }, opts: { leaveAfter?: number; treatmentShots?: Shot[] } = {}) {
  const log: string[] = [];
  let part: "problem" | "treatment" = "problem";
  let walk: ReturnType<Conducted["walk"]> = null, waits = 0;
  const open = (p: "problem" | "treatment") => {
    part = p;
    const steps = scripts[p].map(step);
    walk = steps.length ? { part: p, steps, shots: (p === "treatment" && opts.treatmentShots) || steps.map((_, i) => stage(i)), at: 0 } : null;
    log.push(`[${p}]`);
  };
  const io: Conducted = {
    say: (text, led) => void log.push(led ? `> ${text}` : text),
    part: () => part,
    walk: () => walk,
    showProblem: () => open("problem"),
    startTreatment: () => open("treatment"),
    goTo: (i) => {
      walk = { ...walk!, at: i };
      log.push(`#${i}`);
    },
    wait: async () => ++waits <= (opts.leaveAfter ?? Infinity),
  };
  return { io, log, press: { next: () => io.goTo(walk!.at + 1), treatment: () => open("treatment") } };
}

describe("conduct", () => {
  it("tells the whole visit: greeting, the problem step by step, the treatment named and step by step, the last word", async () => {
    const { io, log } = fakeStage({ problem: ["P one.", "P two."], treatment: ["T one.", "T two."] });
    await conduct(io);
    expect(log).toEqual([
      ...DEMO_OPENING,
      "[problem]", "> P one.", "#1", "> P two.",
      ...DEMO_TREATMENT_LINES,
      "[treatment]", "> T one.", "#1", "> T two.",
      ...DEMO_CLOSING,
    ]);
  });

  it("says a step shown twice in a row only once", async () => {
    const { io, log } = fakeStage({ problem: ["P."], treatment: ["T one.", "T last."] }, { treatmentShots: [stage(0), stage(1), { index: 1, view: "drag", mode: "graft" }] });
    await conduct(io);
    expect(log.slice(log.indexOf("[treatment]"))).toEqual(["[treatment]", "> T one.", "#1", "> T last.", "#2", ...DEMO_CLOSING]);
  });

  it("stops at once when the visit is left", async () => {
    const { io, log } = fakeStage({ problem: ["P one.", "P two."], treatment: ["T."] }, { leaveAfter: 4 });
    await conduct(io);
    expect(log).toEqual([...DEMO_OPENING, "[problem]", "> P one.", "#1", "> P two."]);
  });

  it("does not go back from a step someone tapped ahead to", async () => {
    const { io, log, press } = fakeStage({ problem: ["P one.", "P two.", "P three."], treatment: [] });
    const wait = io.wait;
    let n = 0;
    io.wait = async (ms) => {
      if (++n === DEMO_OPENING.length + 1) {
        press.next();
        press.next();
      }
      return wait(ms);
    };
    await conduct(io);
    expect(log.filter((l) => l.startsWith(">"))).toEqual(["> P one.", "> P three."]);
  });

  it("does not name the treatment again for someone who went on to it themselves", async () => {
    const { io, log, press } = fakeStage({ problem: ["P one.", "P two."], treatment: ["T."] });
    const wait = io.wait;
    let n = 0;
    io.wait = async (ms) => {
      if (++n === DEMO_OPENING.length + 1) press.treatment();
      return wait(ms);
    };
    await conduct(io);
    expect(log.filter((l) => DEMO_TREATMENT_LINES.includes(l))).toEqual([]);
    expect(log.slice(-2)).toEqual(["> T.", ...DEMO_CLOSING]);
  });

  it("talks on when a part has no script to walk through", async () => {
    const { io, log } = fakeStage({ problem: [], treatment: [] });
    await conduct(io);
    expect(log.filter((l) => !l.startsWith("["))).toEqual([...DEMO_OPENING, ...DEMO_TREATMENT_LINES, ...DEMO_CLOSING]);
  });
});

describe("demoScanOf", () => {
  const mri: MriCase = { title: "", slices: [{ src: "/a.png", plane: "sagittal" }, { src: "/b.png", plane: "coronal" }], report: "MRI left knee. Full-thickness rupture of the anterior cruciate ligament.", reportNote: "", credit: "", licence: "", licenceUrl: "", sample: true, readerSample: "" };
  it("answers with what the report's own words name, under the picked file's name", () => {
    const scan = demoScanOf(mri, "maria-knee.mha");
    expect(scan).toMatchObject({ name: "maria-knee.mha", region: "left-knee", pack: "knee", images: ["/a.png", "/b.png"] });
    expect(scan.items[0]).toMatchObject({ id: "anterior_cruciate_ligament", rank: 1, flagged: true, note: "Full-thickness rupture of the anterior cruciate ligament." });
    expect(scan.items.every((p) => KNEE_IDS.has(p.id))).toBe(true);
    expect(scan.context.every((id) => KNEE_IDS.has(id))).toBe(true);
  });
  it("marks nothing for a report that names nothing", () => {
    expect(demoScanOf({ ...mri, report: "" }, "x").items).toEqual([]);
  });
});
