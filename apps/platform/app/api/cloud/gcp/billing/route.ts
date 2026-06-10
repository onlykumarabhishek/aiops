import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId, startDate, endDate } = await req.json();
    if (!serviceAccountKey || !projectId) {
      return NextResponse.json({ error: "serviceAccountKey and projectId are required" }, { status: 400 });
    }

    const keyObj = typeof serviceAccountKey === "string" ? JSON.parse(serviceAccountKey) : serviceAccountKey;

    // Obtain an access token via service account
    const { GoogleAuth } = await import("google-auth-library").catch(() => ({ GoogleAuth: null as unknown as typeof import("google-auth-library").GoogleAuth }));
    if (!GoogleAuth) {
      return NextResponse.json({ ok: false, error: "google-auth-library not available. Install it to enable GCP billing." }, { status: 501 });
    }

    const auth   = new GoogleAuth({ credentials: keyObj, scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
    const client = await auth.getClient();
    const token  = (await client.getAccessToken()).token;

    const end   = endDate   ? endDate   : new Date().toISOString().split("T")[0];
    const start = startDate ? startDate : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

    // Cloud Billing API — list billing accounts and budgets
    const billingResp = await fetch(
      `https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const billingInfo = billingResp.ok ? await billingResp.json() : {};

    // Cloud Monitoring (Billing metrics via Cloud Billing Reports API v1beta)
    // Fallback: use Cloud Resource Manager to get basic project info + estimate
    const projectResp = await fetch(
      `https://cloudresourcemanager.googleapis.com/v3/projects/${projectId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const projectInfo = projectResp.ok ? await projectResp.json() : {};

    // Attempt to fetch cost data via BigQuery billing export (if available)
    // For now return billing account info and instruct user to set up export
    const billingAccountName = billingInfo.billingAccountName ?? "";
    const billingEnabled     = billingInfo.billingEnabled ?? false;

    // Use Cloud Billing Budget API to get existing budgets
    let budgets: { displayName: string; amount: unknown; spendBasis: string }[] = [];
    if (billingAccountName) {
      try {
        const budgetResp = await fetch(
          `https://billingbudgets.googleapis.com/v1/${billingAccountName}/budgets`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (budgetResp.ok) {
          const budgetData = await budgetResp.json();
          budgets = (budgetData.budgets ?? []).map((b: { displayName?: string; amount?: unknown; budgetFilter?: { spendBasis?: string } }) => ({
            displayName: b.displayName ?? "Unnamed",
            amount:      b.amount,
            spendBasis:  b.budgetFilter?.spendBasis ?? "CURRENT_SPEND",
          }));
        }
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      projectId,
      projectName:     projectInfo.displayName ?? projectId,
      billingEnabled,
      billingAccount:  billingAccountName,
      period:          { start, end },
      budgets,
      note: billingEnabled
        ? "For detailed cost breakdown, enable BigQuery billing export in GCP Console → Billing → Billing export."
        : "Billing is not enabled on this project.",
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
