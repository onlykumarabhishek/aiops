/**
 * CI/CD integration — provider-agnostic pipeline model.
 *
 * Replaces the hardcoded sample pipelines on the CI/CD screen with real data by
 * normalizing GitHub Actions / GitLab CI / Jenkins responses into one
 * `UnifiedRun` shape. The normalizers are pure and unit-tested; the route layer
 * performs the authenticated REST calls.
 */

export type RunStatus = "success" | "failed" | "running" | "queued" | "cancelled" | "unknown";

export interface UnifiedRun {
  id: string;
  name: string;
  status: RunStatus;
  branch?: string;
  commit?: string;
  url?: string;
  startedAt?: string;
  durationSec?: number;
}

export type CiProvider = "github" | "gitlab" | "jenkins";

export function mapGithubStatus(status: string | null | undefined, conclusion: string | null | undefined): RunStatus {
  if (status && status !== "completed") return status === "queued" || status === "waiting" ? "queued" : "running";
  switch (conclusion) {
    case "success": return "success";
    case "failure": case "timed_out": case "startup_failure": return "failed";
    case "cancelled": return "cancelled";
    default: return "unknown";
  }
}

export function mapGitlabStatus(status: string | null | undefined): RunStatus {
  switch (status) {
    case "success": return "success";
    case "failed": return "failed";
    case "running": return "running";
    case "pending": case "created": case "waiting_for_resource": return "queued";
    case "canceled": case "cancelled": return "cancelled";
    default: return "unknown";
  }
}

export function mapJenkinsResult(result: string | null | undefined, building?: boolean): RunStatus {
  if (building) return "running";
  switch (result) {
    case "SUCCESS": return "success";
    case "FAILURE": case "UNSTABLE": return "failed";
    case "ABORTED": return "cancelled";
    case null: case undefined: return building ? "running" : "queued";
    default: return "unknown";
  }
}

export function normalizeGithubRuns(payload: unknown): UnifiedRun[] {
  const runs = (payload as { workflow_runs?: Record<string, unknown>[] })?.workflow_runs ?? [];
  return runs.map(r => {
    const started = r.run_started_at as string | undefined;
    const updated = r.updated_at as string | undefined;
    const durationSec = started && updated ? Math.max(0, Math.round((Date.parse(updated) - Date.parse(started)) / 1000)) : undefined;
    return {
      id: String(r.id),
      name: String(r.name ?? r.display_title ?? "workflow"),
      status: mapGithubStatus(r.status as string, r.conclusion as string),
      branch: r.head_branch as string | undefined,
      commit: (r.head_sha as string | undefined)?.slice(0, 8),
      url: r.html_url as string | undefined,
      startedAt: started,
      durationSec,
    };
  });
}

export function normalizeGitlabPipelines(payload: unknown): UnifiedRun[] {
  const pipelines = (Array.isArray(payload) ? payload : []) as Record<string, unknown>[];
  return pipelines.map(p => ({
    id: String(p.id),
    name: `pipeline #${p.id}`,
    status: mapGitlabStatus(p.status as string),
    branch: p.ref as string | undefined,
    commit: (p.sha as string | undefined)?.slice(0, 8),
    url: p.web_url as string | undefined,
    startedAt: (p.created_at as string | undefined),
    durationSec: typeof p.duration === "number" ? p.duration : undefined,
  }));
}

export function normalizeJenkinsBuilds(payload: unknown): UnifiedRun[] {
  const builds = (payload as { builds?: Record<string, unknown>[] })?.builds ?? [];
  return builds.map(b => ({
    id: String(b.number ?? b.id),
    name: `#${b.number ?? b.id}`,
    status: mapJenkinsResult(b.result as string, b.building as boolean),
    url: b.url as string | undefined,
    startedAt: b.timestamp ? new Date(Number(b.timestamp)).toISOString() : undefined,
    durationSec: typeof b.duration === "number" ? Math.round(b.duration / 1000) : undefined,
  }));
}

/** Aggregate health of a set of runs (most recent per branch not modelled — simple rollup). */
export function pipelineHealth(runs: UnifiedRun[]): { total: number; success: number; failed: number; running: number; successRate: number } {
  const total = runs.length;
  const success = runs.filter(r => r.status === "success").length;
  const failed = runs.filter(r => r.status === "failed").length;
  const running = runs.filter(r => r.status === "running" || r.status === "queued").length;
  const completed = success + failed;
  return { total, success, failed, running, successRate: completed ? Math.round((success / completed) * 100) : 0 };
}
