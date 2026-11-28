import { Stage } from './stage/Stage'

// One URL, one stage: no pages, no routes, no links (docs/FRONTEND.md 2). The kit preview and the doctor,
// live and patient components stay in src/ as parts for the next build steps; none of them is a page.
export default function App() {
  return <Stage />
}
