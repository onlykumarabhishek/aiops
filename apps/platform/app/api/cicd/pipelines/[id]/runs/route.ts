import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, getTenant } from "@/lib/tenancy";
import { assertSafeUrl } from "@/lib/ssrf";
import { normalizeGithubRuns, normalizeGitlabPipelines, normalizeJenkinsBuilds, pipelineHealth, UnifiedRun } from "@/lib/cicd";
import { z } from "zod";

export const dynamic = "force-dynamic";

const FetchSchema = z.object({ token: z.string().min(1) });

// GET — return the most recently recorded runs for a pipeline.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const runs = await prisma.pipelineRun.findMany({ where: { pipelineId: id }, orderBy: { recordedAt: "desc" }, take: 30 });
  return NextResponse.json({ ok: true, runs, health: pipelineHealth(runs as unknown as UnifiedRun[]) });
}

// POST — fetch live runs from the provider, normalize, persist, and return.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const parsed = FetchSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const { token } = parsed.data;

  const pipeline = await prisma.pipeline.findFirst({ where: tenantWhere(session, { id }) });
  if (!pipeline) return NextResponse.json({ ok: false, error: "Pipeline not found" }, { status: 404 });
  const config = JSON.parse(pipeline.configJson || "{}");

  let url = "", headers: Record<string, string> = {}, normalize: (p: unknown) => UnifiedRun[];
  if (pipeline.provider === "github") {
    url = `https://api.github.com/repos/${pipeline.repo}/actions/runs?per_page=20`;
    headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
    normalize = normalizeGithubRuns;
  } else if (pipeline.provider === "gitlab") {
    const host = (config.host as string) || "https://gitlab.com";
    url = `${host}/api/v4/projects/${encodeURIComponent(pipeline.repo)}/pipelines?per_page=20`;
    headers = { "PRIVATE-TOKEN": token };
    normalize = normalizeGitlabPipelines;
  } else {
    const host = (config.host as string) || "";
    url = `${host}/job/${pipeline.repo}/api/json?tree=builds[number,result,building,url,timestamp,duration]`;
    headers = { Authorization: `Basic ${Buffer.from(token).toString("base64")}` };
    normalize = normalizeJenkinsBuilds;
  }

  // SSRF guard — gitlab/jenkins hosts are user-configured.
  try { await assertSafeUrl(url); } catch (e) { return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 }); }

  let runs: UnifiedRun[];
  try {
    const res = await fetch(url, { headers });
    const text = await res.text();
    if (!res.ok) return NextResponse.json({ ok: false, error: `Provider responded ${res.status}` }, { status: 502 });
    runs = normalize(text ? JSON.parse(text) : {});
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }

  // Persist a snapshot of the runs.
  const { orgId } = getTenant(session);
  await Promise.all(runs.slice(0, 30).map(r =>
    prisma.pipelineRun.create({
      data: {
        orgId, pipelineId: id, externalId: r.id, name: r.name, status: r.status,
        branch: r.branch ?? "", commit: r.commit ?? "", url: r.url ?? "",
        durationSec: r.durationSec ?? 0, startedAt: r.startedAt ? new Date(r.startedAt) : null,
      },
    }).catch(() => null)
  ));

  return NextResponse.json({ ok: true, runs, health: pipelineHealth(runs) });
}
