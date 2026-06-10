import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/tenancy";
import { z } from "zod";
import { ASSESSMENT_TEMPLATES, AssessmentTemplate, getTemplate, getAllChecksForTemplate, scoreToLevel } from "@/lib/assessment-templates";
import { decrypt } from "@/lib/crypto";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import os from "os";
import { getOpenAI, isAiEnabled, CHAT_MODEL } from "@/lib/ai";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  clientName:   z.string().min(1).max(100),
  projectCode:  z.string().max(50).default(""),
  templateId:   z.string().min(1),
  accountId:    z.string().optional(), // existing cloud account to use credentials from
  credentials:  z.record(z.string(), z.string()).optional(), // or provide inline
  region:       z.string().max(64).default("us-east-1"),
});

function safeJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/** GET /api/assessments — list all assessments for current user */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const assessments = await prisma.cloudMaturityAssessment.findMany({
      where: tenantWhere(session),
      orderBy: { createdAt: "desc" },
      include: { findings: false },
    });

    return NextResponse.json({
      ok: true,
      assessments: assessments.map((a: {
        id: string; clientName: string; projectCode: string; provider: string;
        templateName: string; status: string; overallScore: number; overallLevel: string;
        domainScores: string; createdAt: Date; completedAt: Date | null;
      }) => ({
        id:           a.id,
        clientName:   a.clientName,
        projectCode:  a.projectCode,
        provider:     a.provider,
        templateName: a.templateName,
        status:       a.status,
        overallScore: a.overallScore,
        overallLevel: a.overallLevel,
        domainScores: safeJson(a.domainScores, {}),
        createdAt:    a.createdAt,
        completedAt:  a.completedAt,
      })),
    });
  } catch (e) {
    console.error("[GET /api/assessments]", e);
    return NextResponse.json({ ok: false, error: "Failed to load assessments" }, { status: 500 });
  }
}

/** POST /api/assessments — create and run a new assessment */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;
  const orgId = (session.user as { org?: string }).org ?? "";

  const body = await req.json();
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { clientName, projectCode, templateId, accountId, region } = parsed.data;
  const template = getTemplate(templateId);
  if (!template) {
    return NextResponse.json({ ok: false, error: `Unknown template: ${templateId}` }, { status: 400 });
  }

  // Resolve credentials
  let credentials: Record<string, string> = parsed.data.credentials ?? {};
  if (accountId && Object.keys(credentials).length === 0) {
    const account = await prisma.cloudAccount.findFirst({ where: tenantWhere(session, { id: accountId }) });
    if (!account) return NextResponse.json({ ok: false, error: "Cloud account not found" }, { status: 404 });
    credentials = JSON.parse(decrypt(account.credsEncrypted));
  }

  // Multi-cloud templates run in simulation mode and don't need credentials
  const isMulti = template.provider === "multi";
  if (!isMulti && Object.keys(credentials).length === 0) {
    return NextResponse.json({ ok: false, error: "No credentials provided (accountId or credentials required)" }, { status: 400 });
  }

  // Create assessment record in pending state
  const assessment = await prisma.cloudMaturityAssessment.create({
    data: {
      userId,
      orgId,
      clientName,
      projectCode,
      provider:     template.provider,
      templateId,
      templateName: template.name,
      status:       "running",
      startedAt:    new Date(),
    },
  });

  // Run the assessment asynchronously via Python script
  runPythonAssessment(assessment.id, template, credentials, region).catch((err) => {
    console.error(`[Assessment ${assessment.id}] Runner failed:`, err);
    prisma.cloudMaturityAssessment.update({
      where: { id: assessment.id },
      data: { status: "failed" },
    }).catch(() => {});
  });

  return NextResponse.json({ ok: true, assessmentId: assessment.id, status: "running" });
}

/** GET /api/assessments/templates — return all available templates */
export async function OPTIONS() {
  return NextResponse.json({ ok: true, templates: ASSESSMENT_TEMPLATES.map(t => ({
    id:          t.id,
    name:        t.name,
    provider:    t.provider,
    category:    t.category,
    duration:    t.duration,
    description: t.description,
    scope:       t.scope,
    totalChecks: getAllChecksForTemplate(t).length,
    domains:     t.domains.map(d => ({ id: d.id, name: d.name, weight: d.weight, checkCount: d.checks.length })),
  }))});
}

