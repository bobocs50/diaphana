// Calls to server/server.mjs. Shapes: docs/CONTRACTS.md. Keys never reach the browser (ARCHITECTURE.md 2.2).
import type { Fact, LivePromptRequest, LivePromptResponse, Mark, MarkKind } from './types.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function postJson(url: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ApiError(0, 'offline', 'The server did not answer.')
  }
  const json: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(res.status, err?.code ?? `http_${res.status}`, err?.message ?? `The server answered ${res.status}.`)
  }
  return json
}

const KINDS: MarkKind[] = ['damaged', 'important', 'info']
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** The LLM's answer is read defensively: a bad field is dropped, never trusted into the drawing. */
export function parseLivePrompt(json: unknown): LivePromptResponse {
  const o = (json ?? {}) as Record<string, unknown>
  const f13Prompt = str(o.f13Prompt).trim()
  if (!f13Prompt) throw new ApiError(502, 'bad_answer', 'The transcript step gave no F13 request.')
  const marks: Mark[] = (Array.isArray(o.marks) ? o.marks : [])
    .map((m) => (m ?? {}) as Record<string, unknown>)
    .filter((m) => str(m.partId))
    .map((m) => ({
      partId: str(m.partId),
      kind: KINDS.includes(m.kind as MarkKind) ? (m.kind as MarkKind) : 'info',
      note: str(m.note) || undefined,
    }))
  const facts: Fact[] = (Array.isArray(o.facts) ? o.facts : [])
    .map((f) => (f ?? {}) as Record<string, unknown>)
    .map((f) => ({ head: str(f.head), body: str(f.body) }))
    .filter((f) => f.head || f.body)
  const atlasNames: Record<string, string> = {}
  if (o.atlasNames && typeof o.atlasNames === 'object') {
    for (const [k, v] of Object.entries(o.atlasNames as Record<string, unknown>)) if (typeof v === 'string') atlasNames[k] = v
  }
  return { f13Prompt, marks, facts, atlasNames }
}

export async function requestLivePrompt(req: LivePromptRequest, signal?: AbortSignal): Promise<LivePromptResponse> {
  return parseLivePrompt(await postJson('/api/live/prompt', req, signal))
}

/** `POST /api/diagram` as server/routes/f13.mjs takes it today: `{ request, labels, language }`. */
export async function requestDiagram(request: string, language: string, signal?: AbortSignal): Promise<{ svg: string; seconds: number | null }> {
  const json = (await postJson('/api/diagram', { request, labels: true, language }, signal)) as { svg?: unknown; seconds?: unknown }
  const svg = str(json?.svg)
  if (!svg.includes('<svg')) throw new ApiError(502, 'bad_answer', 'F13 answered without a drawing.')
  return { svg, seconds: typeof json.seconds === 'number' ? json.seconds : null }
}

export function describeError(e: unknown): string {
  if (e instanceof ApiError) return e.status ? `${e.status} ${e.code}: ${e.message}` : e.message
  return e instanceof Error ? e.message : 'Unknown error.'
}
