/**
 * lib/agent-orchestrator.ts
 * ReAct-pattern agent loop: Reason → Act → Observe → repeat.
 *
 * Flow:
 *  1. LLM receives goal + all previous (thought, action, observation) pairs
 *  2. LLM emits next thought + picks a tool (or "finish")
 *  3. We execute the tool, capture the observation
 *  4. Loop until "finish" or maxSteps reached
 */

import OpenAI from "openai";
import { evaluateToolCall } from "@/lib/agent-guardrails";
import { prisma } from "@/lib/db";
import { getOpenAI, CHAT_MODEL, isAiEnabled } from "@/lib/ai";

// ─── Types ─────────────────────────────────────────────────────────────────────
export type StepType =
  | "thought" | "tool_call" | "observation"
  | "finish" | "error" | "awaiting_approval";

export interface AgentStepEvent {
  type:       StepType;
  content:    string;
  toolName?:  string;
  toolParams?: Record<string, unknown>;
  toolResult?: string;
  stepIndex:  number;
}

export type StepCallback = (event: AgentStepEvent) => void | Promise<void>;

// ─── Guardrails ──────────────────────────────────────────────────────────────
// Tool-call risk is evaluated by lib/agent-guardrails (classify → allow /
// require_approval / deny), generalising the previous hardcoded guarded set so
// every destructive or high-blast-radius action is gated, not just four names.

