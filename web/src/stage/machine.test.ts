import { describe, expect, it } from "vitest";
import { INITIAL, menuCounter, reduce, type StageAction, type StageState } from "./machine";

const run = (actions: StageAction[], from: StageState = INITIAL) => actions.reduce(reduce, from);

describe("the stage", () => {
  it("opens on the visit menu with the patient row focused", () => {
    expect(INITIAL).toMatchObject({ phase: "menu", menuRow: "patient", topic: null });
  });

  it("walks the two steps of a new visit, then opens the profile", () => {
    const afterPatient = run([{ type: "menu.take", row: "patient" }]);
    expect(afterPatient).toMatchObject({ phase: "menu", menuRow: "case" });
    expect(run([{ type: "menu.take", row: "case" }], afterPatient).phase).toBe("profile");
  });

  it("opens the profile straight from the demo row", () => {
    expect(run([{ type: "menu.take", row: "demo" }]).phase).toBe("profile");
  });

  it("starts with the demo pair of languages and moves a language on with each take (D-019)", () => {
    expect(INITIAL).toMatchObject({ doctorSpeaks: "en", patientReads: "pl" });
    const changed = run([{ type: "menu.take", row: "doctor-speaks" }, { type: "menu.take", row: "patient-reads" }]);
    expect(changed).toMatchObject({ phase: "menu", menuRow: "patient-reads", doctorSpeaks: "tr", patientReads: "de" });
  });

  it("keeps the chosen languages when the profile is closed again", () => {
    const back = run([{ type: "menu.take", row: "patient-reads" }, { type: "menu.take", row: "demo" }, { type: "back" }]);
    expect(back).toEqual({ ...INITIAL, patientReads: "de" });
  });

  it("counts the steps in the header", () => {
    expect(menuCounter("patient")).toBe("1 / 2");
    expect(menuCounter("case")).toBe("2 / 2");
    expect(menuCounter("patient-reads")).toBe("2 / 2");
    expect(menuCounter("demo")).toBe("2 / 2");
  });

  it("selects and clears a topic only while the profile is up", () => {
    expect(run([{ type: "topic", id: "meniscus" }]).topic).toBeNull();
    const profile = run([{ type: "menu.take", row: "demo" }, { type: "topic", id: "meniscus" }]);
    expect(profile.topic).toBe("meniscus");
    expect(run([{ type: "topic", id: null }], profile).topic).toBeNull();
  });

  it("goes back to the empty stage and forgets the selected topic", () => {
    const profile = run([{ type: "menu.take", row: "demo" }, { type: "topic", id: "meniscus" }]);
    expect(run([{ type: "back" }], profile)).toEqual(INITIAL);
    expect(run([{ type: "back" }])).toEqual(INITIAL);
  });

  it("ignores menu actions once the profile is up", () => {
    const profile = run([{ type: "menu.take", row: "demo" }]);
    expect(run([{ type: "menu.focus", row: "patient" }, { type: "menu.take", row: "patient" }], profile)).toEqual(profile);
  });
});
