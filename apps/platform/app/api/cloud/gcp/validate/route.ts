import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ProjectsClient } from "@google-cloud/resource-manager";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId } = await req.json();

    if (!serviceAccountKey || !projectId) {
      return NextResponse.json(
        { error: "serviceAccountKey (JSON) and projectId are required" },
        { status: 400 }
      );
    }

    let keyJson: Record<string, string>;
    try {
      keyJson = typeof serviceAccountKey === "string"
        ? JSON.parse(serviceAccountKey)
        : serviceAccountKey;
    } catch {
      return NextResponse.json({ error: "Invalid service account key JSON" }, { status: 400 });
    }

    const client = new ProjectsClient({
      credentials: keyJson,
    });

    const projectResponse = await client.getProject({ name: `projects/${projectId}` });
    const project = projectResponse[0];

    return NextResponse.json({
      ok: true,
      projectId: project.projectId,
      displayName: project.displayName,
      state: project.state,
      createTime: project.createTime,
      labels: project.labels,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 401 });
  }
}