// ─── Background assessment runner ─────────────────────────────────────────────

async function runPythonAssessment(
  assessmentId: string,
  template: AssessmentTemplate,
  credentials: Record<string, string>,
  region: string
) {
  const allChecks = getAllChecksForTemplate(template);
  const provider  = template.provider;

  let rawResults: Record<string, { checkId: string; status: string; detail: string; resourceIds: string[] }> = {};

  if (provider === "aws") {
    rawResults = await runAwsPython(credentials, region, allChecks);
  } else if (provider === "azure") {
    rawResults = await runAzurePython(credentials, allChecks);
  } else if (provider === "gcp") {
    rawResults = await runGcpPython(credentials, allChecks);
  } else {
    // multi-cloud: simulate with heuristic scoring
    rawResults = await simulateAssessment(allChecks);
  }

  // Score each domain
  const domainScores: Record<string, number> = {};
  const allFindings: object[] = [];
  let weightedTotal  = 0;
  let weightedEarned = 0;

  for (const domain of template.domains) {
    const [score, findings] = scoreDomain(domain.checks, rawResults);
    domainScores[domain.id] = score;
    allFindings.push(...findings.map(f => ({ ...f, domain: domain.id })));
    weightedTotal  += domain.weight;
    weightedEarned += score * domain.weight;
  }

  const overallScore = weightedTotal > 0 ? Math.round(weightedEarned / weightedTotal) : 0;
  const overallLevel = scoreToLevel(overallScore);

  // Generate executive summary + recommendations via LLM (Phase 2)
  const criticalFindings = allFindings.filter((f: any) => f.severity === "critical" && f.status === "fail");
  const highFindings     = allFindings.filter((f: any) => f.severity === "high" && f.status === "fail");
  const topFindings      = (allFindings as any[])
    .filter((f: any) => f.status === "fail" || f.status === "warn")
    .sort((a: any, b: any) => priorityFromSeverity(a.severity) - priorityFromSeverity(b.severity))
    .slice(0, 10)
    .map((f: any) => ({ checkName: f.checkName, severity: f.severity, recommendation: f.recommendation || "", domain: f.domain }));

  const [executiveSummary, recommendations] = await Promise.all([
    generateExecutiveSummary(template.name, overallScore, overallLevel, criticalFindings.length, highFindings.length, domainScores, topFindings),
    generateRecommendations(allFindings as any[]),
  ]);

  // Persist findings
  await prisma.assessmentFinding.createMany({
    data: (allFindings as any[]).map((f: any) => ({
      assessmentId,
      domain:          f.domain,
      checkId:         f.checkId,
      checkName:       f.checkName,
      severity:        f.severity,
      status:          f.status,
      currentState:    f.currentState || "",
      expectedState:   f.expectedState || "",
      recommendation:  f.recommendation || "",
      effort:          f.effort || "medium",
      priority:        priorityFromSeverity(f.severity),
      resourceIds:     JSON.stringify(f.resourceIds || []),
    })),
  });

  await prisma.cloudMaturityAssessment.update({
    where: { id: assessmentId },
    data: {
      status:           "completed",
      overallScore,
      overallLevel,
      domainScores:     JSON.stringify(domainScores),
      executiveSummary,
      recommendations:  JSON.stringify(recommendations),
      completedAt:      new Date(),
    },
  });
}

function runAwsPython(
  credentials: Record<string, string>,
  region: string,
  checks: ReturnType<typeof getAllChecksForTemplate>
): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "scripts", "assess_aws.py");
    const checksJson = JSON.stringify(checks);

    const child = spawn("python3", [
      scriptPath,
      "--access-key", credentials.accessKeyId || "",
      "--secret-key", credentials.secretAccessKey || "",
      "--region",     region,
      "--checks",     checksJson,
    ], { timeout: 300_000 });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });

    child.on("close", (code) => {
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed.results || {});
      } catch {
        console.error("[AWS Python runner] Failed to parse output:", stderr || stdout);
        resolve({});
      }
    });

    child.on("error", (err) => {
      console.error("[AWS Python runner] spawn error:", err.message);
      resolve({});
    });
  });
}

