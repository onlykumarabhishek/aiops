import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CreateIncidentSchema = z.object({
  title:       z.string().min(3).max(200),
  severity:    z.enum(["critical", "high", "medium", "low"]),
  affected:    z.string().max(200).default(""),
  description: z.string().max(2000).default(""),
});

const UpdateIncidentSchema = z.object({
  id:          z.string(),
  status:      z.enum(["open", "investigating", "mitigated", "resolved"]).optional(),
  severity:    z.enum(["critical", "high", "medium", "low"]).optional(),
  description: z.string().max(2000).optional(),
  timelineEntry: z.string().max(500).optional(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const incidents = await prisma.incident.findMany({
    where: tenantWhere(session),
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    ok: true,
    incidents: incidents.map((i: {
      id: string; title: string; severity: string; status: string;
      affected: string; description: string; timeline: string;
      resolvedAt: Date | null; createdAt: Date; updatedAt: Date;
    }) => ({
      ...i,
      timeline: JSON.parse(i.timeline || "[]"),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = CreateIncidentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { title, severity, affected, description } = parsed.data;
  const firstEntry = JSON.stringify([{ ts: new Date().toISOString(), msg: "Incident opened", by: session.user.name ?? "system" }]);

  const incident = await prisma.incident.create({
    data: tenantData(session, { title, severity, affected, description, timeline: firstEntry }),
  });

  return NextResponse.json({ ok: true, incident: { ...incident, timeline: JSON.parse(incident.timeline) } }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = UpdateIncidentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { id, status, severity, description, timelineEntry } = parsed.data;

  const existing = await prisma.incident.findFirst({ where: tenantWhere(session, { id }) });
  if (!existing) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  const timeline: { ts: string; msg: string; by: string }[] = JSON.parse(existing.timeline || "[]");
  if (timelineEntry) {
    timeline.push({ ts: new Date().toISOString(), msg: timelineEntry, by: session.user.name ?? "system" });
  }
  if (status && status !== existing.status) {
    timeline.push({ ts: new Date().toISOString(), msg: `Status changed to ${status}`, by: session.user.name ?? "system" });
  }

  const updated = await prisma.incident.update({
    where: { id },
    data: {
      ...(status && { status }),
      ...(severity && { severity }),
      ...(description !== undefined && { description }),
      timeline: JSON.stringify(timeline),
      ...(status === "resolved" && { resolvedAt: new Date() }),
    },
  });

  return NextResponse.json({ ok: true, incident: { ...updated, timeline: JSON.parse(updated.timeline) } });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { id } = await req.json();
  await prisma.incident.deleteMany({ where: tenantWhere(session, { id }) });
  return NextResponse.json({ ok: true });
}
