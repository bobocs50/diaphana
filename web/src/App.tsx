import styles from './App.module.css'
import { KitPreview } from './kit/KitPreview'
import { Body3dDemo } from './body3d/Body3dDemo'

// Placeholder only: screens are out of scope for the scaffold. /kit previews the glass kit (docs/DESIGN.md).
export default function App() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/kit') return <KitPreview />
  if (path === '/body3d') return <Body3dDemo />
  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>Body Explained</p>
      <h1 className={styles.title}>Frontend scaffold</h1>
      <p className={styles.eyebrow}><a href="/kit">UI kit preview</a></p>
      <p className={styles.eyebrow}><a href="/body3d">3D heart test page</a></p>
    </main>
  )
}
