import { describe, expect, it, vi } from "vitest";
import spinePack from "../../../../server/treatments/spine.json";
import { SPINE_SCRIPT } from "../../stage/sample";
import { parsePlayed, type Choice } from "../../stage/treatment";
import { spineEntry, spineFindings } from "./entry";
import {
  MICRODISCECTOMY, discussedTreatments, heardSpineFindings, isSpineTreatment, namedAfter, sheetsFor, spineChoicesFrom, spineFindingsWith,
  spineSheetMotion, spineTreatmentBoards, spineTreatmentFromText, talksOfTheBack,
} from "./voice";

const exercise: Choice = { treatment: "lumbar-exercise", variant: null, heard: null };

/** A treatment of the spine pack as GET /api/treatments answers it: each claim with its source's fields. */
const wire = (id: string) => {
  const t = spinePack.treatments.find((x) => x.id === id)!;
  return { ...t, steps: t.steps.map((s) => ({ ...s, claims: s.claims.map((c) => ({ ...spinePack.sources[c.source as keyof typeof spinePack.sources], id: c.source, quote: c.quote })) })) };
};

describe("spineTreatmentFromText", () => {
  it("hears staying active, an exercise programme or physiotherapy as the exercise option", () => {
    for (const line of [
      "For now I would suggest staying active.",
      "I'd suggest an exercise programme that suits you.",
      "We start with physiotherapy.",
      "Physical therapy is the first step.",
    ]) expect(spineTreatmentFromText(line), line).toEqual({ treatment: "lumbar-exercise", variant: null, heard: line });
  });

  it("hears the operation by its name or by taking the fragment out", () => {
    for (const line of [
      "We could consider a microdiscectomy.",
      "A discectomy is the other option.",
      "The surgeon would remove the disc fragment.",
      "We can take out the fragment that is pressing there.",
    ]) expect(spineTreatmentFromText(line), line).toMatchObject({ treatment: "lumbar-microdiscectomy", variant: null, heard: line });
  });

  it("picks nothing surgical for an operation named to rule it out", () => {
    for (const line of [
      "No surgery for now.",
      "We do not need to operate.",
      "We don't need to operate.",
      "You are not a candidate for surgery.",
      "There is no need for a microdiscectomy.",
      "The operation is not needed.",
      "We do not have to remove the fragment.",
    ]) expect(spineTreatmentFromText(line), line).toBeNull();
    expect(spineTreatmentFromText("No surgery for now, physiotherapy first.")).toMatchObject({ treatment: "lumbar-exercise" });
    expect(spineTreatmentFromText("Instead of a microdiscectomy, an exercise programme.")).toMatchObject({ treatment: "lumbar-exercise" });
  });

  it("hears an operation discussed for when exercise fails, which rules nothing out", () => {
    for (const line of [
      "If that does not help, we could talk about a microdiscectomy to remove the disc fragment.",
      "If it does not get better we could do a microdiscectomy",
      "If the exercises don't work, a discectomy is an option.",
      "Don't worry, a microdiscectomy can remove the fragment.",
    ]) expect(spineTreatmentFromText(line), line).toMatchObject({ treatment: "lumbar-microdiscectomy" });
    expect(spineTreatmentFromText("We will not operate unless it does not get better.")).toBeNull();
  });

  it("names no operation of the back on 'surgery' alone: the app does not pick which one (D-028)", () => {
    expect(spineTreatmentFromText("Surgery is one option.")).toBeNull();
    expect(spineTreatmentFromText("We could operate.")).toBeNull();
  });

  it("never picks a treatment from the scan, the findings or the problem's own sentences", async () => {
    const problem = await spineEntry.problem({ trigger: null });
    const imaging = [
      ...SPINE_SCRIPT.map((l) => l.text),
      ...problem.steps.map((s) => s.text),
      ...spineFindings.flatMap((f) => [f.label, f.note, `${f.label}: ${f.note}`]),
    ];
    for (const line of imaging) expect(spineTreatmentFromText(line), line).toBeNull();
  });

  it("keeps the operation chosen when exercise is said to follow it; only ruling it out changes it", () => {
    expect(spineTreatmentFromText("Afterwards you will have physiotherapy.", MICRODISCECTOMY)).toBeNull();
    expect(spineTreatmentFromText("On second thought, no surgery: physiotherapy first.", MICRODISCECTOMY)).toMatchObject({ treatment: "lumbar-exercise" });
    expect(spineTreatmentFromText("Or we could do a microdiscectomy.", exercise)).toMatchObject({ treatment: "lumbar-microdiscectomy" });
  });

  it("knows the spine pack's options and no other", () => {
    expect(isSpineTreatment("lumbar-exercise")).toBe(true);
    expect(isSpineTreatment("lumbar-microdiscectomy")).toBe(true);
    expect(isSpineTreatment("acl-reconstruction")).toBe(false);
    expect(isSpineTreatment(undefined)).toBe(false);
  });
});