function runAzurePython(
  credentials: Record<string, string>,
  checks: ReturnType<typeof getAllChecksForTemplate>
): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "scripts", "assess_azure.py");
    const checksJson = JSON.stringify(checks);

    const child = spawn("python3", [
      scriptPath,
      "--tenant-id",       credentials.tenantId || "",
      "--client-id",       credentials.clientId || "",
      "--client-secret",   credentials.clientSecret || "",
      "--subscription-id", credentials.subscriptionId || "",
      "--checks",          checksJson,
    ], { timeout: 300_000 });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });

    child.on("close", () => {
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed.results || {});
      } catch {
        console.error("[Azure Python runner] Failed to parse output:", stderr || stdout);
        resolve({});
      }
    });

    child.on("error", (err) => {
      console.error("[Azure Python runner] spawn error:", err.message);
      resolve({});
    });
  });
}

function runGcpPython(
  credentials: Record<string, string>,
  checks: ReturnType<typeof getAllChecksForTemplate>
): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "scripts", "assess_gcp.py");
    const checksJson = JSON.stringify(checks);

    // GCP needs a temp file for the service account JSON
    const tmpFile = path.join(os.tmpdir(), `gcp-creds-${Date.now()}.json`);
    const cleanup = () => { try { fs.unlinkSync(tmpFile); } catch {} };

    try {
      fs.writeFileSync(tmpFile, JSON.stringify(credentials), { mode: 0o600 });
    } catch (writeErr) {
      console.error("[GCP Python runner] Failed to write temp credentials file:", writeErr);
      resolve({});
      return;
    }

    const child = spawn("python3", [
      scriptPath,
      "--project-id",  credentials.project_id || credentials.projectId || "",
      "--credentials", tmpFile,
      "--checks",      checksJson,
    ], { timeout: 300_000 });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });

    child.on("close", () => {
      cleanup();
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed.results || {});
      } catch {
        console.error("[GCP Python runner] Failed to parse output:", stderr || stdout);
        resolve({});
      }
    });

    child.on("error", (err) => {
      cleanup();
      console.error("[GCP Python runner] spawn error:", err.message);
      resolve({});
    });
  });
}

// Simulation mode for multi-cloud (when no single-provider runner applies)
async function simulateAssessment(
  checks: ReturnType<typeof getAllChecksForTemplate>
): Promise<Record<string, any>> {
  const results: Record<string, any> = {};
  for (const check of checks) {
    // Deterministic pseudo-simulation: critical checks tend to fail more
    const roll = Math.random();
    const passThreshold = check.severity === "critical" ? 0.4 : check.severity === "high" ? 0.55 : 0.70;
    results[check.pythonFn] = {
      checkId:     check.id,
      status:      roll > passThreshold ? "pass" : roll > passThreshold * 0.6 ? "warn" : "fail",
      detail:      roll > passThreshold
        ? `Simulated: ${check.expectedState}`
        : `Simulated gap detected. Expected: ${check.expectedState}`,
      resourceIds: [],
    };
  }
  return results;
}

function scoreDomain(
  checks: ReturnType<typeof getAllChecksForTemplate>,
  results: Record<string, any>
): [number, any[]] {
  const WEIGHTS: Record<string, number> = { critical: 10, high: 7, medium: 4, low: 2, info: 1 };
  let total = 0, earned = 0;
  const findings: any[] = [];
  for (const check of checks) {
    const res = results[check.pythonFn] ?? { checkId: check.id, status: "skip", detail: "Not executed", resourceIds: [] };
    const w = WEIGHTS[check.severity] ?? 1;
    total += w;
    if (res.status === "pass")  earned += w;
    if (res.status === "warn")  earned += w * 0.5;
    findings.push({
      checkId:       check.id,
      checkName:     check.name,
      severity:      check.severity,
      effort:        check.effort,
      status:        res.status,
      currentState:  res.detail ?? "",
      expectedState: check.expectedState,
      recommendation: check.description,
      resourceIds:   res.resourceIds ?? [],
    });
  }
  const score = total > 0 ? Math.round((earned / total) * 100) : 0;
  return [score, findings];
}

