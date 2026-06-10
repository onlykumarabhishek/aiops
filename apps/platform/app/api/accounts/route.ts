import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/crypto";
import { z } from "zod";
import { cleanRegion } from "@/lib/validate";
import { detectAwsServices } from "@/lib/aws-services";
import { detectAzureServices } from "@/lib/azure-services";
import { detectGcpServices } from "@/lib/gcp-services";
import { tenantWhere } from "@/lib/tenancy";

// Force dynamic rendering to prevent build-time Prisma access
export const dynamic = "force-dynamic";

const AddAccountSchema = z.object({
  provider: z.enum(["aws", "azure", "gcp"]),
  name:     z.string().min(1).max(100),
  region:   z.string().max(64).default(""),
  credentials: z.record(z.string(), z.string()),
});

async function getCtx(req: NextRequest): Promise<{ userId: string | null; orgId: string }> {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  return { userId: (token?.id as string) ?? null, orgId: (token?.org as string) ?? "" };
}

/** Build a session-like object for the tenancy helpers from token claims. */
function sess(userId: string, orgId: string) {
  return { user: { id: userId, org: orgId } };
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/** GET /api/accounts — list all accounts for the current user */
export async function GET(req: NextRequest) {
  try {
    const { userId, orgId } = await getCtx(req);
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const accounts = await prisma.cloudAccount.findMany({
      where: tenantWhere(sess(userId, orgId)),
      orderBy: { createdAt: "asc" },
    });

    // Lazy-migrate any accounts whose region still has a display suffix (e.g. "ap-south-1 (Mumbai)")
    type DBAccount = { id: string; region: string; [k: string]: unknown };
    const dirty = (accounts as DBAccount[]).filter(a => /\(/.test(a.region));
    if (dirty.length > 0) {
      await Promise.all(
        dirty.map((a: DBAccount) =>
          prisma.cloudAccount.update({
            where: { id: a.id },
            data:  { region: cleanRegion(a.region) },
          })
        )
      );
      dirty.forEach((a: DBAccount) => { a.region = cleanRegion(a.region); });
    }

    return NextResponse.json({
      ok: true,
      accounts: accounts.map((a: { id: string; provider: string; name: string; accountId: string; region: string; status: string; services: string; lastSync: string; resourcesJson: string; liveDataJson: string; credsEncrypted: string }) => {
        let credentialKeys: string[] = [];
        try { credentialKeys = Object.keys(safeJsonParse(decrypt(a.credsEncrypted), {})); } catch { /* ignore */ }
        return {
          id:        a.id,
          provider:  a.provider,
          name:      a.name,
          accountId: a.accountId,
          region:    cleanRegion(a.region),
          status:    a.status,
          services:  safeJsonParse(a.services, []),
          lastSync:  a.lastSync,
          resources: safeJsonParse(a.resourcesJson, { compute: 0, storage: 0, network: 0, cost: "—" }),
          liveData:  safeJsonParse(a.liveDataJson, {}),
          credentialKeys,
        };
      }),
    });
  } catch (e) {
    console.error("[GET /api/accounts]", e);
    return NextResponse.json({ ok: false, error: "Failed to load accounts" }, { status: 500 });
  }
}

/** POST /api/accounts — add a new cloud account */
export async function POST(req: NextRequest) {
  const { userId, orgId } = await getCtx(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = AddAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { provider, name, region, credentials } = parsed.data;

  // Validate credentials directly (avoid loopback self-fetch)
  let validation: { ok: boolean; accountId?: string; error?: string } = { ok: false };
  try {
    if (provider === "aws") {
      const { STSClient, GetCallerIdentityCommand } = await import("@aws-sdk/client-sts");
      const sts = new STSClient({
        region: cleanRegion(credentials.region || region),
        credentials: { accessKeyId: credentials.accessKeyId, secretAccessKey: credentials.secretAccessKey },
      });
      const identity = await sts.send(new GetCallerIdentityCommand({}));
      validation = { ok: true, accountId: identity.Account ?? "" };
    } else if (provider === "azure") {
      const { ClientSecretCredential } = await import("@azure/identity");
      const { ResourceManagementClient } = await import("@azure/arm-resources");
      const cred = new ClientSecretCredential(credentials.tenantId, credentials.clientId, credentials.clientSecret);
      const client = new ResourceManagementClient(cred, credentials.subscriptionId);
      const groups = client.resourceGroups.list();
      await groups.next();
      validation = { ok: true, accountId: credentials.subscriptionId };
    } else if (provider === "gcp") {
      const { ProjectsClient } = await import("@google-cloud/resource-manager");
      const keyJson = typeof credentials.serviceAccountKey === "string"
        ? JSON.parse(credentials.serviceAccountKey) : credentials.serviceAccountKey;
      const client = new ProjectsClient({ credentials: keyJson });
      const [project] = await client.getProject({ name: `projects/${credentials.projectId}` });
      validation = { ok: true, accountId: project.projectId ?? credentials.projectId };
    }
  } catch (e: unknown) {
    validation = { ok: false, error: (e as Error).message };
  }

  const credsEncrypted = encrypt(JSON.stringify(credentials));

  const cleanedRegion = cleanRegion(region || credentials.region);

  // Detect active services after successful validation (non-fatal if detection fails)
  let detectedServices: string[] = [];
  let resourcesJson = JSON.stringify({ compute: 0, storage: 0, network: 0, cost: "—" });
  let liveDataJson  = JSON.stringify({});
  if (validation.ok) {
    try {
      if (provider === "aws") {
        const det = await detectAwsServices(cleanedRegion, {
          accessKeyId:     credentials.accessKeyId,
          secretAccessKey: credentials.secretAccessKey,
        });
        detectedServices = det.services;
        resourcesJson    = JSON.stringify(det.summary);
        liveDataJson     = JSON.stringify(det.liveData);
      } else if (provider === "azure") {
        const det = await detectAzureServices({
          tenantId:       credentials.tenantId,
          clientId:       credentials.clientId,
          clientSecret:   credentials.clientSecret,
          subscriptionId: credentials.subscriptionId,
        });
        detectedServices = det.services;
        resourcesJson    = JSON.stringify(det.summary);
        liveDataJson     = JSON.stringify(det.liveData);
      } else if (provider === "gcp") {
        const det = await detectGcpServices({
          projectId:         credentials.projectId,
          serviceAccountKey: credentials.serviceAccountKey,
        });
        detectedServices = det.services;
        resourcesJson    = JSON.stringify(det.summary);
        liveDataJson     = JSON.stringify(det.liveData);
      }
    } catch { /* non-fatal — account still gets saved */ }
  }

  const account = await prisma.cloudAccount.create({
    data: {
      userId,
      orgId,
      provider,
      name,
      region:        cleanedRegion,
      accountId:     validation.accountId ?? "",
      status:        validation.ok ? "connected" : "error",
      services:      JSON.stringify(detectedServices),
      credsEncrypted,
      lastSync:      validation.ok ? new Date().toLocaleTimeString() : (validation.error ?? "Validation failed"),
      resourcesJson,
      liveDataJson,
    },
  });

  return NextResponse.json({ ok: validation.ok, accountId: account.id, validationError: validation.error });
}

/** DELETE /api/accounts?id=xxx — remove an account */
export async function DELETE(req: NextRequest) {
  const { userId, orgId } = await getCtx(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const account = await prisma.cloudAccount.findFirst({ where: tenantWhere(sess(userId, orgId), { id }) });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.cloudAccount.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
