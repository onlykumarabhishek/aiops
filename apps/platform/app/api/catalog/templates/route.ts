import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/tenancy";
import { BUILTIN_TEMPLATES } from "@/lib/catalog";

export const dynamic = "force-dynamic";

// GET — list golden-path templates: built-ins + any org-custom templates.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const custom = await prisma.serviceTemplate.findMany({ where: tenantWhere(session) }).catch(() => []);
  const customDefs = (custom as Array<{ slug: string; name: string; description: string; provider: string; paramsJson: string; filesJson: string }>).map(t => ({
    id: t.slug,
    name: t.name,
    description: t.description,
    provider: t.provider,
    params: JSON.parse(t.paramsJson || "[]"),
    files: JSON.parse(t.filesJson || "[]"),
  }));

  return NextResponse.json({ ok: true, templates: [...BUILTIN_TEMPLATES, ...customDefs] });
}
