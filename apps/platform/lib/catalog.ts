/**
 * Service catalog & golden paths (Internal-Developer-Platform core).
 *
 * Three pure capabilities, all unit-tested:
 *   - validateParams : validate + coerce scaffold inputs against a template's
 *                      parameter spec.
 *   - renderTemplate : substitute {{param}} placeholders in template file paths
 *                      and contents (the "golden path" scaffolding).
 *   - computeScorecard : data-driven service maturity scoring over a catalog
 *                      entity (ownership, docs, on-call, tier, etc.).
 *
 * Persistence (CatalogEntry / ServiceTemplate / ScaffoldRequest) and any side
 * effects (e.g. creating an IaC Stack from a rendered template) live in routes.
 */

export type ParamType = "string" | "number" | "boolean" | "enum";

export interface TemplateParam {
  name: string;
  type: ParamType;
  required?: boolean;
  default?: unknown;
  options?: string[];     // for enum
  pattern?: string;       // regex for string
}

export interface TemplateFile {
  path: string;
  content: string;
}

export interface ServiceTemplateDef {
  id: string;
  name: string;
  description: string;
  provider: "aws" | "azure" | "gcp" | "none";
  params: TemplateParam[];
  files: TemplateFile[];
}

export interface ValidateResult {
  ok: boolean;
  values: Record<string, unknown>;
  errors: string[];
}

export function validateParams(params: TemplateParam[], provided: Record<string, unknown>): ValidateResult {
  const values: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const p of params) {
    let v = provided[p.name];
    if (v === undefined || v === null || v === "") {
      if (p.default !== undefined) { values[p.name] = p.default; continue; }
      if (p.required) { errors.push(`Missing required parameter: ${p.name}`); continue; }
      continue;
    }
    switch (p.type) {
      case "number": {
        const n = Number(v);
        if (Number.isNaN(n)) { errors.push(`${p.name} must be a number`); continue; }
        v = n; break;
      }
      case "boolean": {
        v = v === true || v === "true"; break;
      }
      case "enum": {
        if (!p.options?.includes(String(v))) { errors.push(`${p.name} must be one of: ${(p.options ?? []).join(", ")}`); continue; }
        break;
      }
      case "string": {
        v = String(v);
        if (p.pattern && !new RegExp(p.pattern).test(v as string)) { errors.push(`${p.name} does not match required format`); continue; }
        break;
      }
    }
    values[p.name] = v;
  }
  return { ok: errors.length === 0, values, errors };
}

/** Substitute {{param}} placeholders in file paths and contents. */
export function renderTemplate(files: TemplateFile[], values: Record<string, unknown>): TemplateFile[] {
  const substitute = (s: string) =>
    s.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) =>
      key in values ? String(values[key]) : `{{${key}}}`
    );
  return files.map(f => ({ path: substitute(f.path), content: substitute(f.content) }));
}

export interface ScorecardCheck {
  id: string;
  label: string;
  weight: number;
  field: string;                 // entity attribute to inspect
  expect: "truthy" | "nonEmpty" | { equals: unknown } | { oneOf: unknown[] };
}

export interface ScorecardResult {
  score: number;                 // 0–100
  grade: "A" | "B" | "C" | "D" | "F";
  results: { id: string; label: string; passed: boolean; weight: number }[];
}

export function computeScorecard(entity: Record<string, unknown>, checks: ScorecardCheck[]): ScorecardResult {
  let earned = 0, total = 0;
  const results = checks.map(c => {
    total += c.weight;
    const val = entity[c.field];
    let passed = false;
    if (c.expect === "truthy") passed = Boolean(val);
    else if (c.expect === "nonEmpty") passed = val !== undefined && val !== null && String(val).trim() !== "";
    else if (typeof c.expect === "object" && "equals" in c.expect) passed = val === c.expect.equals;
    else if (typeof c.expect === "object" && "oneOf" in c.expect) passed = c.expect.oneOf.includes(val);
    if (passed) earned += c.weight;
    return { id: c.id, label: c.label, passed, weight: c.weight };
  });
  const score = total === 0 ? 0 : Math.round((earned / total) * 100);
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  return { score, grade, results };
}

/** Default service-maturity scorecard checks. */
export const DEFAULT_SCORECARD: ScorecardCheck[] = [
  { id: "owner", label: "Has an owner", weight: 25, field: "owner", expect: "nonEmpty" },
  { id: "repo", label: "Has a source repo", weight: 15, field: "repo", expect: "nonEmpty" },
  { id: "docs", label: "Has documentation", weight: 15, field: "docsUrl", expect: "nonEmpty" },
  { id: "oncall", label: "Has an on-call/escalation", weight: 20, field: "onCall", expect: "nonEmpty" },
  { id: "tier", label: "Criticality tier assigned", weight: 10, field: "tier", expect: { oneOf: ["1", "2", "3"] } },
  { id: "slo", label: "Has an SLO defined", weight: 15, field: "hasSlo", expect: "truthy" },
];

/** Built-in golden-path templates. */
export const BUILTIN_TEMPLATES: ServiceTemplateDef[] = [
  {
    id: "aws-s3-static-site",
    name: "AWS S3 Static Website",
    description: "An S3 bucket configured for static website hosting, tagged per policy.",
    provider: "aws",
    params: [
      { name: "bucketName", type: "string", required: true, pattern: "^[a-z0-9.-]{3,63}$" },
      { name: "environment", type: "enum", required: true, options: ["dev", "staging", "prod"], default: "dev" },
      { name: "owner", type: "string", required: true },
    ],
    files: [
      {
        path: "main.tf",
        content: [
          'resource "aws_s3_bucket" "site" {',
          '  bucket = "{{bucketName}}"',
          '  tags = { Environment = "{{environment}}", Owner = "{{owner}}", ManagedBy = "expleo-platform" }',
          "}",
          'resource "aws_s3_bucket_website_configuration" "site" {',
          '  bucket = aws_s3_bucket.site.id',
          '  index_document { suffix = "index.html" }',
          "}",
        ].join("\n"),
      },
    ],
  },
  {
    id: "aws-microservice",
    name: "AWS Containerized Microservice",
    description: "An ECR repo + tagged ECS-ready scaffold for a microservice.",
    provider: "aws",
    params: [
      { name: "serviceName", type: "string", required: true, pattern: "^[a-z][a-z0-9-]{1,40}$" },
      { name: "environment", type: "enum", required: true, options: ["dev", "staging", "prod"], default: "dev" },
      { name: "owner", type: "string", required: true },
    ],
    files: [
      {
        path: "main.tf",
        content: [
          'resource "aws_ecr_repository" "svc" {',
          '  name = "{{serviceName}}"',
          '  tags = { Environment = "{{environment}}", Owner = "{{owner}}", ManagedBy = "expleo-platform" }',
          "}",
        ].join("\n"),
      },
    ],
  },
];
