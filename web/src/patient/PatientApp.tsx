import { useMemo, useState } from "react";
import { isLevel, type Visit } from "./api";
import { CodeGate } from "./CodeGate";
import { Explore } from "./Explore";
import type { Case } from "./build";
import { findSample, SAMPLE_DOCTOR, SAMPLES } from "./sample";

export function PatientApp({ visitId }: { visitId: string | null }) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const sampleCase = useMemo<Case>(() => ({ diagnosis: SAMPLES[0].name, sample: SAMPLES[0], marked: SAMPLES[0].marked }), []);
  const visitCase = useMemo<Case | null>(() => {
    if (!visit) return null;
    const sample = findSample(visit.diagnosis);
    return { diagnosis: visit.diagnosis || "Your diagnosis", sample, marked: visit.marked };
  }, [visit]);

  if (!visitId) {
    return <Explore visitId="sample" greeting={`From ${SAMPLE_DOCTOR}, for a sample patient`} isSample initialLevel="senior" case={sampleCase} />;
  }
  if (!visit || !visitCase) return <CodeGate visitId={visitId} onUnlock={setVisit} />;
  return (
    <Explore
      visitId={visitId}
      greeting={`From your doctor, for ${visit.patientName || "you"}`}
      isSample={!!visitCase.sample}
      initialLevel={isLevel(visit.level) ? visit.level : "senior"}
      case={visitCase}
    />
  );
}
