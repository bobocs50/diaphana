import { useState, type FormEvent } from "react";
import lockup from "../assets/diaphana-lockup.svg";
import { Glass, Pill } from "../kit";
import styles from "./WaitlistPage.module.css";

export function WaitlistPage() {
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "error">("ready");

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "saving") return;
    const email = new FormData(event.currentTarget).get("email");
    setStatus("saving");
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      setStatus(response.ok && result?.ok === true ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className={styles.page}>
      <header>
        <a className={styles.brand} href="/" aria-label="Back to Diaphana">
          <img src={lockup} alt="Diaphana" />
        </a>
      </header>
      <main className={styles.main}>
        <Glass as="section" className={styles.card} aria-labelledby="waitlist-title">
          <h1 id="waitlist-title">Join the Diaphana waitlist</h1>
          {status === "saved" ? (
            <p role="status">You’re on the list. We’ll email you when early access opens.</p>
          ) : (
            <>
              <p>Diaphana helps doctors show patients what’s happening in their body and gives patients an explanation they can revisit after the appointment.</p>
              <form className={styles.form} onSubmit={join}>
                <label htmlFor="waitlist-email">Email address</label>
                <input id="waitlist-email" name="email" type="email" autoComplete="email" maxLength={254} required />
                <p className={styles.note}>We’ll email you when early access opens.</p>
                <Pill type="submit" mark="arrow" tone="pale" disabled={status === "saving"}>
                  {status === "saving" ? "Joining…" : "Join the waitlist"}
                </Pill>
                {status === "error" && <p role="alert">We couldn’t save your signup. Please check your email address and try again.</p>}
              </form>
            </>
          )}
        </Glass>
      </main>
    </div>
  );
}
