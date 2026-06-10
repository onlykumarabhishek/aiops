import { describe, it, expect } from "vitest";
import { validateParams, renderTemplate, computeScorecard, DEFAULT_SCORECARD, BUILTIN_TEMPLATES, TemplateParam } from "@/lib/catalog";

describe("validateParams", () => {
  const params: TemplateParam[] = [
    { name: "bucketName", type: "string", required: true, pattern: "^[a-z0-9-]{3,20}$" },
    { name: "environment", type: "enum", required: true, options: ["dev", "prod"], default: "dev" },
    { name: "count", type: "number" },
    { name: "public", type: "boolean" },
  ];
  it("applies defaults and coerces types", () => {
    const r = validateParams(params, { bucketName: "my-bucket", count: "3", public: "true" });
    expect(r.ok).toBe(true);
    expect(r.values).toEqual({ bucketName: "my-bucket", environment: "dev", count: 3, public: true });
  });
  it("reports missing required and bad enum/pattern", () => {
    expect(validateParams(params, {}).errors).toContain("Missing required parameter: bucketName");
    expect(validateParams(params, { bucketName: "AB", environment: "dev" }).ok).toBe(false); // pattern fail
    expect(validateParams(params, { bucketName: "ok-name", environment: "x" }).ok).toBe(false); // enum fail
  });
});

describe("renderTemplate", () => {
  it("substitutes placeholders in paths and contents, leaving unknown ones", () => {
    const out = renderTemplate(
      [{ path: "{{name}}/main.tf", content: 'bucket = "{{name}}-{{env}}"  # {{unknown}}' }],
      { name: "web", env: "prod" }
    );
    expect(out[0].path).toBe("web/main.tf");
    expect(out[0].content).toBe('bucket = "web-prod"  # {{unknown}}');
  });
});

describe("computeScorecard", () => {
  it("scores and grades a fully-documented service as A", () => {
    const entity = { owner: "team-x", repo: "git://r", docsUrl: "http://d", onCall: "pd", tier: "1", hasSlo: true };
    const r = computeScorecard(entity, DEFAULT_SCORECARD);
    expect(r.score).toBe(100);
    expect(r.grade).toBe("A");
  });
  it("penalizes missing ownership/docs", () => {
    const r = computeScorecard({ tier: "2" }, DEFAULT_SCORECARD);
    expect(r.score).toBeLessThan(40);
    expect(r.grade).toBe("F");
    expect(r.results.find(x => x.id === "owner")!.passed).toBe(false);
  });
});

describe("BUILTIN_TEMPLATES", () => {
  it("ships golden paths that render valid-looking HCL", () => {
    const t = BUILTIN_TEMPLATES.find(x => x.id === "aws-s3-static-site")!;
    const v = validateParams(t.params, { bucketName: "my-site", environment: "prod", owner: "kumar" });
    expect(v.ok).toBe(true);
    const files = renderTemplate(t.files, v.values);
    expect(files[0].content).toContain('bucket = "my-site"');
    expect(files[0].content).toContain('Owner = "kumar"');
  });
});
