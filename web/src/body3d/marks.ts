// Marks as the caller writes them → the heart groups to light, plus the names nothing matched.
import type { MarkKind } from "./bodyScene";
import { findStructure, type AtlasNames, type GroupId } from "./parts";

export type Mark = string | { part: string; kind?: MarkKind };

export function resolveMarks(marked: readonly Mark[], atlas?: AtlasNames): { groups: Map<GroupId, MarkKind>; unmatched: string[] } {
  const groups = new Map<GroupId, MarkKind>();
  const unmatched: string[] = [];
  for (const m of marked) {
    const name = typeof m === "string" ? m : m.part;
    const kind = (typeof m === "string" ? undefined : m.kind) ?? "damaged";
    const ids = findStructure(name, atlas);
    if (!ids.length) unmatched.push(name);
    for (const id of ids) if (!groups.has(id)) groups.set(id, kind);
  }
  return { groups, unmatched };
}
