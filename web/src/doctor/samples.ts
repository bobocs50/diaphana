// SAMPLE DATA. The heart is the demo body because human-atlas has no knee ligaments (Q-004, Q-011).
// Diagnoses, requests and suggested parts are the stand-ins from prototype/index.html (its DX table),
// and the drawings are the F13 outputs bundled with the prototype. They are not patient data.

export type SampleCase = {
  id: string;
  diagnosis: string;
  request: string;
  drawing: string;
  suggested: string[];
};

export const SAMPLE_CASES: SampleCase[] = [
  {
    id: "af",
    diagnosis: "Atrial fibrillation",
    request: "the human heart, labelled",
    drawing: "/samples/f13-heart.sample.svg",
    suggested: ["left-atrium", "right-atrium"],
  },
  {
    id: "mr",
    diagnosis: "Leaky mitral valve",
    request: "the human heart, labelled",
    drawing: "/samples/f13-heart.sample.svg",
    suggested: ["bicuspid-valve"],
  },
  {
    id: "mi",
    diagnosis: "Heart attack",
    request: "the coronary arteries of the human heart, labelled",
    drawing: "/samples/f13-coronary.sample.svg",
    suggested: ["left-coronary-artery"],
  },
];
