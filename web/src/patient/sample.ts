// SAMPLE DATA. Every text here is copied from the frozen reference prototype/index.html (`var DX`,
// `NAMES`, `INFO`), which marks it as a stand-in for the model's explanations. It is not medical advice
// and the screen labels it as sample (AGENTS.md). The drawings are the F13 outputs kept in samples/.
// The demo is the heart because the anatomy data has no knee ligaments (Q-011, Q-004).
import heartSvg from "./samples/heart-labelled.svg?raw";
import coronarySvg from "./samples/coronary-arteries.svg?raw";
import whyConductionSvg from "./samples/why-conduction.svg?raw";
import whyBlockedSvg from "./samples/why-blocked-artery.svg?raw";

export const LEVELS = ["kid", "adult", "senior"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { kid: "Child", adult: "Adult", senior: "Senior" };

// "Simpler please" walks from most detailed to simplest, as in the prototype (`ORDER`).
export const SIMPLER: Record<Level, Level | null> = { adult: "senior", senior: "kid", kid: null };

export type LevelText = { head: string; body: string; next: string; why: string };

export type SampleDiagnosis = {
  key: string;
  name: string;
  marked: string[];
  svg: string;
  ask: string;
  why?: { svg: string; ask: string };
  source: { title: string; url: string };
  text: Record<Level, LevelText>;
};

export const SAMPLES: SampleDiagnosis[] = [
  {
    key: "af",
    name: "Atrial fibrillation",
    marked: ["left-atrium", "right-atrium"],
    svg: heartSvg,
    ask: "the human heart, labelled",
    why: { svg: whyConductionSvg, ask: "the conduction system of the heart, labelled" },
    source: { title: "NHS: Atrial fibrillation", url: "https://www.nhs.uk/conditions/atrial-fibrillation/" },
    text: {
      adult: {
        head: "Your heart's upper chambers are beating out of rhythm",
        body: "The two upper chambers, the atria, normally squeeze in a steady rhythm. In atrial fibrillation their electrical signals become chaotic, so they quiver instead of squeezing. Your heartbeat turns irregular and often fast.",
        next: "Treatment usually combines medicine to steady the heart rate with a blood thinner, because blood that pools in a quivering atrium can form clots. Some people have a short procedure to reset the rhythm.",
        why: "A small group of cells normally sends one clean electrical signal per beat. In atrial fibrillation many signals fire at once from different places, so the atria never get a clear instruction to squeeze.",
      },
      senior: {
        head: "The top of your heart is not keeping a steady beat",
        body: "The two upper chambers of your heart should squeeze in a steady rhythm. Yours are fluttering instead. That is why your pulse feels uneven and you may feel tired or short of breath.",
        next: "You will take one tablet to steady the heartbeat and one to prevent blood clots. Take them at the same time every day. Call us if you feel dizzy or your chest hurts.",
        why: "Your heart has a natural pacemaker that gives one clear signal for each beat. In your case many signals fire at once, so the top of the heart flutters.",
      },
      kid: {
        head: "The heart is beating out of step",
        body: "The heart has four rooms. The two top rooms should squeeze together like a drum: boom, boom, boom. Right now they are wiggling like jelly instead, so the beat is jumpy.",
        next: "Medicine helps the top rooms calm down and keep the beat steady again.",
        why: "Normally one tiny spark tells the heart when to squeeze. Now lots of sparks go off at once, like everyone clapping at different times.",
      },
    },
  },
  {
    key: "mi",
    name: "Heart attack",
    marked: ["left-coronary-artery"],
    svg: coronarySvg,
    ask: "the coronary arteries of the human heart, labelled",
    why: { svg: whyBlockedSvg, ask: "how a coronary artery becomes blocked, labelled" },
    source: { title: "NHS: Heart attack", url: "https://www.nhs.uk/conditions/heart-attack/" },
    text: {
      adult: {
        head: "One of the arteries feeding your heart is blocked",
        body: "The coronary arteries supply the heart muscle with oxygen. A fatty deposit in one of them broke open and a blood clot formed on top, blocking the flow. The muscle beyond the blockage is not getting enough oxygen.",
        next: "The artery is opened with a thin tube and held open by a small mesh support called a stent. Afterwards you take medicines that keep the blood flowing and protect the heart.",
        why: "Over years, fatty deposits called plaque build up in the artery wall and narrow it. When a deposit cracks, blood clots on it, and the clot can close the artery completely.",
      },
      senior: {
        head: "A blood vessel that feeds your heart is blocked",
        body: "Your heart muscle needs its own blood supply. One of the vessels that feeds it is blocked by a clot, so part of the heart is short of oxygen.",
        next: "Doctors open the vessel and place a tiny support inside to keep it open. After that you take tablets every day to prevent another blockage.",
        why: "Fat can build up slowly inside a vessel and make it narrow. If the build-up cracks, a clot forms and closes the vessel.",
      },
      kid: {
        head: "A little pipe that feeds the heart is stuck",
        body: "The heart is a muscle, and muscles need food. A small pipe brings it food and air. That pipe got clogged, like a straw with something stuck in it.",
        next: "Doctors clear the pipe and put a tiny tube inside to hold it open.",
        why: "Sticky stuff slowly built up inside the pipe. Then a plug formed and nothing could get through.",
      },
    },
  },
  {
    key: "mr",
    name: "Leaky mitral valve",
    marked: ["bicuspid-valve"],
    svg: heartSvg,
    ask: "the human heart, labelled",
    source: { title: "NHS: Mitral valve problems", url: "https://www.nhs.uk/conditions/mitral-valve-problems/" },
    text: {
      adult: {
        head: "The valve on the left side of your heart is leaking",
        body: "The mitral valve sits between the left atrium and the left ventricle and should close tightly with every beat. Yours does not close fully, so some blood flows backwards and the heart works harder to pump enough forward.",
        next: "Mild leaks are checked regularly with ultrasound scans. If the leak gets worse, the valve can be repaired or replaced.",
        why: "The valve's two flaps are held by thin cords. If the flaps or cords stretch or weaken, the edges no longer meet and blood leaks back with each beat.",
      },
      senior: {
        head: "One of your heart valves does not close properly",
        body: "Valves are like doors that let blood go one way. One of yours leaves a small gap, so a little blood slips backwards. Your heart has to work harder, which can make you tired or breathless.",
        next: "We will check the valve with a scan from time to time. If needed, it can be repaired.",
        why: "The valve has two flaps that should meet in the middle. Yours have loosened a little and leave a gap.",
      },
      kid: {
        head: "One of the heart's doors does not shut all the way",
        body: "The heart has doors that let blood go forward but not back. One door leaves a little gap, so some blood sneaks back the wrong way.",
        next: "Doctors keep an eye on the door. If it gets too leaky, they can fix it.",
        why: "The door has two flaps. They got a bit floppy, so they do not meet in the middle.",
      },
    },
  },
];

// The prototype's plain names, rekeyed from its own ids to F13 part names through its `F13MAP`.
// Adults read F13's own label, so there is no adult table.
const PLAIN_NAMES: Record<"senior" | "kid", Record<string, string>> = {
  senior: {
    "superior-vena-cava": "Main vein", "pulmonary-vein": "Veins from the lungs", "heart-muscle": "Heart muscle",
    septum: "Heart muscle", "right-atrium": "Upper right chamber", "left-atrium": "Upper left chamber",
    "right-ventricle": "Lower right chamber", "left-ventricle": "Main pumping chamber", "tricuspid-valve": "Right valve",
    "bicuspid-valve": "Left valve (mitral)", "mitral-valve": "Left valve (mitral)", aorta: "Main artery",
    "pulmonary-artery": "Artery to the lungs", "aortic-valve": "Valve to the main artery", "pulmonary-valve": "Valve to the lungs",
    "left-coronary-artery": "Heart artery", "right-coronary-artery": "Heart artery (right)",
  },
  kid: {
    "superior-vena-cava": "Pipe from the body", "pulmonary-vein": "Pipes from the lungs", "heart-muscle": "Heart wall",
    septum: "Heart wall", "right-atrium": "Top room", "left-atrium": "Top room", "right-ventricle": "Bottom room",
    "left-ventricle": "Strongest room", "tricuspid-valve": "Door", "bicuspid-valve": "Door", "mitral-valve": "Door",
    aorta: "Big pipe to the body", "pulmonary-artery": "Pipe to the lungs", "aortic-valve": "Door", "pulmonary-valve": "Door",
    "left-coronary-artery": "Fuel pipe for the heart", "right-coronary-artery": "Fuel pipe for the heart",
  },
};

// The prototype shows only these labels to a child, plus whatever the doctor marked (`KIDSHOW`).
export const KID_LABELS = new Set(["right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "aorta"]);

const INFO_PLAIN: Record<string, string> = {
  "superior-vena-cava": "A large vein that returns blood from the upper body to the heart.",
  "pulmonary-vein": "They bring oxygen-rich blood from the lungs back to the heart.",
  "heart-muscle": "The thick muscular wall of the two lower chambers. It squeezes to pump blood.",
  "right-atrium": "Collects blood coming back from the body and passes it down to the lower chamber.",
  "left-atrium": "Collects fresh, oxygen-rich blood from the lungs and passes it down to the main pumping chamber.",
  "right-ventricle": "Pumps blood to the lungs to pick up oxygen.",
  "left-ventricle": "The strongest chamber. It pumps oxygen-rich blood to the whole body.",
  "tricuspid-valve": "A one-way valve between the two chambers on the right side.",
  "bicuspid-valve": "A one-way valve between the two chambers on the left side.",
  "mitral-valve": "A one-way valve between the two chambers on the left side.",
  aorta: "The body's main artery. It carries oxygen-rich blood from the heart to the body.",
  "pulmonary-artery": "Carries blood from the heart to the lungs.",
  "aortic-valve": "A one-way valve where blood leaves the heart for the body.",
  "pulmonary-valve": "A one-way valve where blood leaves the heart for the lungs.",
  "left-coronary-artery": "The heart's own blood supply. These arteries feed the heart muscle.",
  "right-coronary-artery": "Feeds the right side and the underside of the heart muscle.",
};

const INFO_KID: Record<string, string> = {
  "superior-vena-cava": "A big pipe that brings tired blood back to the heart.",
  "pulmonary-vein": "Pipes that bring fresh blood back from the lungs.",
  "heart-muscle": "The strong wall that squeezes to push blood.",
  "right-atrium": "This room collects tired blood coming back from the whole body.",
  "left-atrium": "This room collects fresh blood coming back from the lungs.",
  "right-ventricle": "This room pushes blood to the lungs to get fresh air.",
  "left-ventricle": "The strongest room. It pushes fresh blood all the way to your toes.",
  "tricuspid-valve": "A door that lets blood go one way only.",
  "bicuspid-valve": "A door that lets blood go one way only.",
  "mitral-valve": "A door that lets blood go one way only.",
  aorta: "The biggest pipe. It carries fresh blood out to the whole body.",
  "pulmonary-artery": "The pipe that takes blood to the lungs.",
  "aortic-valve": "A door that lets blood out to the body, one way only.",
  "pulmonary-valve": "A door that lets blood out to the lungs, one way only.",
  "left-coronary-artery": "A small pipe that feeds the heart itself.",
  "right-coronary-artery": "A small pipe that feeds the heart itself.",
};

export function plainName(partId: string, level: Level, f13Label: string): string {
  if (level === "adult") return f13Label;
  return PLAIN_NAMES[level][partId] ?? f13Label;
}

export function partInfo(partId: string, level: Level): string | null {
  return (level === "kid" ? INFO_KID : INFO_PLAIN)[partId] ?? null;
}

export function findSample(diagnosis: string): SampleDiagnosis | null {
  const d = diagnosis.trim().toLowerCase();
  return SAMPLES.find((s) => s.name.toLowerCase() === d || s.key === d) ?? null;
}

export const SAMPLE_DOCTOR = "Dr. Weber";
