/**
 * State-based drift detection.
 *
 * Replaces the previous heuristic (which only compared EC2 power-state) with a
 * true desired-vs-live diff over a stack's recorded remote state. Given the
 * resources the IaC state says should exist and the resources actually present
 * in the cloud, it reports:
 *   - removed:  in state, missing live      (resource destroyed/deleted out-of-band)
 *   - added:    live, not in state          (unmanaged / drifted-in resource)
 *   - modified: present in both, attributes differ (with the changed fields)
 *
 * Pure and unit-tested; the route handler supplies `desired` (from StateVersion)
 * and `live` (from provider SDK calls).
 */

export interface ResourceState {
  id: string;                              // stable resource identifier (arn / id)
  type: string;                            // e.g. "aws_instance"
  attributes: Record<string, unknown>;     // normalized attributes to compare
}

export type DriftKind = "added" | "removed" | "modified";

export interface DriftItem {
  resourceId: string;
  type: string;
  kind: DriftKind;
  changedFields?: string[];
  expected?: Record<string, unknown>;
  actual?: Record<string, unknown>;
}

export interface DriftReport {
  inSync: boolean;
  total: number;
  items: DriftItem[];
  counts: { added: number; removed: number; modified: number };
}

/** Compare a set of attributes; returns the keys whose values differ. */
export function changedFields(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  ignore: string[] = []
): string[] {
  const ignoreSet = new Set(ignore);
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  const changed: string[] = [];
  for (const k of keys) {
    if (ignoreSet.has(k)) continue;
    if (!deepEqual(expected[k], actual[k])) changed.push(k);
  }
  return changed.sort();
}

export function diffState(
  desired: ResourceState[],
  live: ResourceState[],
  opts: { ignoreFields?: string[] } = {}
): DriftReport {
  const ignore = opts.ignoreFields ?? [];
  const desiredById = new Map(desired.map(r => [r.id, r]));
  const liveById = new Map(live.map(r => [r.id, r]));
  const items: DriftItem[] = [];

  for (const d of desired) {
    const l = liveById.get(d.id);
    if (!l) {
      items.push({ resourceId: d.id, type: d.type, kind: "removed", expected: d.attributes });
      continue;
    }
    const cf = changedFields(d.attributes, l.attributes, ignore);
    if (cf.length) {
      items.push({
        resourceId: d.id,
        type: d.type,
        kind: "modified",
        changedFields: cf,
        expected: pick(d.attributes, cf),
        actual: pick(l.attributes, cf),
      });
    }
  }

  for (const l of live) {
    if (!desiredById.has(l.id)) {
      items.push({ resourceId: l.id, type: l.type, kind: "added", actual: l.attributes });
    }
  }

  const counts = {
    added: items.filter(i => i.kind === "added").length,
    removed: items.filter(i => i.kind === "removed").length,
    modified: items.filter(i => i.kind === "modified").length,
  };
  return { inSync: items.length === 0, total: items.length, items, counts };
}

function pick(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = obj[k];
  return out;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === "object") {
    return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
  }
  return false;
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.keys(v as Record<string, unknown>).sort().reduce((acc, k) => {
      acc[k] = sortKeys((v as Record<string, unknown>)[k]);
      return acc;
    }, {} as Record<string, unknown>);
  }
  return v;
}
