import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const JOB_TYPES = ["drift_scan", "anomaly_detect", "health_check", "security_audit", "cost_optimize", "tag_compliance"] as const;
const SCHEDULES = ["*/15 * * * *", "0 * * * *", "0 */6 * * *", "0 0 * * *", "0 0 * * 1"] as const;

const CreateJobSchema = z.object({
  name:     z.string().min(1).max(100),
  jobType:  z.enum(JOB_TYPES),
  schedule: z.string().min(1),
  enabled:  z.boolean().default(true),
  config:   z.record(z.string(), z.unknown()).default({}),
});

const UpdateJobSchema = z.object({
  id:       z.string().min(1),
  name:     z.string().min(1).max(100).optional(),
  schedule: z.string().min(1).optional(),
  enabled:  z.boolean().optional(),
  config:   z.record(z.string(), z.unknown()).optional(),
});

function nextRunFromCron(schedule: string): Date {
  const now = new Date();
  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5) return new Date(now.getTime() + 60 * 60 * 1000);

  const [minPart, hourPart] = parts;

  const next = new Date(now);
  next.setSeconds(0, 0);

  if (minPart === "*/15") {
    const currentMin = next.getMinutes();
    const nextMin    = Math.ceil((currentMin + 1) / 15) * 15;
    next.setMinutes(nextMin >= 60 ? 0 : nextMin);
    if (nextMin >= 60) next.setHours(next.getHours() + 1);
  } else if (minPart === "0" && hourPart === "*") {
    next.setMinutes(0);
    next.setHours(next.getHours() + 1);
  } else if (minPart === "0" && hourPart === "*/6") {
    next.setMinutes(0);
    const h = next.getHours();
    next.setHours(Math.ceil((h + 1) / 6) * 6);
    if (next.getHours() >= 24) { next.setHours(0); next.setDate(next.getDate() + 1); }
  } else if (minPart === "0" && hourPart === "0") {
    next.setMinutes(0);
    next.setHours(0);
    next.setDate(next.getDate() + 1);
  } else {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }
  return next;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const jobs = await prisma.schedulerJob.findMany({
    where:   tenantWhere(session),
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ ok: true, jobs, jobTypes: JOB_TYPES, schedulePresets: SCHEDULES });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body  = await req.json();
  const parse = CreateJobSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { name, jobType, schedule, enabled, config } = parse.data;

  const nextRun = nextRunFromCron(schedule);
  const job = await prisma.schedulerJob.create({
    data: tenantData(session, { name, jobType, schedule, enabled, config: JSON.stringify(config), nextRun }),
  });

  return NextResponse.json({ ok: true, job });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body  = await req.json();
  const parse = UpdateJobSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { id, name, schedule, enabled, config } = parse.data;

  const job = await prisma.schedulerJob.findFirst({ where: tenantWhere(session, { id }) });
  if (!job) return NextResponse.json({ ok: false, error: "Job not found" }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (name     !== undefined) updates.name    = name;
  if (enabled  !== undefined) updates.enabled = enabled;
  if (config   !== undefined) updates.config  = JSON.stringify(config);
  if (schedule !== undefined) {
    updates.schedule = schedule;
    updates.nextRun  = nextRunFromCron(schedule);
  }

  const updated = await prisma.schedulerJob.update({ where: { id }, data: updates });
  return NextResponse.json({ ok: true, job: updated });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "id required" }, { status: 400 });

  const job = await prisma.schedulerJob.findFirst({ where: tenantWhere(session, { id }) });
  if (!job) return NextResponse.json({ ok: false, error: "Job not found" }, { status: 404 });

  await prisma.schedulerJob.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
