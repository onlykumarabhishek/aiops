import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const PipelineSchema = z.object({
  name:        z.string().min(1).max(120),
  provider:    z.enum(["github", "gitlab", "jenkins"]),
  repo:        z.string().min(1).max(300),     // owner/repo, project id, or job path
  environment: z.string().max(40).default("dev"),
  config:      z.record(z.string(), z.unknown()).optional(), // non-secret (host, workflow id)
});

// GET — list configured pipelines for the tenant.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const pipelines = await prisma.pipeline.findMany({ where: tenantWhere(session), orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ ok: true, pipelines });
}

// POST — register a pipeline (non-secret config only; tokens are passed per-request).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const parsed = PipelineSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const pipeline = await prisma.pipeline.create({
    data: tenantData(session, {
      name: parsed.data.name, provider: parsed.data.provider, repo: parsed.data.repo,
      environment: parsed.data.environment, configJson: JSON.stringify(parsed.data.config ?? {}),
    }),
  });
  return NextResponse.json({ ok: true, pipeline }, { status: 201 });
}