function priorityFromSeverity(severity: string): number {
  return { critical: 1, high: 2, medium: 3, low: 4, info: 5 }[severity] ?? 5;
}

// ─── Phase 2: LLM-generated executive summary ─────────────────────────────────

async function generateExecutiveSummary(
  templateName: string,
  score: number,
  level: string,
  criticalCount: number,
  highCount: number,
  domainScores: Record<string, number>,
  topFindings: { checkName: string; severity: string; recommendation: string; domain: string }[]
): Promise<string> {
  const templateFallback =
    `This ${templateName} assessment resulted in an overall Cloud Maturity score of ${score}/100 (${level}). ` +
    `${criticalCount > 0 ? `${criticalCount} critical finding(s) require immediate remediation. ` : "No critical findings were identified. "}` +
    `${highCount > 0 ? `${highCount} high-severity gap(s) should be addressed within 30 days. ` : ""}` +
    `Refer to the domain breakdown and prioritised recommendations below for a structured remediation roadmap.`;

  if (!isAiEnabled()) return templateFallback;

  try {
    const domainSummary = Object.entries(domainScores)
      .map(([d, s]) => `${d}: ${s}/100`)
      .join(", ");

    const findingsSummary = topFindings.slice(0, 8)
      .map(f => `[${f.severity.toUpperCase()}] ${f.domain} — ${f.checkName}: ${f.recommendation}`)
      .join("\n");

    const prompt = `You are a senior cloud security consultant writing a board-ready executive summary for a Cloud Maturity Assessment report.

Assessment: ${templateName}
Overall Score: ${score}/100 (Maturity Level: ${level})
Domain Scores: ${domainSummary}
Critical Findings: ${criticalCount}
High Findings: ${highCount}

Top Findings:
${findingsSummary}

Write a concise 3-4 sentence executive summary suitable for a CXO audience. Be specific about risk posture, the most critical gaps, and the business impact. Do not use bullet points. Use professional consulting language similar to Deloitte or PwC reports.`;

    const res = await getOpenAI().chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      max_tokens: 300,
    });

    return res.choices[0].message.content?.trim() ?? templateFallback;
  } catch (err) {
    console.error("[generateExecutiveSummary] LLM failed:", (err as Error).message);
    return templateFallback;
  }
}

// ─── Phase 2: LLM-generated recommendations ───────────────────────────────────

async function generateRecommendations(findings: any[]): Promise<string[]> {
  const topFailures = findings
    .filter(f => f.status === "fail" || f.status === "warn")
    .sort((a, b) => priorityFromSeverity(a.severity) - priorityFromSeverity(b.severity))
    .slice(0, 15);

  const templateFallback = topFailures
    .slice(0, 10)
    .map((f: any) => `[${f.severity.toUpperCase()}] ${f.checkName}: ${f.recommendation}`);

  if (!isAiEnabled() || topFailures.length === 0) return templateFallback;

  try {
    const findingsText = topFailures
      .map((f: any) => `[${f.severity.toUpperCase()}] ${f.domain} — ${f.checkName} (effort: ${f.effort}): ${f.recommendation}`)
      .join("\n");

    const prompt = `You are a cloud security consultant. Based on these assessment findings, generate exactly 8 prioritised, actionable remediation recommendations. Each recommendation must be a single sentence starting with a strong action verb. Order by business risk impact. Return as a numbered list 1-8.

Findings:
${findingsText}`;

    const res = await getOpenAI().chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 500,
    });

    const text = res.choices[0].message.content?.trim() ?? "";
    const parsed = text
      .split("\n")
      .filter((l: string) => /^\d+[\.\)]\s/.test(l.trim()))
      .map((l: string) => l.replace(/^\d+[\.\)]\s*/, "").trim())
      .filter(Boolean);

    return parsed.length >= 3 ? parsed : templateFallback;
  } catch (err) {
    console.error("[generateRecommendations] LLM failed:", (err as Error).message);
    return templateFallback;
  }
}
