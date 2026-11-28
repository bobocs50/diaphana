import type { TreatmentStep } from "./aclTreatment";
import styles from "./AclLesson.module.css";

export function TreatmentDiagram({step}: {step: TreatmentStep}) {
  const rehab = step === "quadriceps" || step === "hamstrings";
  const graft = step === "pass-graft" || step === "fix-hamstring";
  return <svg viewBox="0 0 400 250" role="img" aria-label={rehab ? "Side view of the thigh muscles highlighted in rehabilitation" : "Schematic cutaway of the ACL reconstruction"}>
    <path className={styles.bone} d="M145 -12h42l-1 63q0 14 14 30q24 24 14 41q-9 13-31 5q-10 7-29 3q-25-7-23-27q2-15 14-30z"/>
    <path className={styles.bone} d="M136 149q9-10 33-7q18 3 35-2q20-3 30 5q0 13-20 23q-14 8-16 28l-3 62h-44l-2-61q-1-20-12-28q-11-11-1-20z"/>
    {rehab ? <>
      <text x="380" y="23" textAnchor="end">Front →</text>
      <path d={step === "quadriceps" ? "M208 5q20 31 12 62q-1 16-12 28q-15-19-15-44q-1-30 4-46z" : "M123 8q-25 31-26 68q-1 28 14 43q14-24 19-52q5-31 0-59z"} fill="#257d73"/>
      <text x={step === "quadriceps" ? 238 : 14} y="58">{step === "quadriceps" ? "Quadriceps" : "Hamstrings"}</text>
    </> : <>
      <g fill="none" stroke="#687f90" strokeWidth="13">
        <path d="M186 109L143 74"/><path d="M182 146l17 45"/>
      </g>
      {graft && <path d="M197 186l-15-40l4-37l-27-22" stroke="#008673" strokeWidth="6.5" strokeLinejoin="round" fill="none"/>}
      {step === "fix-hamstring" && <>
        <path d="M159 87l-19-12m21 10l-17-14" fill="none" stroke="#30394c" strokeWidth="1.8"/>
        <path d="M137 78l9-13" stroke="#a65718" strokeWidth="5" strokeLinecap="round"/>
        <g transform="translate(199 188) rotate(-20)"><rect x="-3" y="-23" width="6" height="23" rx="2" fill="#99501a"/>{[0,1,2,3,4].map(n=><path key={n} d={'M-4 '+(-21+n*4)+'l8 2'} stroke="#e2a463" strokeWidth="2"/>)}</g>
        <path d="M132 72H84m120 110h59" fill="none" stroke="#784515"/><text x="15" y="66">1 · Button</text><text x="273" y="194">2 · Screw</text>
      </>}
      <text x="227" y="54">Thigh bone</text><text x="41" y="219">Shin bone</text>
      {step === "tunnels" && <><text x="12" y="91">Bone tunnels</text><path d="M111 89l40-7" stroke="#586b7b"/></>}
      {graft && <><text x="263" y="122" fill="#007360">Tendon graft</text><path d="M257 118l-73 10" stroke="#007360"/></>}
    </>}
  </svg>;
}
