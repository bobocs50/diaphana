import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Mono } from "../kit";
import { createVisit, startCode } from "./api";
import styles from "./DoctorDashboard.module.css";

type Props = {
  diagnosis: string;
  level: string;
  marked: string[];
  svgText: string | null;
  sent: boolean;
  onSent: () => void;
};

type Result = { visitId: string; link?: string; codeSent: boolean; note?: string };

// "Send to patient" stores the visit and has Vonage text the phone code (docs/CONTRACTS.md "Visits").
export function SendToPatient({ diagnosis, level, marked, svgText, sent, onSent }: Props) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!svgText) return setError("Draw or load a diagram first.");
    setBusy(true);
    setError(null);
    const visit = await createVisit({ patientName: name.trim(), phone, diagnosis, level, marked, diagramSvg: svgText });
    if (!visit.ok) {
      setBusy(false);
      return setError(visit.message);
    }
    const code = await startCode(visit.body.visitId);
    setBusy(false);
    setResult({
      visitId: visit.body.visitId,
      // The server does not return a link yet; /visit/<id> is the patient route (web/src/patient/route.ts).
      link: visit.body.link ?? `${window.location.origin}/visit/${visit.body.visitId}`,
      codeSent: code.ok,
      note: code.ok ? undefined : code.message,
    });
    onSent();
  }

  if (sent && result) {
    return (
      <div className={styles.sent} role="status">
        <p className={styles.sentHead}>Sent to {name.trim() || "the patient"}</p>
        <p>
          Visit <Mono>{result.visitId}</Mono>
        </p>
        {result.link && (
          <p>
            <a href={result.link}>{result.link}</a>
          </p>
        )}
        <p className={styles.dim}>
          {result.codeSent ? "The phone code is on its way by text." : `No code was texted: ${result.note}`}
        </p>
      </div>
    );
  }

  return (
    <form className={styles.sendForm} onSubmit={submit}>
      <label>
        <span>Patient name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="First name" />
      </label>
      <label>
        <span>Mobile with country code</span>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="off"
          placeholder="+49 …"
          required
        />
      </label>
      {error && <p className={styles.error}>{error}</p>}
      <Button type="submit" disabled={busy || !svgText}>
        {busy ? "Sending" : "Send to patient"}
      </Button>
    </form>
  );
}
