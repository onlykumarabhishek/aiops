import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData, getTenant, SessionLike } from "@/lib/tenancy";
import { BUILTIN_TEMPLATES, validateParams, renderTemplate, ServiceTemplateDef } from "@/lib/catalog";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ScaffoldSchema = z.object({
  templateId: z.string().min(1),
  params:     z.record(z.string(), z.unknown()).default({}),
  createStack: z.boolean().optional(),   // also create an IaC Stack from the rendered HCL
});

async function resolveTemplate(session: SessionLike, id: string): Promise<ServiceTemplateDef | null> {
  const builtin = BUILTIN_TEMPLATES.find(t => t.id === id);
  if (builtin) return builtin;
  const custom = await prisma.serviceTemplate.findFirst({ where: tenantWhere(session, { slug: id }) }).catch(() => null);
  if (!custom) return null;
  return {
    id: custom.slug, name: custom.name, description: custom.description, provider: custom.provider,
    params: JSON.parse(custom.paramsJson || "[]"), files: JSON.parse(custom.filesJson || "[]"),
  };
}

// POST — render a golden-path template; optionally materialize it as an IaC Stack.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = ScaffoldSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const template = await resolveTemplate(session, parsed.data.templateId);
  if (!template) return NextResponse.json({ ok: false, error: "Template not found" }, { status: 404 });

  const validation = validateParams(template.params, parsed.data.params);
  if (!validation.ok) return NextResponse.json({ ok: false, errors: validation.errors }, { status: 400 });

  const files = renderTemplate(template.files, validation.values);

  // Optionally create an IaC Stack from the rendered Terraform (the .tf files).
  let stackId = "";
  if (parsed.data.createStack && template.provider !== "none") {
    const terraform = files.filter(f => f.path.endsWith(".tf")).map(f => f.content).join("\n\n");
    const { orgId } = getTenant(session);
    const stack = await prisma.stack.create({
      data: tenantData(session, {
        name: `${template.id}-${Date.now()}`,
        provider: template.provider,
        description: `Scaffolded from golden path "${template.name}"`,
        terraform,
        status: "active",
      }),
    });
    await prisma.stateVersion.create({ data: { stackId: stack.id, orgId, version: 1, state: "{}", lockId: "", lockedBy: "" } });
    stackId = stack.id;
  }

  const reqRow = await prisma.scaffoldRequest.create({
    data: tenantData(session, {
      templateId: template.id,
      paramsJson: JSON.stringify(validation.values),
      outputJson: JSON.stringify(files),
      stackId,
      status: stackId ? "stack-created" : "rendered",
    }),
  });

  return NextResponse.json({ ok: true, scaffoldId: reqRow.id, files, stackId: stackId || undefined }, { status: 201 });
}
