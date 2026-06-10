import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { cleanRegion } from "@/lib/validate";
import { detectAwsServices } from "@/lib/aws-services";
import { detectAzureServices } from "@/lib/azure-services";
import { detectGcpServices } from "@/lib/gcp-services";

export const dynamic = "force-dynamic";

async function getUserId(req: NextRequest): Promise<string | null> {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  return (token?.id as string) ?? null;
}

/** POST /api/accounts/sync?id=xxx — sync live data for an account */
export async function POST(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const account = await prisma.cloudAccount.findFirst({ where: { id, userId } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const credentials = JSON.parse(decrypt(account.credsEncrypted)) as Record<string, string>;
  const region = cleanRegion(credentials.region || account.region);
  let services: string[] = JSON.parse(account.services || "[]");
  let resourcesJson = account.resourcesJson;
  let liveDataJson  = account.liveDataJson;
  let syncError: string | undefined;

  try {
    if (account.provider === "aws") {
      const det = await detectAwsServices(region, {
        accessKeyId:     credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
      });
      services      = det.services;
      resourcesJson = JSON.stringify(det.summary);
      liveDataJson  = JSON.stringify(det.liveData);
    } else if (account.provider === "azure") {
      const det = await detectAzureServices({
        tenantId:       credentials.tenantId,
        clientId:       credentials.clientId,
        clientSecret:   credentials.clientSecret,
        subscriptionId: credentials.subscriptionId,
      });
      services      = det.services;
      resourcesJson = JSON.stringify(det.summary);
      liveDataJson  = JSON.stringify(det.liveData);
    } else if (account.provider === "gcp") {
      const det = await detectGcpServices({
        projectId:         credentials.projectId,
        serviceAccountKey: credentials.serviceAccountKey,
      });
      services      = det.services;
      resourcesJson = JSON.stringify(det.summary);
      liveDataJson  = JSON.stringify(det.liveData);
    }
  } catch (e: unknown) {
    syncError = (e as Error).message;
  }

  const updated = await prisma.cloudAccount.update({
    where: { id },
    data: {
      status:        syncError ? "error" : "connected",
      lastSync:      new Date().toLocaleTimeString(),
      region:        region,
      services:      JSON.stringify(services),
      resourcesJson,
      liveDataJson:  syncError ? JSON.stringify({ error: syncError }) : liveDataJson,
    },
  });

  return NextResponse.json({
    ok: !syncError,
    account: {
      id:        updated.id,
      provider:  updated.provider,
      name:      updated.name,
      accountId: updated.accountId,
      region:    updated.region,
      status:    updated.status,
      services:  JSON.parse(updated.services),
      lastSync:  updated.lastSync,
      resources: JSON.parse(updated.resourcesJson),
      liveData:  JSON.parse(updated.liveDataJson),
    },
    error: syncError,
  });
}
