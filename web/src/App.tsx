import styles from './App.module.css'
import { KitPreview } from './kit/KitPreview'
import { Body3dDemo } from './body3d/Body3dDemo'
import { PatientApp } from './patient/PatientApp'
import { patientRoute } from './patient/route'
import { DoctorDashboard } from './doctor/DoctorDashboard'
import { LiveScreen } from './live'
import { DoctorTranscriptSlot } from './live/DoctorTranscriptSlot'

// Placeholder only: screens are out of scope for the scaffold. /kit previews the glass kit (docs/DESIGN.md).
export default function App() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/kit') return <KitPreview />
  if (path === '/body3d') return <Body3dDemo />
  const patient = patientRoute(window.location.pathname)
  if (patient) return <PatientApp visitId={patient.visitId} />
  if (path === '/doctor') return <DoctorDashboard transcriptSlot={(api) => <DoctorTranscriptSlot api={api} />} />
  if (path === '/live') return <LiveScreen />
  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>Body Explained</p>
      <h1 className={styles.title}>Frontend scaffold</h1>
      <p className={styles.eyebrow}><a href="/kit">UI kit preview</a></p>
      <p className={styles.eyebrow}><a href="/body3d">3D heart test page</a></p>
      <p className={styles.eyebrow}><a href="/patient">Patient board (sample)</a></p>
      <p className={styles.eyebrow}><a href="/doctor">Doctor live dashboard</a></p>
      <p className={styles.eyebrow}><a href="/live">Live transcript</a></p>
    </main>
  )
}