describe("talksOfTheBack", () => {
  it("turns to the back on the spine's own words, not on a greeting or a 'come back'", () => {
    expect(talksOfTheBack("Hello, thanks for coming in.")).toBe(false);
    expect(talksOfTheBack("We will come back to that.")).toBe(false);
    expect(talksOfTheBack("Your left knee is fine.")).toBe(false);
    expect(talksOfTheBack("Let us discuss it.")).toBe(false);
    expect(talksOfTheBack("So I have looked at the MRI of your lower back.")).toBe(true);
    expect(talksOfTheBack("The disc between your third and fourth lumbar vertebrae, L3-L4, is herniated.")).toBe(true);
    expect(talksOfTheBack("The spine looks straight.")).toBe(true);
    expect(talksOfTheBack("You have had back pain for months.")).toBe(true);
    expect(talksOfTheBack("It is at L4.")).toBe(true);
  });
});

describe("the discs the doctor names", () => {
  const disc4 = "intervertebral_disk_of_fourth_lumbar_vertebra", disc2 = "intervertebral_disk_of_second_lumbar_vertebra";

  it("takes the route's lumbar marks with the level it names, and nothing outside the lumbar spine (D-038)", () => {
    const heard = heardSpineFindings([
      { id: disc4, kind: "important", note: "bulging, the doctor says", label: "L4-L5 disc" },
      { id: "left_patella", kind: "damaged", note: "", label: "Left patella" },
      { id: disc2, kind: "important", note: "" },
    ]);
    expect(heard).toEqual([
      { id: disc4, pack: "body", label: "L4-L5 disc", kind: "important", note: "bulging, the doctor says" },
      // No label from the route and none on the scan: the manifest's own name, never one of ours.
      { id: disc2, pack: "body", label: "Intervertebral disk of second lumbar vertebra", kind: "important", note: "" },
    ]);
    expect(heardSpineFindings(undefined)).toEqual([]);
  });

  it("keeps the scan's name and note for a disc the route names without words of the doctor's", () => {
    expect(heardSpineFindings([{ id: spineFindings[0].id, kind: "damaged", note: "" }])).toEqual([{ ...spineFindings[0] }]);
  });

  it("keeps the scan's grading for a disc it grades: the route's kind does not make a bulging disc damaged", () => {
    // What the live route answered on 29 Nov for "L3-L4 is herniated. The two discs below it are bulging."
    const route = [
      { id: spineFindings[0].id, kind: "damaged" as const, note: "Herniated disc", label: "L3-L4 disc" },
      { id: spineFindings[1].id, kind: "damaged" as const, note: "Bulging disc", label: "L4-L5 disc" },
      { id: spineFindings[2].id, kind: "damaged" as const, note: "Bulging disc", label: "L5-S1 disc" },
    ];
    expect(spineFindingsWith(heardSpineFindings(route)).map((f) => [f.label, f.kind, f.note])).toEqual([
      ["L3-L4 disc", "damaged", "Herniated disc"],
      ["L4-L5 disc", "important", "Bulging disc"],
      ["L5-S1 disc", "important", "Bulging disc"],
    ]);
    // Nor does the route's softer kind make the herniation less than the scan graded it.
    expect(heardSpineFindings([{ id: spineFindings[0].id, kind: "important", note: "" }])[0].kind).toBe("damaged");
  });

  it("lays what was heard over the scan's findings, as the knee does with its MRI, and shows the scan's alone without it", () => {
    expect(spineFindingsWith([])).toEqual(spineFindings);
    const heard = heardSpineFindings([{ id: disc4, kind: "damaged", note: "worse than it looked", label: "L4-L5 disc" }, { id: disc2, kind: "damaged", note: "slightly bulging", label: "L2-L3 disc" }]);
    const shown = spineFindingsWith(heard);
    expect(shown.map((f) => f.id)).toEqual([spineFindings[0].id, spineFindings[2].id, disc4, disc2]);
    expect(shown.find((f) => f.id === disc4)).toMatchObject({ kind: "important", note: "worse than it looked", label: "L4-L5 disc" });
    // A disc the scan does not list keeps what the route said of it.
    expect(shown.find((f) => f.id === disc2)).toMatchObject({ kind: "damaged", note: "slightly bulging", label: "L2-L3 disc" });
  });
});

