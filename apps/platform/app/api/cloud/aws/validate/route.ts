import { NextRequest, NextResponse } from "next/server";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { accessKeyId, secretAccessKey, region } = await req.json();

    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "accessKeyId and secretAccessKey are required" }, { status: 400 });
    }

    const sts = new STSClient({
      region: region || "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
    });

    const identity = await sts.send(new GetCallerIdentityCommand({}));

    return NextResponse.json({
      ok: true,
      accountId: identity.Account,
      arn: identity.Arn,
      userId: identity.UserId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 401 });
  }
}
