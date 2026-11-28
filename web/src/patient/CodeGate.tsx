import { useState } from "react";
import { Lock } from "lucide-react";
import { Button, Eyebrow, Glass } from "../kit";
import { checkCode, startCode, type Visit } from "./api";
import styles from "./CodeGate.module.css";

// The visit is never shown before the phone code is checked (docs/CONTRACTS.md, Phone code).
export function CodeGate({ visitId, onUnlock }: { visitId: string; onUnlock: (visit: Visit) => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await startCode(visitId);
    setBusy(false);
    if (r.ok) setSent(true);
    else setError(r.message);
  };

  const check = async () => {
    setBusy(true);
    setError(null);
    const r = await checkCode(visitId, code);
    setBusy(false);
    if (r.ok) onUnlock(r.value);
    else setError(r.status === 429 ? "Too many tries. Ask your doctor to send a new code." : r.message);
  };

  return (
    <main className={styles.page}>
      <Glass className={styles.card}>
        <Lock size={22} strokeWidth={1.5} aria-hidden="true" />
        <Eyebrow>Your visit</Eyebrow>
        <h1 className={styles.head}>Your doctor sent you a drawing</h1>
        <p className={styles.body}>To keep it private, we text a 6-digit code to the phone number your doctor has.</p>
        {!sent ? (
          <Button disabled={busy} onClick={send}>{busy ? "Sending…" : "Text me the code"}</Button>
        ) : (
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6) void check();
            }}
          >
            <input
              className={styles.code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              aria-label="6-digit code"
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <Button type="submit" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Open my board"}</Button>
          </form>
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.alt}>
          No visit yet? <a href="/patient">Open the sample visit</a>
        </p>
      </Glass>
    </main>
  );
}
