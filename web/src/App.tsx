import styles from './App.module.css'
import { KitPreview } from './kit/KitPreview'

// Placeholder only: screens are out of scope for the scaffold. /kit previews the glass kit (docs/DESIGN.md).
export default function App() {
  if (window.location.pathname.replace(/\/$/, '') === '/kit') return <KitPreview />
  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>Body Explained</p>
      <h1 className={styles.title}>Frontend scaffold</h1>
      <p className={styles.eyebrow}><a href="/kit">UI kit preview</a></p>
    </main>
  )
}