describe("the options discussed in the visit", () => {
  it("keeps every option named, once each, where it was first named; the one named last is the stage's choice", () => {
    const again = { ...exercise, heard: "Staying active again." };
    const list = [exercise, MICRODISCECTOMY, again].reduce<readonly Choice[]>(namedAfter, []);
    expect(list).toEqual([exercise, MICRODISCECTOMY]);
    // Both kept, in the order discussed, in the shape of the record's discussedTreatments (docs/CONTRACTS.md).
    expect(discussedTreatments(list)).toEqual([{ treatment: "lumbar-exercise" }, { treatment: "lumbar-microdiscectomy" }]);
    expect(discussedTreatments([MICRODISCECTOMY, exercise])).toEqual([{ treatment: "lumbar-microdiscectomy" }, { treatment: "lumbar-exercise" }]);
    expect(discussedTreatments([{ treatment: "acl-reconstruction", variant: "hamstring", heard: null }])).toEqual([{ treatment: "acl-reconstruction", variant: "hamstring" }]);
  });

  it("gives the same list back when nothing is added, and adds nothing for nothing named", () => {
    const list = namedAfter([], MICRODISCECTOMY);
    expect(namedAfter(list, MICRODISCECTOMY)).toBe(list);
    expect(namedAfter(list, null)).toBe(list);
  });

  it("adds nothing for an operation that was only ruled out, or for a scan's sentence", () => {
    const lines = ["No surgery for now.", "We do not need to operate.", "Not a candidate for surgery.", ...SPINE_SCRIPT.map((l) => l.text)];
    expect(lines.reduce<readonly Choice[]>((all, line) => namedAfter(all, spineTreatmentFromText(line)), [])).toEqual([]);
  });

  it("brings a saved list back with only the spine pack's options, each once, in order", () => {
    expect(spineChoicesFrom([{ treatment: "lumbar-microdiscectomy", variant: null, heard: "A microdiscectomy." }, { treatment: "acl-reconstruction" }, "x", null, { treatment: "lumbar-exercise", variant: "hamstring" }, { treatment: "lumbar-microdiscectomy" }]))
      .toEqual([{ treatment: "lumbar-microdiscectomy", variant: null, heard: "A microdiscectomy." }, { treatment: "lumbar-exercise", variant: null, heard: null }]);
    expect(spineChoicesFrom(undefined)).toEqual([]);
    expect(spineChoicesFrom({ treatment: "lumbar-exercise" })).toEqual([]);
  });

  it("fetches each option's script in the order discussed and makes a sheet of each for the take-home", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      Response.json(wire(new URL(String(url), "http://x").searchParams.get("treatment")!)));
    try {
      const sheets = await sheetsFor([MICRODISCECTOMY, exercise]);
      expect(fetch.mock.calls.map((c) => c[0])).toEqual(["/api/treatments?pack=spine&treatment=lumbar-microdiscectomy", "/api/treatments?pack=spine&treatment=lumbar-exercise"]);
      expect(sheets.map((s) => s.id)).toEqual(["lumbar-microdiscectomy", "lumbar-exercise"]);
      const boards = spineTreatmentBoards(sheets);
      expect(boards.map((b) => b.key)).toEqual(["lumbar-care:lumbar-microdiscectomy", "lumbar-care:lumbar-exercise"]);
      expect(boards.map((b) => b.title)).toEqual(sheets.map((s) => s.title));
      expect(boards[0].steps.map((s) => s.text)).toEqual(sheets[0].steps.map((s) => s.text));
    } finally {
      fetch.mockRestore();
    }
  });

  it("plays each sheet's own movement, and the MRI board's, in the take-home", () => {
    const micro = parsePlayed(wire("lumbar-microdiscectomy"), "body")!, rest = parsePlayed(wire("lumbar-exercise"), "body")!;
    const sheets = [rest, micro];
    const [restKey, microKey] = spineTreatmentBoards(sheets).map((b) => b.key);
    expect(spineSheetMotion(microKey, 0, sheets)).toBe("remove");
    expect(spineSheetMotion(microKey, 1, sheets)).toBe("bend");
    expect(spineSheetMotion(restKey, 0, sheets)).toBeNull();
    expect(spineSheetMotion("lumbar-mri", 0, sheets)).toBe("herniate");
    expect(spineSheetMotion("patient-answer", 0, sheets)).toBeNull();
  });
});
