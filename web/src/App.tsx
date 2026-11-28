import type { ReactNode } from 'react'
import { Stage } from './stage/Stage'
import { KitPreview } from './kit/KitPreview'
import { Body3dDemo } from './body3d/Body3dDemo'
import { PatientApp } from './patient/PatientApp'
import { patientRoute } from './patient/route'
import { DoctorDashboard } from './doctor/DoctorDashboard'
import { LiveScreen } from './live'
import { DoctorTranscriptSlot } from './live/DoctorTranscriptSlot'

// The lanes' own test pages from before the stage. Nothing links to them; they keep the light look they
// were built in until build steps 3-4 of docs/FRONTEND.md fold their parts into the stage.
function lanePage(pathname: string): ReactNode {
  const path = pathname.replace(/\/$/, '')
  if (path === '/body3d') return <Body3dDemo />
  const patient = patientRoute(pathname)
  if (patient) return <PatientApp visitId={patient.visitId} />
  if (path === '/doctor') return <DoctorDashboard transcriptSlot={(api) => <DoctorTranscriptSlot api={api} />} />
  if (path === '/live') return <LiveScreen />
  return null
}

// The product is one stage: no pages, no links (docs/FRONTEND.md 2).
export default function App() {
  if (window.location.pathname.replace(/\/$/, '') === '/kit') return <KitPreview />
  const page = lanePage(window.location.pathname)
  return page ? <div data-theme="light">{page}</div> : <Stage />
}
