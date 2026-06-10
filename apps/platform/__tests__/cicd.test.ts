import { describe, it, expect } from "vitest";
import {
  mapGithubStatus, mapGitlabStatus, mapJenkinsResult,
  normalizeGithubRuns, normalizeGitlabPipelines, normalizeJenkinsBuilds, pipelineHealth,
} from "@/lib/cicd";

describe("status mappers", () => {
  it("maps GitHub status/conclusion", () => {
    expect(mapGithubStatus("completed", "success")).toBe("success");
    expect(mapGithubStatus("completed", "failure")).toBe("failed");
    expect(mapGithubStatus("in_progress", null)).toBe("running");
    expect(mapGithubStatus("queued", null)).toBe("queued");
  });
  it("maps GitLab + Jenkins", () => {
    expect(mapGitlabStatus("success")).toBe("success");
    expect(mapGitlabStatus("canceled")).toBe("cancelled");
    expect(mapJenkinsResult("SUCCESS")).toBe("success");
    expect(mapJenkinsResult(null, true)).toBe("running");
    expect(mapJenkinsResult("FAILURE")).toBe("failed");
  });
});

describe("normalizers", () => {
  it("normalizes GitHub workflow runs (with duration)", () => {
    const runs = normalizeGithubRuns({ workflow_runs: [
      { id: 1, name: "CI", status: "completed", conclusion: "success", head_branch: "main", head_sha: "abcdef123456", html_url: "u", run_started_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:02:00Z" },
    ] });
    expect(runs[0]).toMatchObject({ id: "1", status: "success", branch: "main", commit: "abcdef12", durationSec: 120 });
  });
  it("normalizes GitLab pipelines and Jenkins builds", () => {
    const gl = normalizeGitlabPipelines([{ id: 9, ref: "dev", sha: "deadbeef00", status: "failed", web_url: "w", duration: 45 }]);
    expect(gl[0]).toMatchObject({ id: "9", status: "failed", branch: "dev", durationSec: 45 });
    const jk = normalizeJenkinsBuilds({ builds: [{ number: 7, result: "SUCCESS", building: false, duration: 30000, timestamp: 1735689600000 }] });
    expect(jk[0]).toMatchObject({ id: "7", status: "success", durationSec: 30 });
  });
});

describe("pipelineHealth", () => {
  it("rolls up success rate over completed runs", () => {
    const h = pipelineHealth([
      { id: "1", name: "a", status: "success" },
      { id: "2", name: "b", status: "success" },
      { id: "3", name: "c", status: "failed" },
      { id: "4", name: "d", status: "running" },
    ]);
    expect(h).toMatchObject({ total: 4, success: 2, failed: 1, running: 1, successRate: 67 });
  });
});
