// SAMPLE DATA. Shown only when the server cannot answer, and always labelled "sample" on screen (AGENTS.md).
// The transcript and answer are the example in docs/CONTRACTS.md, word for word; the drawing is the
// F13 knee the team drew on 28 Nov, read from samples/ so there is one copy (vite.config.ts allows '..').
// No facts are made up here: the contract example has none, so the sample has none.
import type { LivePromptResponse } from './types.ts'
import kneeSvg from '../../../samples/knee-labelled.svg?raw'

export const SAMPLE_TRANSCRIPT = '…the front cruciate ligament in your left knee is partly torn…'

export const SAMPLE_PROMPT: LivePromptResponse = {
  f13Prompt:
    'Labelled side view of a left knee: femur, tibia, patella, ACL (id acl), PCL (id pcl), medial meniscus (id meniscus-medial). Clean medical illustration.',
  marks: [{ partId: 'acl', kind: 'damaged', note: 'partial tear' }],
  facts: [],
  atlasNames: { acl: 'Anterior cruciate ligament' },
}

export const SAMPLE_SVG = kneeSvg
