import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ReportSchema = z.object({
  type:      z.enum(["security", "cost", "compliance", "incidents", "drift", "full"]),
  format:    z.enum(["json", "csv", "markdown"]).default("json"),
  startDate: z.string().optional(),
  endDate:   z.string().optional(),
  provider:  z.string().optional(),
});

function toCSV(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const lines   = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map(h => {
      const v = row[h];
      const s = v === null || v === undefined ? "" : String(v);
      return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","));
  }
  return lines.join("\n");
}

function toMarkdown(title: string, rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return `## ${title}\n\nNo data.\n`;
  const headers = Object.keys(rows[0]);
  const sep     = headers.map(() => "---").join(" | ");
  const head    = headers.join(" | ");
  const body    = rows.map(r => headers.map(h => String(r[h] ?? "")).join(" | ")).join("\n");
  return `## ${title}\n\n| ${head} |\n| ${sep} |\n| ${body} |\n`;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const body  = await req.json();
  const parse = ReportSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { type, format, startDate, endDate, provider } = parse.data;

  const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const end   = endDate   ? new Date(endDate)   : new Date();

  const sections: Record<string, unknown[]> = {};

  if (type === "security" || type === "full") {
    const where: Record<string, unknown> = { userId, detectedAt: { gte: start, lte: end } };
    if (provider) where.provider = provider;
    const findings = await prisma.securityFinding.findMany({
      where,
      orderBy: { detectedAt: "desc" },
      take: 500,
    });
    type SF = (typeof findings)[0]; sections.securityFindings = findings.map((f: SF) => ({
      checkId:    f.checkId,
      title:      f.title,
      severity:   f.severity,
      category:   f.category,
      resource:   f.resource,
      region:     f.region,
      status:     f.status,
      provider:   f.provider,
      detectedAt: f.detectedAt.toISOString(),
      remediation: f.remediation,
    }));
  }

  if (type === "cost" || type === "full") {
    const where: Record<string, unknown> = { userId };
    if (provider) where.provider = provider;
    const recs = await prisma.costRecommendation.findMany({
      where,
      orderBy: { monthlySaving: "desc" },
      take: 500,
    });
    type CR = (typeof recs)[0]; sections.costRecommendations = recs.map((r: CR) => ({
      title:         r.title,
      category:      r.category,
      provider:      r.provider,
      resourceId:    r.resourceId,
      resourceType:  r.resourceType,
      region:        r.region,
      monthlySaving: r.monthlySaving,
      effort:        r.effort,
      status:        r.status,
    }));
  }

  if (type === "incidents" || type === "full") {
    const incidents = await prisma.incident.findMany({
      where:   { userId, createdAt: { gte: start, lte: end } },
      orderBy: { createdAt: "desc" },
      take:    500,
    });
    type INC = (typeof incidents)[0]; sections.incidents = incidents.map((i: INC) => ({
      title:     i.title,
      severity:  i.severity,
      status:    i.status,
      affected:  i.affected,
      createdAt: i.createdAt.toISOString(),
      resolvedAt: i.resolvedAt?.toISOString() ?? "",
    }));
  }

  if (type === "drift" || type === "full") {
    const drifts = await prisma.driftRecord.findMany({
      where:   { userId, detectedAt: { gte: start, lte: end } },
      orderBy: { detectedAt: "desc" },
      take:    500,
    });
    type DR = (typeof drifts)[0]; sections.driftRecords = drifts.map((d: DR) => ({
      resource:     d.resourceName,
      resourceType: d.resourceType,
      resourceId:   d.resourceId,
      accountId:    d.accountId,
      status:       d.status,
      detectedAt:   d.detectedAt.toISOString(),
    }));
  }

  if (type === "compliance" || type === "full") {
    const assessments = await prisma.cloudMaturityAssessment.findMany({
      where:   { userId, createdAt: { gte: start, lte: end } },
      include: { findings: true },
      orderBy: { createdAt: "desc" },
      take:    20,
    });
    type ASM = (typeof assessments)[0]; sections.assessments = assessments.map((a: ASM) => ({
      provider:   a.provider,
      score:      a.overallScore,
      status:     a.status,
      createdAt:  a.createdAt.toISOString(),
      findings:   a.findings.length,
    }));
  }

  const generatedAt = new Date().toISOString();
  const meta = { generatedAt, type, period: { start: start.toISOString(), end: end.toISOString() }, provider: provider ?? "all" };

  if (format === "json") {
    return NextResponse.json({ ok: true, meta, ...sections });
  }

  if (format === "csv") {
    const csvParts: string[] = [`# Expleo Cloud Platform Report — ${type.toUpperCase()}`, `# Generated: ${generatedAt}`, ``];
    for (const [section, rows] of Object.entries(sections)) {
      csvParts.push(`# === ${section.toUpperCase()} ===`);
      csvParts.push(toCSV(rows as Record<string, unknown>[]));
      csvParts.push("");
    }
    return new NextResponse(csvParts.join("\n"), {
      headers: {
        "Content-Type":        "text/csv",
        "Content-Disposition": `attachment; filename="expleo-report-${type}-${generatedAt.slice(0, 10)}.csv"`,
      },
    });
  }

  if (format === "markdown") {
    const mdParts: string[] = [
      `# Expleo Cloud Platform — ${type.toUpperCase()} Report`,
      ``,
      `**Generated:** ${generatedAt}  `,
      `**Period:** ${start.toISOString().slice(0, 10)} → ${end.toISOString().slice(0, 10)}  `,
      `**Provider filter:** ${provider ?? "all"}`,
      ``,
    ];
    for (const [section, rows] of Object.entries(sections)) {
      mdParts.push(toMarkdown(section, rows as Record<string, unknown>[]));
    }
    return new NextResponse(mdParts.join("\n"), {
      headers: {
        "Content-Type":        "text/markdown",
        "Content-Disposition": `attachment; filename="expleo-report-${type}-${generatedAt.slice(0, 10)}.md"`,
      },
    });
  }

  return NextResponse.json({ ok: false, error: "Unknown format" }, { status: 400 });
}
