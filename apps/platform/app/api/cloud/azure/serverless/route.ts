import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  try {
    const body = await req.json();
    let clientId: string, clientSecret: string, tenantId: string, subscriptionId: string;

    if (body.accountId) {
      const account = await prisma.cloudAccount.findFirst({ where: { id: body.accountId, userId } });
      if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });
      if (account.provider !== "azure") return NextResponse.json({ ok: false, error: "Account is not Azure" }, { status: 400 });
      const raw = decrypt(account.credsEncrypted);
      const c: { clientId: string; clientSecret: string; tenantId: string; subscriptionId: string } =
        typeof raw === "string" ? JSON.parse(raw) : raw;
      clientId = c.clientId; clientSecret = c.clientSecret;
      tenantId = c.tenantId; subscriptionId = c.subscriptionId;
    } else {
      clientId = body.clientId; clientSecret = body.clientSecret;
      tenantId = body.tenantId; subscriptionId = body.subscriptionId;
      if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
        return NextResponse.json({ error: "accountId or credentials required" }, { status: 400 });
      }
    }

    const { ClientSecretCredential } = await import("@azure/identity");
    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const tokenResp  = await credential.getToken("https://management.azure.com/.default");
    const accessToken = tokenResp.token;
    const baseUrl = "https://management.azure.com";

    // List all Function Apps across subscription
    const appsRes = await fetch(
      `${baseUrl}/subscriptions/${subscriptionId}/providers/Microsoft.Web/sites?api-version=2022-09-01&$filter=kind eq 'functionapp'`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!appsRes.ok) {
      const err = await appsRes.text();
      return NextResponse.json({ ok: false, error: `Azure API error: ${err}` }, { status: appsRes.status });
    }
    const appsData = await appsRes.json();
    const rawApps: Record<string, unknown>[] = (appsData.value as Record<string, unknown>[]) ?? [];

    const functions = await Promise.all(rawApps.map(async (app) => {
      const props = app.properties as Record<string, unknown>;
      const id    = app.id as string;
      const name  = app.name as string;
      const rg    = (app.id as string).split("/")[4] ?? "";
      const location = app.location as string ?? "";
      const state    = props.state as string ?? "Unknown";
      const kind     = app.kind as string ?? "";

      // List individual functions within the app
      let fnList: { name: string; isDisabled: boolean; href: string }[] = [];
      try {
        const fnRes = await fetch(
          `${baseUrl}${id}/functions?api-version=2022-09-01`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (fnRes.ok) {
          const fnData = await fnRes.json();
          fnList = ((fnData.value as Record<string, unknown>[]) ?? []).map((f) => {
            const fp = f.properties as Record<string, unknown>;
            return {
              name:       (f.name as string).split("/").pop() ?? (f.name as string),
              isDisabled: fp.isDisabled as boolean ?? false,
              href:       fp.href as string ?? "",
            };
          });
        }
      } catch { /* ignore per-app errors */ }

      // Get app settings for runtime info
      let runtime = ""; let runtimeVersion = "";
      try {
        const cfgRes = await fetch(
          `${baseUrl}${id}/config/appsettings/list?api-version=2022-09-01`,
          { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: "{}" }
        );
        if (cfgRes.ok) {
          const cfg = await cfgRes.json();
          const settings = cfg.properties as Record<string, string> ?? {};
          runtime        = settings.FUNCTIONS_WORKER_RUNTIME ?? "";
          runtimeVersion = settings.FUNCTIONS_EXTENSION_VERSION ?? "";
        }
      } catch { /* ignore */ }

      // Fetch 24h invocation metrics from Azure Monitor
      const now   = new Date();
      const start = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
      const end   = now.toISOString();

      async function getMetric(metric: string): Promise<number> {
        try {
          const mRes = await fetch(
            `${baseUrl}${id}/providers/Microsoft.Insights/metrics?api-version=2018-01-01&metricnames=${metric}&timespan=${start}/${end}&interval=PT1H&aggregation=Total`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (!mRes.ok) return 0;
          const mData = await mRes.json();
          const series = (mData.value as Record<string, unknown>[])?.[0];
          const timeseries = (series?.timeseries as Record<string, unknown>[])?.[0];
          const data = (timeseries?.data as Record<string, unknown>[]) ?? [];
          return data.reduce((s, pt) => s + ((pt.total as number) ?? 0), 0);
        } catch { return 0; }
      }

      const [invocations, errors, throttles] = await Promise.all([
        getMetric("FunctionExecutionCount"),
        getMetric("FunctionExecutionUnits"),  // proxy for errors when combined
        getMetric("Http5xx"),
      ]);

      const errorCount = Math.round(throttles); // Http5xx as error proxy
      const errorRate  = invocations > 0 ? parseFloat(((errorCount / invocations) * 100).toFixed(1)) : 0;

      const health: "healthy" | "warning" | "critical" =
        errorRate > 10 ? "critical" : errorRate > 2 ? "warning" : state !== "Running" ? "warning" : "healthy";

      return {
        name, id, resourceGroup: rg, location, state, kind,
        runtime, runtimeVersion,
        functionCount: fnList.length,
        functions:     fnList,
        metrics: {
          invocations24h: Math.round(invocations),
          errors24h:      errorCount,
          throttles24h:   0,
          errorRatePct:   errorRate,
        },
        healthStatus: health,
      };
    }));

    const total    = functions.length;
    const healthy  = functions.filter(f => f.healthStatus === "healthy").length;
    const warning  = functions.filter(f => f.healthStatus === "warning").length;
    const critical = functions.filter(f => f.healthStatus === "critical").length;
    const totalInvocations = functions.reduce((s, f) => s + f.metrics.invocations24h, 0);
    const totalErrors      = functions.reduce((s, f) => s + f.metrics.errors24h, 0);
    const overallErrorRate = totalInvocations > 0
      ? parseFloat(((totalErrors / totalInvocations) * 100).toFixed(1)) : 0;

    return NextResponse.json({
      ok: true,
      functionApps: functions,
      summary: { total, healthy, warning, critical, totalInvocations, totalErrors, overallErrorRatePct: overallErrorRate },
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
