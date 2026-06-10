import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;
  const { id } = await params;

  const assessment = await prisma.cloudMaturityAssessment.findFirst({
    where: { id, userId },
    include: { findings: { orderBy: [{ priority: "asc" }, { severity: "asc" }] } },
  });

  if (!assessment) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  return NextResponse.json({
    ok: true,
    assessment: {
      id:               assessment.id,
      clientName:       assessment.clientName,
      projectCode:      assessment.projectCode,
      provider:         assessment.provider,
      templateId:       assessment.templateId,
      templateName:     assessment.templateName,
      status:           assessment.status,
      overallScore:     assessment.overallScore,
      overallLevel:     assessment.overallLevel,
      domainScores:     JSON.parse(assessment.domainScores),
      executiveSummary: assessment.executiveSummary,
      recommendations:  JSON.parse(assessment.recommendations),
      createdAt:        assessment.createdAt,
      completedAt:      assessment.completedAt,
      findings: assessment.findings.map((f: {
        id: string; domain: string; checkId: string; checkName: string;
        severity: string; status: string; currentState: string; expectedState: string;
        recommendation: string; effort: string; priority: number; resourceIds: string;
      }) => ({
        id:             f.id,
        domain:         f.domain,
        checkId:        f.checkId,
        checkName:      f.checkName,
        severity:       f.severity,
        status:         f.status,
        currentState:   f.currentState,
        expectedState:  f.expectedState,
        recommendation: f.recommendation,
        effort:         f.effort,
        priority:       f.priority,
        resourceIds:    JSON.parse(f.resourceIds || "[]"),
      })),
    },
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;
  const { id } = await params;

  const assessment = await prisma.cloudMaturityAssessment.findFirst({ where: { id, userId } });
  if (!assessment) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  await prisma.cloudMaturityAssessment.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
