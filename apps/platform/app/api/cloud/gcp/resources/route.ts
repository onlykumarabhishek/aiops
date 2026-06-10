import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ProjectsClient } from "@google-cloud/resource-manager";

export const dynamic = "force-dynamic";

// Note: For a full implementation, install @google-cloud/compute and @google-cloud/storage.
// This route uses the resource-manager to enumerate GCP projects and available APIs,
// and provides a structure ready for deeper service introspection.

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId } = await req.json();

    if (!serviceAccountKey || !projectId) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    let keyJson: Record<string, string>;
    try {
      keyJson = typeof serviceAccountKey === "string"
        ? JSON.parse(serviceAccountKey)
        : serviceAccountKey;
    } catch {
      return NextResponse.json({ error: "Invalid service account key JSON" }, { status: 400 });
    }

    const projectsClient = new ProjectsClient({ credentials: keyJson });

    // Get the project details
    const projectResponse = await projectsClient.getProject({ name: `projects/${projectId}` });
    const project = projectResponse[0];

    // List all accessible projects under this service account
    const projects: unknown[] = [];
    const searchIterable = projectsClient.searchProjectsAsync();
    for await (const p of searchIterable) {
      projects.push({
        projectId: p.projectId,
        displayName: p.displayName,
        state: p.state,
      });
      if (projects.length >= 20) break;
    }

    return NextResponse.json({
      ok: true,
      project: {
        id: project.projectId,
        displayName: project.displayName,
        state: project.state,
        labels: project.labels,
      },
      accessibleProjects: projects,
      summary: {
        compute: 0,   // Requires @google-cloud/compute — see note above
        storage: 0,   // Requires @google-cloud/storage — see note above
        network: 0,
      },
      note: "Install @google-cloud/compute and @google-cloud/storage for full resource listing",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