// ─── Agent tool definitions (OpenAI function-calling format) ───────────────────
export const AGENT_TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_cloud_accounts",
      description: "List all connected cloud accounts (AWS, Azure, GCP) with their status and detected services.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "sync_account",
      description: "Sync a cloud account to refresh live resource data.",
      parameters: {
        type: "object",
        properties: {
          accountId: { type: "string", description: "The account DB ID to sync" },
        },
        required: ["accountId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_dashboard_stats",
      description: "Get platform-wide statistics: incidents, drift, budget, accounts, healing rules.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "list_incidents",
      description: "List open and recent incidents.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["open", "resolved", "all"] },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_incident",
      description: "Create a new incident. GUARDED — requires approval.",
      parameters: {
        type: "object",
        properties: {
          title:    { type: "string" },
          severity: { type: "string", enum: ["critical", "high", "medium", "low"] },
          description: { type: "string" },
        },
        required: ["title", "severity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scan_security",
      description: "Run a security audit on a connected cloud account and return findings.",
      parameters: {
        type: "object",
        properties: {
          accountId: { type: "string", description: "The account DB ID to audit" },
        },
        required: ["accountId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_compliance",
      description: "Check resource tag compliance for a cloud account.",
      parameters: {
        type: "object",
        properties: {
          accountId: { type: "string" },
        },
        required: ["accountId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "optimize_cost",
      description: "Analyse a cloud account for cost optimisation opportunities.",
      parameters: {
        type: "object",
        properties: {
          accountId: { type: "string" },
        },
        required: ["accountId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scan_drift",
      description: "Scan for infrastructure drift (configuration changes not tracked in IaC).",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "list_healing_rules",
      description: "List all self-healing rules and their enabled/disabled status.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "trigger_healing",
      description: "Trigger the self-healing scan to detect and auto-remediate rule violations.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "list_budget_alerts",
      description: "List all budget alerts and current spend status.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "finish",
      description: "Complete the agent run. Call this when the goal is fully achieved or no further action is possible.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "A concise summary of what was done and the outcome." },
        },
        required: ["summary"],
      },
    },
  },
];

// ─── Tool executor ─────────────────────────────────────────────────────────────
async function executeTool(
  toolName: string,
  toolParams: Record<string, unknown>,
  userId: string,
  internalBase: string,
  token: string,
): Promise<string> {
  const headers = {
    "Content-Type": "application/json",
    "x-agent-token": token,
    Cookie: `next-auth.session-token=${token}`,
  };

  try {
    switch (toolName) {
      case "list_cloud_accounts": {
        const accounts = await prisma.cloudAccount.findMany({
          where: { userId },
          select: { id: true, provider: true, name: true, status: true, region: true, services: true, lastSync: true },
        });
        return JSON.stringify(accounts.map((a: typeof accounts[number]) => ({
          ...a, services: JSON.parse(a.services ?? "[]"),
        })));
      }

      case "sync_account": {
        const { accountId } = toolParams as { accountId: string };
        const res = await fetch(`${internalBase}/api/accounts/sync?id=${accountId}`, {
          method: "POST", headers,
        });
        const data = await res.json() as Record<string, unknown>;
        const acct = (data.account ?? {}) as { services?: unknown; resources?: unknown };
        return JSON.stringify({ ok: data.ok, services: acct.services, summary: acct.resources });
      }

      case "get_dashboard_stats": {
        const [incidents, drift, budget, accounts, healing] = await Promise.all([
          prisma.incident.count({ where: { userId, status: "open" } }),
          prisma.driftRecord.count({ where: { userId, status: "drifted" } }),
          prisma.budgetAlert.count({ where: { userId } }),
          prisma.cloudAccount.count({ where: { userId } }),
          prisma.healingRule.count({ where: { userId, status: "active" } }),
        ]);
        return JSON.stringify({ openIncidents: incidents, openDrift: drift, budgetAlerts: budget, connectedAccounts: accounts, activeHealingRules: healing });
      }

      case "list_incidents": {
        const { status = "open" } = toolParams as { status?: string };
        const where = status === "all" ? { userId } : { userId, status };
        const items = await prisma.incident.findMany({
          where, orderBy: { createdAt: "desc" }, take: 20,
          select: { id: true, title: true, severity: true, status: true, createdAt: true },
        });
        return JSON.stringify(items);
      }

      case "create_incident": {
        const { title, severity, description = "" } = toolParams as { title: string; severity: string; description?: string };
        const item = await prisma.incident.create({
          data: { userId, title, severity, description, status: "open" },
        });
        return JSON.stringify({ ok: true, id: item.id, title: item.title });
      }

      case "scan_security": {
        const { accountId } = toolParams as { accountId: string };
        const where = accountId ? { userId, accountId } : { userId };
        const findings = await prisma.securityFinding.findMany({
          where, orderBy: { detectedAt: "desc" }, take: 50,
          select: { id: true, title: true, severity: true, category: true, status: true, provider: true, resource: true },
        });
        const bySeverity = (sev: string) => findings.filter((f: { severity: string }) => f.severity === sev).length;
        return JSON.stringify({
          total: findings.length,
          critical: bySeverity("critical"), high: bySeverity("high"),
          medium: bySeverity("medium"),   low: bySeverity("low"),
          open: findings.filter((f: { status: string }) => f.status === "open").length,
          sample: findings.slice(0, 5),
        });
      }

      case "check_compliance": {
        const { accountId } = toolParams as { accountId: string };
        const account = await prisma.cloudAccount.findFirst({ where: { id: accountId, userId } });
        if (!account) return JSON.stringify({ error: "Account not found" });
        const findings = await prisma.securityFinding.findMany({
          where: { userId, accountId, category: "compliance" },
          select: { status: true, severity: true },
        });
        const passed = findings.filter((f: { status: string }) => f.status === "resolved").length;
        const failed = findings.filter((f: { status: string }) => f.status === "open").length;
        const score  = findings.length ? Math.round((passed / findings.length) * 100) : 100;
        return JSON.stringify({ score, passed, failed, total: findings.length, accountName: account.name });
      }

      case "optimize_cost": {
        const { accountId } = toolParams as { accountId: string };
        const where = accountId ? { userId, accountId, status: "open" } : { userId, status: "open" };
        const recs = await prisma.costRecommendation.findMany({
          where, orderBy: { monthlySaving: "desc" }, take: 20,
          select: { id: true, title: true, category: true, provider: true, monthlySaving: true, effort: true, resourceType: true },
        });
        const totalSaving = recs.reduce((s: number, r: { monthlySaving: number }) => s + r.monthlySaving, 0);
        return JSON.stringify({ total: recs.length, totalMonthlySaving: Math.round(totalSaving * 100) / 100, topRecs: recs.slice(0, 5) });
      }

      case "scan_drift": {
        const records = await prisma.driftRecord.findMany({
          where: { userId }, orderBy: { detectedAt: "desc" }, take: 20,
          select: { id: true, resourceId: true, resourceType: true, status: true, accountId: true, detectedAt: true },
        });
        const open = records.filter((r: { status: string }) => r.status === "open" || r.status === "drifted");
        return JSON.stringify({ total: records.length, driftFound: open.length, items: open.slice(0, 5) });
      }

      case "list_healing_rules": {
        const rules = await prisma.healingRule.findMany({
          where: { userId }, select: { id: true, name: true, condition: true, action: true, status: true },
        });
        return JSON.stringify(rules);
      }

      case "trigger_healing": {
        const rules = await prisma.healingRule.findMany({ where: { userId, status: "active" } });
        const events = await prisma.remediationEvent.findMany({
          where: { userId }, orderBy: { createdAt: "desc" }, take: 10,
          select: { id: true, action: true, outcome: true, detail: true, instanceName: true, createdAt: true },
        });
        return JSON.stringify({
          triggered: rules.length,
          message: `${rules.length} healing rule(s) are active. Last ${events.length} remediation event(s) returned.`,
          recentEvents: events.slice(0, 5),
        });
      }

      case "list_budget_alerts": {
        const alerts = await prisma.budgetAlert.findMany({
          where: { userId }, select: { id: true, name: true, limitUsd: true, currentUsd: true, provider: true, triggered: true },
        });
        return JSON.stringify(alerts);
      }

      default:
        return JSON.stringify({ error: `Unknown tool: ${toolName}` });
    }
  } catch (err: unknown) {
    return JSON.stringify({ error: (err as Error).message });
  }
}

// ─── System prompt for the agent ───────────────────────────────────────────────
const AGENT_SYSTEM = `You are an autonomous cloud operations agent on the Expleo Cloud platform.
You have a GOAL to achieve. Use the available tools to complete it step by step.
Think carefully before each action. After each tool result, evaluate whether the goal is met.
Rules:
- Always start with a brief thought explaining your plan.
- Call exactly one tool per turn.
- When the goal is fully achieved, call "finish" with a concise summary.
- If a tool returns an error, try an alternative approach or finish with what was found.
- Be efficient — avoid redundant tool calls.`;

// ─── Main orchestrator ─────────────────────────────────────────────────────────
export async function runAgent(opts: {
  runId: string;
  userId: string;
  goal: string;
  maxSteps?: number;
  internalBase: string;
  sessionToken: string;
  onStep: StepCallback;
}): Promise<void> {
  const { runId, userId, goal, maxSteps = 15, internalBase, sessionToken, onStep } = opts;

  let stepIndex = 0;

  const saveStep = async (event: AgentStepEvent) => {
    await onStep(event);
    await prisma.agentStep.create({
      data: {
        runId, stepIndex: event.stepIndex, type: event.type,
        content:    event.content,
        toolName:   event.toolName   ?? "",
        toolParams: JSON.stringify(event.toolParams ?? {}),
        toolResult: event.toolResult ?? "",
      },
    });
    // Also keep stepsJson in sync on the run record for quick reads
    const allSteps = await prisma.agentStep.findMany({ where: { runId }, orderBy: { stepIndex: "asc" } });
    await prisma.agentRun.update({
      where: { id: runId },
      data: { stepsJson: JSON.stringify(allSteps) },
    });
  };

  // No LLM configured → run a deterministic, data-driven plan so the agent
  // still gives a proper, useful response instead of erroring out.
  if (!isAiEnabled()) {
    await runHeuristicPlan({ runId, userId, goal, internalBase, sessionToken, saveStep });
    return;
  }

  const openai = getOpenAI();

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: AGENT_SYSTEM },
    { role: "user", content: `GOAL: ${goal}` },
  ];

  for (let i = 0; i < maxSteps; i++) {
    stepIndex = i;

    let response: OpenAI.Chat.ChatCompletion;
    try {
      response = await openai.chat.completions.create({
        model: CHAT_MODEL,
        messages,
        tools: AGENT_TOOLS,
        tool_choice: "auto",
        temperature: 0.2,
        max_tokens: 1024,
      });
    } catch (err: unknown) {
      const msg = (err as Error).message;
      await saveStep({ type: "error", content: `LLM error: ${msg}`, stepIndex });
      await prisma.agentRun.update({ where: { id: runId }, data: { status: "failed", errorMsg: msg } });
      return;
    }

    const choice = response.choices[0];
    const message = choice.message;

    // ── Thought (text content before/instead of tool call) ────────────────────
    if (message.content) {
      await saveStep({ type: "thought", content: message.content, stepIndex });
    }

    // ── No tool call → treat as finish ────────────────────────────────────────
    if (!message.tool_calls || message.tool_calls.length === 0) {
      await saveStep({ type: "finish", content: message.content ?? "Goal completed.", stepIndex });
      await prisma.agentRun.update({ where: { id: runId }, data: { status: "completed", result: message.content ?? "Done." } });
      return;
    }

    const rawCall = message.tool_calls[0];
    type StdToolCall = { type: "function"; id: string; function: { name: string; arguments: string } };
    const toolCall  = rawCall as StdToolCall;
    const toolName   = toolCall.function.name;
    let toolParams: Record<string, unknown> = {};
    try { toolParams = JSON.parse(toolCall.function.arguments) as Record<string, unknown>; } catch { /* ignore */ }

    // ── Finish tool ───────────────────────────────────────────────────────────
    if (toolName === "finish") {
      const summary = (toolParams.summary as string) ?? "Completed.";
      await saveStep({ type: "finish", content: summary, toolName: "finish", toolParams, toolResult: summary, stepIndex });
      await prisma.agentRun.update({ where: { id: runId }, data: { status: "completed", result: summary } });
      return;
    }

    // ── Guardrail evaluation → allow / require approval / deny ────────────────
    const guard = evaluateToolCall(toolName, toolParams);
    if (guard.action === "deny") {
      await saveStep({ type: "error", content: `Blocked by guardrail: ${guard.reason}`, toolName, toolParams, stepIndex });
      await prisma.agentRun.update({ where: { id: runId }, data: { status: "failed", result: `Blocked by guardrail: ${guard.reason}` } });
      return;
    }
    if (guard.action === "require_approval") {
      await saveStep({ type: "awaiting_approval", content: guard.reason, toolName, toolParams, stepIndex });

      // Queue in InfraApproval table (stamp orgId so org admins can review it)
      const approver = await prisma.user.findUnique({ where: { id: userId }, select: { org: true } });
      await prisma.infraApproval.create({
        data: {
          userId, orgId: approver?.org ?? "", intent: toolName,
          params: JSON.stringify(toolParams),
          description: `Agent run ${runId} wants to execute "${toolName}" — ${JSON.stringify(toolParams)} [${guard.classification}]`,
          requestedBy: "AI Agent",
          status: "pending",
        },
      });

      await prisma.agentRun.update({ where: { id: runId }, data: { status: "awaiting_approval" } });
      return;
    }

    // ── Normal tool call ──────────────────────────────────────────────────────
    await saveStep({ type: "tool_call", content: `Calling ${toolName}`, toolName, toolParams, stepIndex });

    const observation = await executeTool(toolName, toolParams, userId, internalBase, sessionToken);

    await saveStep({ type: "observation", content: observation, toolName, toolResult: observation, stepIndex });

    // Feed result back into message history
    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: message.tool_calls });
    messages.push({
      role: "tool",
      tool_call_id: toolCall.id,
      content: observation,
    });
  }

  // Max steps reached
  await saveStep({ type: "finish", content: `Reached maximum steps (${maxSteps}). Stopping.`, stepIndex });
  await prisma.agentRun.update({ where: { id: runId }, data: { status: "completed", result: `Max steps (${maxSteps}) reached.` } });
}

// ─── Heuristic (no-LLM) plan ───────────────────────────────────────────────────
// Deterministically maps the goal to relevant read-only tools, executes them
// against live platform data, and produces a proper natural-language summary.
// This keeps the AI Agent useful (and the SSE/step UI intact) without an API key.
async function runHeuristicPlan(p: {
  runId: string;
  userId: string;
  goal: string;
  internalBase: string;
  sessionToken: string;
  saveStep: (e: AgentStepEvent) => Promise<void>;
}): Promise<void> {
  const { runId, userId, goal, internalBase, sessionToken, saveStep } = p;
  const g = goal.toLowerCase();
  const want = (...w: string[]) => w.some((x) => g.includes(x));

  let step = 0;
  const results: { tool: string; data: unknown }[] = [];

  const exec = async (toolName: string, toolParams: Record<string, unknown> = {}) => {
    await saveStep({ type: "tool_call", content: `Calling ${toolName}`, toolName, toolParams, stepIndex: step });
    const obs = await executeTool(toolName, toolParams, userId, internalBase, sessionToken);
    await saveStep({ type: "observation", content: obs, toolName, toolResult: obs, stepIndex: step });
    step++;
    let parsed: unknown = obs;
    try { parsed = JSON.parse(obs); } catch { /* keep raw string */ }
    results.push({ tool: toolName, data: parsed });
    return parsed;
  };

  // ── Build a plan from the goal keywords ──────────────────────────────────
  const plan: string[] = [];
  const add = (t: string) => { if (!plan.includes(t)) plan.push(t); };

  if (want("security", "audit", "vulnerab", "threat", "secaudit", "risk")) add("scan_security");
  if (want("cost", "saving", "optimi", "spend", "finops", "expense")) { add("optimize_cost"); add("list_budget_alerts"); }
  if (want("drift", "configuration", "iac", "changed")) add("scan_drift");
  if (want("incident", "issue", "triage", "outage", "alert")) add("list_incidents");
  if (want("compliance", "tag", "governance", "policy")) add("check_compliance");
  if (want("healing", "remediat", "self-heal", "self heal")) add("list_healing_rules");
  if (want("budget")) add("list_budget_alerts");

  // Default / "health" / "overview" / nothing matched → full health sweep
  if (plan.length === 0 || want("health", "overview", "report", "status", "summary", "everything")) {
    plan.unshift("get_dashboard_stats");
    add("list_incidents");
    add("scan_drift");
  }

  await saveStep({
    type: "thought",
    content: `No LLM key is configured, so I'll run a deterministic plan against your live platform data.\n\nPlan: ${plan.join(" → ")}.`,
    stepIndex: step,
  });
  step++;

  // Account-scoped tools need a real account id; fetch accounts once if needed.
  let firstAccountId = "";
  if (plan.includes("check_compliance")) {
    const accts = await exec("list_cloud_accounts");
    if (Array.isArray(accts) && accts.length) firstAccountId = (accts[0] as { id: string }).id;
  }

  for (const tool of plan) {
    if (tool === "check_compliance") {
      if (firstAccountId) await exec("check_compliance", { accountId: firstAccountId });
    } else {
      await exec(tool);
    }
  }

  const summary = buildHeuristicSummary(goal, results);
  await saveStep({ type: "finish", content: summary, toolName: "finish", toolResult: summary, stepIndex: step });
  await prisma.agentRun.update({ where: { id: runId }, data: { status: "completed", result: summary } });
}

function buildHeuristicSummary(goal: string, results: { tool: string; data: unknown }[]): string {
  const lines: string[] = [`**Goal:** ${goal}`, ""];
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);

  for (const r of results) {
    const d = r.data as Record<string, unknown>;
    switch (r.tool) {
      case "get_dashboard_stats":
        lines.push(`- **Platform overview:** ${n(d.openIncidents)} open incident(s), ${n(d.openDrift)} drift item(s), ${n(d.connectedAccounts)} account(s), ${n(d.activeHealingRules)} active healing rule(s), ${n(d.budgetAlerts)} budget alert(s).`);
        break;
      case "scan_security":
        lines.push(`- **Security:** ${n(d.total)} finding(s) — ${n(d.critical)} critical, ${n(d.high)} high, ${n(d.medium)} medium, ${n(d.low)} low (${n(d.open)} open).`);
        break;
      case "optimize_cost":
        lines.push(`- **Cost optimisation:** ${n(d.total)} opportunity(ies), potential **$${n(d.totalMonthlySaving).toLocaleString()}/mo** in savings.`);
        break;
      case "scan_drift":
        lines.push(`- **Drift:** ${n(d.driftFound)} active drift item(s) out of ${n(d.total)} tracked.`);
        break;
      case "list_incidents":
        lines.push(`- **Incidents:** ${len(r.data)} recent incident(s) found.`);
        break;
      case "check_compliance":
        lines.push(`- **Compliance (${(d.accountName as string) ?? "account"}):** score **${n(d.score)}%** — ${n(d.passed)} passed, ${n(d.failed)} failed.`);
        break;
      case "list_healing_rules":
        lines.push(`- **Self-healing:** ${len(r.data)} rule(s) configured.`);
        break;
      case "list_budget_alerts":
        lines.push(`- **Budgets:** ${len(r.data)} alert(s) configured.`);
        break;
      case "list_cloud_accounts":
        lines.push(`- **Accounts:** ${len(r.data)} cloud account(s) connected.`);
        break;
    }
  }

  if (lines.length === 2) lines.push("- No matching data was found for this goal.");
  lines.push("");
  lines.push("_Generated deterministically from live platform data. Add an `OPENAI_API_KEY` to unlock full autonomous, multi-step reasoning._");
  return lines.join("\n");
}
