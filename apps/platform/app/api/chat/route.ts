import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { randomBytes, createHash } from "crypto";
import { getOpenAI, isAiEnabled, CHAT_MODEL, embed, cosineSimilarity } from "@/lib/ai";
import { AI_TOOLS, SYSTEM_PROMPT, type ToolName } from "@/lib/ai-tools";

export const dynamic = "force-dynamic";

// ─── Intent type ──────────────────────────────────────────────────────────────
type Intent =
  // Incidents
  | "list_incidents" | "create_incident" | "update_incident" | "resolve_incident" | "delete_incident"
  // Drift
  | "list_drift" | "scan_drift" | "resolve_drift" | "resolve_all_drift" | "log_drift"
  // Budget
  | "list_budget_alerts" | "create_budget_alert" | "delete_budget_alert"
  // Healing rules
  | "list_healing_rules" | "create_healing_rule" | "toggle_healing_rule" | "delete_healing_rule" | "run_healing_scan"
  // Users
  | "list_users" | "change_user_role" | "delete_user"
  // Cloud accounts
  | "list_accounts" | "sync_account" | "add_cloud_account"
  // Audit
  | "list_audit_logs" | "search_audit_logs"
  // Tokens
  | "list_tokens" | "create_token" | "revoke_token"
  // Stats
  | "dashboard_stats"
  // Navigation
  | "navigate"
  // Agent
  | "run_agent"
  // Continuation (multi-turn)
  | "continue"
  // Meta
  | "help" | "greet" | "unknown";

interface ParsedIntent {
  intent: Intent;
  params: Record<string, string>;
}

// ─── Pending context (multi-turn) ─────────────────────────────────────────────
interface PendingContext {
  intent: Intent;
  params: Record<string, string>;
  awaitingField: string;
  prompt: string;
}

// ─── LLM intent resolver (Phase 1) ───────────────────────────────────────────
// Primary path: OpenAI function-calling. Falls back to regex parser when
// OPENAI_API_KEY is absent or the call fails.

async function resolveIntent(
  msg: string,
  recentHistory: { role: "user" | "assistant"; content: string }[]
): Promise<ParsedIntent> {
  if (isAiEnabled()) {
    try {
      const openai = getOpenAI();
      const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
        { role: "system", content: SYSTEM_PROMPT },
        ...recentHistory.slice(-8),
        { role: "user", content: msg },
      ];

      const response = await openai.chat.completions.create({
        model: CHAT_MODEL,
        messages,
        tools: AI_TOOLS,
        tool_choice: "auto",
        temperature: 0,
        max_tokens: 512,
      });

      const choice = response.choices[0];

      // LLM chose to call a tool
      if (choice.message.tool_calls?.length) {
        const call = choice.message.tool_calls[0] as { function: { name: string; arguments: string } };
        const toolName = call.function.name as ToolName;
        let args: Record<string, string> = {};
        try { args = JSON.parse(call.function.arguments) as Record<string, string>; } catch { /* ignore */ }
        return { intent: toolName as Intent, params: args };
      }

      // LLM responded conversationally (e.g. greet / explanation)
      const text = choice.message.content ?? "";
      if (text) {
        return { intent: "unknown", params: { llmReply: text } };
      }
    } catch (err) {
      console.error("[resolveIntent] LLM call failed, falling back to regex:", (err as Error).message);
    }
  }

  // ─── Regex fallback (original parseIntent logic) ──────────────────────────
  return parseIntentFallback(msg);
}

function parseIntentFallback(msg: string): ParsedIntent {
  const t = msg.toLowerCase().trim();
  const has = (...words: string[]) => words.some(w => t.includes(w));
  const hasWord = (w: string) => new RegExp(`\\b${w}\\b`).test(t);

  const navMap: Record<string, string> = {
    "dashboard":   "dashboard",    "security":      "security",
    "billing":     "billing",      "monitoring":    "monitoring",
    "compliance":  "compliance",   "drift":         "drift",
    "incidents":   "incidents",    "audit":         "auditlogs",
    "users":       "users",        "settings":      "settings",
    "alerts":      "alerts",       "cloud":         "clouds",
    "infra":       "infra",        "infrastructure":"infra",
    "self healing":"selfhealing",  "self-healing":  "selfhealing",
    "resources":   "resources",    "tokens":        "settings",
    "compute":     "compute",      "storage":       "storage",
    "networking":  "networking",   "iam":           "iam",
    "logs":        "logs",         "cicd":          "cicd",
    "ci/cd":       "cicd",         "deploy":        "deploy",
    "approvals":   "approvals",    "approval":      "approvals",
    "infra approvals": "approvals","kubernetes":    "kubernetes",
    "agent":       "agent",        "ai agent":      "agent",
    "serverless":  "serverless",   "inventory":     "inventory",
    "scheduler":   "scheduler",    "cost savings":  "costsavings",
    "security audit": "secaudit",  "maturity":      "maturity",
    "tco":         "tcofinops",    "finops":        "tcofinops",
    "tco & finops": "tcofinops",   "total cost of ownership": "tcofinops",
  };
  const navPhrases = ["go to ", "navigate to ", "take me to ", "open the ", "open page "];
  for (const [kw, page] of Object.entries(navMap)) {
    if (navPhrases.some(p => t.startsWith(p + kw) || t.includes(p + kw)))
      return { intent: "navigate", params: { page } };
  }

  const hasIncident = has("incident", "incidents");
  const isMutating = /\b(create|new|raise|add|log)\b/.test(t) ||
    (/\bopen\b/.test(t) && !/\bopen incidents?\b/.test(t));
  if (hasIncident && isMutating) {
    const titleMatch = msg.match(/(?:called|named|titled|for|about|:)\s*["']?([^"'\n]+?)["']?\s*(?:severity|$)/i)
      || msg.match(/incident\s+(?:for\s+)?(.+)/i);
    const severityMatch = t.match(/\b(critical|high|medium|low)\b/);
    const descriptionMatch = msg.match(/(?:description|desc|details?|about)\s*[:\-]?\s*(.+)/i);
    return { intent: "create_incident", params: {
      title: titleMatch?.[1]?.trim().replace(/\s*(critical|high|medium|low)\s*/i, "").trim() || "",
      severity: severityMatch?.[1] || "", description: descriptionMatch?.[1]?.trim() || msg,
    }};
  }
  if (hasIncident && /\b(update|change|modify|set)\b/.test(t)) {
    const severityMatch = t.match(/\b(critical|high|medium|low)\b/);
    const statusMatch = t.match(/\b(open|investigating|mitigated|resolved)\b/);
    return { intent: "update_incident", params: { severity: severityMatch?.[1] || "", status: statusMatch?.[1] || "" } };
  }
  if (hasIncident && /\b(resolve|close|fix)\b/.test(t)) return { intent: "resolve_incident", params: { query: msg } };
  if (hasIncident && /\b(delete|remove)\b/.test(t))      return { intent: "delete_incident", params: {} };
  if (hasIncident)                                        return { intent: "list_incidents", params: {} };

  const hasDrift = has("drift");
  if (hasDrift && /\b(log|record|add|create|new|report)\b/.test(t)) {
    const resourceMatch = msg.match(/(?:resource|instance|server|for|on)\s+([a-zA-Z0-9_\-./]+)/i);
    const typeMatch = t.match(/\b(ec2|s3|rds|vm|bucket|security group|vpc|subnet)\b/);
    return { intent: "log_drift", params: {
      resourceName: resourceMatch?.[1]?.trim() || "", resourceType: typeMatch?.[1]?.toUpperCase() || "",
    }};
  }
  if (hasDrift && /\b(resolve all|fix all|clear all)\b/.test(t)) return { intent: "resolve_all_drift", params: {} };
  if (hasDrift && /\b(scan|detect|check|run)\b/.test(t))          return { intent: "scan_drift", params: {} };
  if (hasDrift && /\b(resolve|fix|clear)\b/.test(t))              return { intent: "resolve_drift", params: { query: msg } };
  if (hasDrift)                                                    return { intent: "list_drift", params: {} };

  const hasBudget = has("budget");
  if (hasBudget && /\b(create|add|set|new)\b/.test(t)) {
    const amountMatch = t.match(/\$\s*(\d[\d,]*)|(\d[\d,]*)\s*(?:dollars?|usd|k\b)/);
    const fallbackNum = t.match(/\b(\d{3,})\b/);
    const providerMatch = t.match(/\b(aws|azure|gcp)\b/);
    const nameMatch = msg.match(/(?:called|named)\s+([a-zA-Z0-9 _\-]+)/i);
    const periodMatch = t.match(/\b(monthly|weekly|daily|annual|yearly)\b/);
    const alertAtMatch = t.match(/alert\s+(?:at\s+)?(\d+)\s*%/);
    return { intent: "create_budget_alert", params: {
      name: nameMatch?.[1]?.trim() || "",
      limitUsd: (amountMatch?.[1] || amountMatch?.[2] || fallbackNum?.[1] || "").replace(/,/g, ""),
      provider: providerMatch?.[1] || "", period: periodMatch?.[1] || "monthly",
      alertAt: alertAtMatch?.[1] || "80",
    }};
  }
  if (hasBudget && /\b(delete|remove)\b/.test(t)) return { intent: "delete_budget_alert", params: { query: msg } };
  if (hasBudget)                                   return { intent: "list_budget_alerts", params: {} };

  const hasHeal = has("healing", "heal", "remediat", "self-heal", "self heal");
  if (hasHeal && /\b(run|trigger|execute)\b/.test(t)) return { intent: "run_healing_scan", params: {} };
  if (hasHeal && /\b(create|add|new)\b/.test(t)) {
    const conditionMatch = t.match(/\b(cpu.?high|cpu_high|instance.?stopped|status.?check|terminated|memory.?high|disk.?full|network)\b/);
    const actionMatch    = t.match(/\b(start|reboot|restart|notify|scale|terminate|stop)\b/);
    const nameMatch      = msg.match(/(?:called|named|for)\s+([a-zA-Z0-9 _\-]+)/i);
    const thresholdMatch = t.match(/(\d+)\s*%/);
    const cooldownMatch  = t.match(/(\d+)\s*(?:min|minute)/);
    return { intent: "create_healing_rule", params: {
      name: nameMatch?.[1]?.trim() || "",
      condition: conditionMatch?.[1]?.replace(/[\s.]/g, "_") || "",
      action: actionMatch?.[1] || "",
      threshold: thresholdMatch?.[1] || "85", cooldown: cooldownMatch?.[1] || "10",
    }};
  }
  if (hasHeal && /\b(enable|disable|pause|resume|toggle)\b/.test(t)) {
    const nameMatch = msg.match(/(?:rule|named?|called)\s+([a-zA-Z0-9 _\-]+)/i);
    return { intent: "toggle_healing_rule", params: { query: nameMatch?.[1]?.trim() || "" } };
  }
  if (hasHeal && /\b(delete|remove)\b/.test(t)) return { intent: "delete_healing_rule", params: { query: msg } };
  if (hasHeal)                                   return { intent: "list_healing_rules", params: {} };

  const hasUser = has("user", "users", "team", "member", "members");
  if (hasUser && /\b(change|update|set|make|promote|demote)\b/.test(t) && /\b(role|admin|developer|operator|viewer)\b/.test(t)) {
    const emailMatch = msg.match(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/);
    const roleMatch  = t.match(/\b(admin|developer|operator|viewer)\b/);
    return { intent: "change_user_role", params: { email: emailMatch?.[1] || "", role: roleMatch?.[1] || "" } };
  }
  if (hasUser && /\b(delete|remove|kick)\b/.test(t)) {
    const emailMatch = msg.match(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/);
    return { intent: "delete_user", params: { email: emailMatch?.[1] || "" } };
  }
  if (hasUser) return { intent: "list_users", params: {} };

  const hasAccount = has("account", "accounts", "cloud account", "integration", "integrations", "connected account");
  const isAddingCloud = has("add", "connect", "link", "register", "new account", "new cloud");
  if ((isAddingCloud && has("aws", "azure", "gcp", "cloud")) || (hasAccount && /\b(add|connect|link|new|register)\b/.test(t))) {
    const providerMatch = t.match(/\b(aws|azure|gcp|google|amazon)\b/);
    const nameMatch     = msg.match(/(?:called|named|account name|for)\s+([a-zA-Z0-9 _\-]+)/i);
    const regionMatch   = t.match(/\b(us-east-1|us-west-2|eu-west-1|eu-central-1|ap-southeast-1|us-east-2|ap-south-1)\b/);
    return { intent: "add_cloud_account", params: {
      provider: providerMatch?.[1]?.replace("amazon", "aws").replace("google", "gcp") || "",
      name: nameMatch?.[1]?.trim() || "", region: regionMatch?.[1] || "",
    }};
  }
  if (hasAccount && /\b(sync|refresh)\b/.test(t)) return { intent: "sync_account", params: {} };
  if (hasAccount || (/\b(aws|azure|gcp)\b/.test(t) && /\b(show|list|get|view)\b/.test(t)))
    return { intent: "list_accounts", params: {} };

  const hasToken = has("token", "tokens", "api key", "api keys");
  if (hasToken && /\b(create|generate|new|add)\b/.test(t)) {
    const nameMatch    = msg.match(/(?:called|named?|for)\s+([a-zA-Z0-9 _\-]+)/i);
    const expiresMatch = t.match(/expire[s]?\s+(?:in\s+)?(\d+)\s*(day|week|month|hour)/);
    return { intent: "create_token", params: {
      name: nameMatch?.[1]?.trim() || "",
      expiresDays: expiresMatch ? String(
        parseInt(expiresMatch[1]) * (expiresMatch[2].startsWith("month") ? 30 : expiresMatch[2].startsWith("week") ? 7 : expiresMatch[2].startsWith("hour") ? 0 : 1)
      ) : "",
    }};
  }
  if (hasToken && /\b(revoke|delete|remove|invalidate)\b/.test(t)) {
    const nameMatch = msg.match(/(?:token|key|named?|called)\s+([a-zA-Z0-9 _\-]+)/i);
    return { intent: "revoke_token", params: { query: nameMatch?.[1]?.trim() || "" } };
  }
  if (hasToken) return { intent: "list_tokens", params: {} };

  if (has("audit", "activity log", "audit log", "recent actions", "action trail", "recent activity", "activity") ||
    (has("log", "logs") && !has("healing", "token")))
    return { intent: "list_audit_logs", params: {} };

  if (has("dashboard", "stats", "overview", "summary", "platform health") ||
    (hasWord("status") && !has("status check")) || has("health check"))
    return { intent: "dashboard_stats", params: {} };

  if (has("help") || has("what can you do") || has("capabilities") || has("commands") || has("features"))
    return { intent: "help", params: {} };

  if (/^(hi|hello|hey|hiya|howdy|good morning|good afternoon|good evening|sup|yo|greetings|ping|helo|heya)[\s!?.]*$/.test(t))
    return { intent: "greet", params: {} };

  // Conversational / knowledge layer — keeps the assistant interactive even
  // without an LLM. Runs last, after every action intent has been ruled out.
  const chat = conversationalFallback(t);
  if (chat) return { intent: "unknown", params: { llmReply: chat } };

  return { intent: "unknown", params: { original: msg } };
}

/**
 * Lightweight, rule-based conversational responder used when the LLM is
 * unavailable (no OPENAI_API_KEY) or as a backstop. Returns a friendly,
 * markdown answer for common small-talk and cloud/platform questions, or
 * null if nothing matches (so the caller shows the generic guidance).
 */
function conversationalFallback(t: string): string | null {
  const any = (...w: string[]) => w.some(x => t.includes(x));

  // ── Small talk ──────────────────────────────────────────────────────────
  if (/\b(hi|hello|hey|hiya|howdy|yo|sup|greetings)\b/.test(t) && t.length < 48)
    return "Hi there! I'm your **Expleo Cloud** assistant. I can answer questions about your cloud estate or take actions for you — try _\"show dashboard stats\"_, _\"list open incidents\"_, or ask me _\"what is FinOps?\"_";
  if (any("how are you", "how's it going", "hows it going", "how are u", "you doing", "how do you do"))
    return "Running smoothly and ready to help! What would you like to do — review incidents, check costs, or explore the platform?";
  if (any("thank", "thanks", "thx", "appreciate", "cheers"))
    return "You're welcome! Happy to help anytime.";
  if (any("who are you", "what are you", "your name", "who is this", "introduce yourself", "what do you do"))
    return "I'm the **Expleo Cloud AI Assistant** — a copilot for managing your AWS, Azure, and GCP estate from one place. I can explain cloud concepts and perform platform actions like creating budgets, scanning drift, or navigating pages. Type **help** to see everything.";
  if (any("bye", "goodbye", "see you", "see ya", "cya", "later"))
    return "Goodbye! I'll be right here whenever you need me.";
  if (t.length < 18 && any("good", "fine", "great", "awesome", "nice", "cool", "ok", "okay", "lol", "haha"))
    return "Glad to hear it! How can I help with your cloud platform today?";

  // ── Knowledge: cloud & platform concepts ───────────────────────────────
  if (any("finops"))
    return "**FinOps** brings financial accountability to cloud spend — uniting engineering, finance, and business teams to make data-driven cost decisions. On this platform, the **TCO & FinOps** page shows cost pillars, unit economics, optimisation levers, and 3-year projections. Just say _\"go to FinOps\"_.";
  if (any("tco", "total cost of ownership"))
    return "**TCO (Total Cost of Ownership)** is the full cost of running a workload — compute, storage, networking, licences, people, and overhead — not just the cloud bill. The **TCO & FinOps** page breaks this down per product with what-if scenarios. Say _\"open TCO\"_ to explore.";
  if (any("drift"))
    return "**Configuration drift** is when deployed infrastructure diverges from its intended/declared state. I can detect and remediate it — try _\"scan for drift\"_ or _\"show drift\"_.";
  if (any("self heal", "self-heal", "healing", "auto remediat"))
    return "**Self-healing** automatically remediates issues (e.g. restart a stopped instance, scale on high CPU) using rules you define. Try _\"list healing rules\"_ or _\"create a healing rule\"_.";
  if (any("compliance"))
    return "**Compliance** tracks how your resources measure against frameworks (CIS, SOC 2, tagging policies, etc.). Say _\"go to compliance\"_ to view your posture and tag coverage.";
  if (any("cost optim", "reduce cost", "save money", "lower bill", "cut cost", "optimi", "cheaper"))
    return "Cloud cost optimisation usually means right-sizing, removing idle resources, using savings plans / reserved capacity, and storage tiering. The **Optimisation** tab in TCO & FinOps scores levers by impact and effort. Say _\"open FinOps\"_ — or _\"create a budget alert\"_ to stay ahead of overspend.";
  if (any("kubernetes", "k8s"))
    return "**Kubernetes** is an open-source platform for orchestrating containerised workloads — scheduling, scaling, and self-healing pods across clusters. Say _\"go to Kubernetes\"_ to view your clusters here.";
  if (any("what is iam", "identity and access", "explain iam"))
    return "**IAM (Identity & Access Management)** governs who can access which cloud resources and what they can do. Say _\"go to IAM\"_ to review identities and permissions.";
  if (any("incident"))
    return "**Incidents** capture operational issues across your estate. I can list, create, update, or resolve them — try _\"show open incidents\"_ or _\"create a high severity incident\"_.";
  if (any("what is this", "what can this", "what does this platform", "what is expleo", "about this platform", "about expleo", "what is this tool", "what is the platform"))
    return "**Expleo Cloud** is a single control plane for multi-cloud operations — dashboards, incidents, drift, security, compliance, budgets/FinOps, self-healing, and more across AWS, Azure, and GCP. Type **help** to see everything I can do.";

  return null;
}

// ─── Multi-turn resolver ───────────────────────────────────────────────────────
// Merges a pending context with the user's reply to fill in missing fields
function resumePending(pending: PendingContext, userReply: string): ParsedIntent {
  const merged = { ...pending.params };
  const t = userReply.toLowerCase().trim();

  switch (pending.awaitingField) {
    case "title":
      merged.title = userReply.trim();
      break;
    case "severity": {
      const sev = t.match(/\b(critical|high|medium|low)\b/);
      merged.severity = sev?.[1] || (["critical","high","medium","low"].includes(t) ? t : "medium");
      break;
    }
    case "description":
      merged.description = userReply.trim();
      break;
    case "limitUsd": {
      const num = t.match(/\$?\s*(\d[\d,]*)/);
      merged.limitUsd = (num?.[1] || userReply.trim()).replace(/,/g, "");
      break;
    }
    case "provider": {
      const prov = t.match(/\b(aws|azure|gcp)\b/);
      merged.provider = prov?.[1] || t.trim();
      break;
    }
    case "name":
      merged.name = userReply.trim();
      break;
    case "condition": {
      const c = t.match(/\b(cpu.?high|instance.?stopped|status.?check|terminated|memory.?high|disk.?full|network)\b/);
      merged.condition = c?.[1]?.replace(/[\s.]/g, "_") || userReply.trim().replace(/[\s.]/g, "_");
      break;
    }
    case "action": {
      const a = t.match(/\b(start|reboot|restart|notify|scale|terminate|stop)\b/);
      merged.action = a?.[1] || userReply.trim();
      break;
    }
    case "region":
      merged.region = userReply.trim();
      break;
    case "expiresDays": {
      const d = t.match(/(\d+)/);
      merged.expiresDays = d?.[1] || "";
      if (t.includes("never") || t.includes("no")) merged.expiresDays = "0";
      break;
    }
    default:
      merged[pending.awaitingField] = userReply.trim();
  }
  return { intent: pending.intent, params: merged };
}

// ─── Missing-field checker ─────────────────────────────────────────────────────
function getMissingField(intent: Intent, params: Record<string, string>): PendingContext | null {
  switch (intent) {
    case "create_incident":
      if (!params.title || params.title.length < 3)
        return { intent, params, awaitingField: "title", prompt: "What should the incident be called? (e.g. _\"API gateway timeout\"_)" };
      if (!params.severity)
        return { intent, params, awaitingField: "severity", prompt: `Got it — **"${params.title}"**. What's the severity?\n- **critical** · **high** · **medium** · **low**` };
      return null;

    case "create_budget_alert":
      if (!params.name || params.name.length < 2)
        return { intent, params, awaitingField: "name", prompt: "What should this budget alert be called? (e.g. _\"AWS Production\"_)" };
      if (!params.limitUsd || isNaN(Number(params.limitUsd)))
        return { intent, params, awaitingField: "limitUsd", prompt: `Budget alert **"${params.name}"** — what's the spending limit? (e.g. _$5000_)` };
      if (!params.provider)
        return { intent, params, awaitingField: "provider", prompt: `Which cloud provider?\n- **aws** · **azure** · **gcp** · type _all_ for any` };
      return null;

    case "create_healing_rule":
      if (!params.name || params.name.length < 2)
        return { intent, params, awaitingField: "name", prompt: "What should this healing rule be called? (e.g. _\"Auto-restart on crash\"_)" };
      if (!params.condition)
        return { intent, params, awaitingField: "condition", prompt: `Rule **"${params.name}"** — what condition should trigger it?\n- \`cpu_high\` · \`instance_stopped\` · \`status_check_failed\` · \`memory_high\` · \`disk_full\`` };
      if (!params.action)
        return { intent, params, awaitingField: "action", prompt: `Condition **${params.condition}** — what action should it take?\n- \`start\` · \`reboot\` · \`restart\` · \`notify\` · \`scale\` · \`terminate\`` };
      return null;

    case "create_token":
      if (!params.name || params.name.length < 2)
        return { intent, params, awaitingField: "name", prompt: "What should this API token be called? (e.g. _\"CI/CD Pipeline\"_)" };
      if (params.expiresDays === "")
        return { intent, params, awaitingField: "expiresDays", prompt: `Token **"${params.name}"** — when should it expire?\n- Type a number of days (e.g. _30_), or _never_ for no expiry.` };
      return null;

    case "add_cloud_account":
      if (!params.provider)
        return { intent, params, awaitingField: "provider", prompt: "Which cloud provider?\n- **AWS** · **Azure** · **GCP**" };
      if (!params.name || params.name.length < 2)
        return { intent, params, awaitingField: "name", prompt: `What would you like to name this **${params.provider.toUpperCase()}** account? (e.g. _"Production AWS"_)` };
      return null;

    default:
      return null;
  }
}

// ─── Executor ─────────────────────────────────────────────────────────────────
async function executeIntent(
  parsed: ParsedIntent,
  userId: string,
  userName: string,
  userOrg: string,
  userRole: string
): Promise<{ text: string; data?: unknown; action?: string; pending?: PendingContext }> {

  // Check for missing required fields before executing
  const missing = getMissingField(parsed.intent, parsed.params);
  if (missing) {
    return { text: missing.prompt, action: "ask_user", pending: missing };
  }

  // ── Guardrails: queue high-risk intents for admin approval ────────────────
  const GUARDED_INTENTS: Partial<Record<Intent, string>> = {
    run_healing_scan:    "Trigger automated self-healing scan and remediation on live infrastructure",
    create_healing_rule: "Create auto-remediation rule: **{name}** — action: `{action}` when `{condition}`",
    delete_healing_rule: "Delete healing rule matching **\"{name}\"**",
    delete_budget_alert: "Delete budget alert matching **\"{name}\"**",
    change_user_role:    "Change role of **{email}** to **{role}**",
    delete_user:         "Permanently delete user account **{email}**",
  };
  if (parsed.intent in GUARDED_INTENTS && userRole !== "admin") {
    const template = GUARDED_INTENTS[parsed.intent as keyof typeof GUARDED_INTENTS] ?? parsed.intent;
    const description = template.replace(/\{(\w+)\}/g, (_, k) => parsed.params[k] ?? `<${k}>`);
    await prisma.infraApproval.create({
      data: {
        userId,
        requestedBy: userName,
        intent:      parsed.intent,
        params:      JSON.stringify(parsed.params),
        description,
      },
    });
    return {
      text: `🔒 **Approval required**\n\nYour request has been queued for admin review:\n> ${description}\n\nAn administrator will approve or reject this action. You can track it in **Approvals**.`,
      action: "navigate",
      data:   { page: "approvals" },
    };
  }
  // Admins executing guarded intents: log it and proceed
  if (parsed.intent in GUARDED_INTENTS && userRole === "admin") {
    const template = GUARDED_INTENTS[parsed.intent as keyof typeof GUARDED_INTENTS] ?? parsed.intent;
    const description = template.replace(/\{(\w+)\}/g, (_, k) => parsed.params[k] ?? `<${k}>`);
    await prisma.infraApproval.create({
      data: {
        userId,
        requestedBy: userName,
        intent:      parsed.intent,
        params:      JSON.stringify(parsed.params),
        description,
        status:      "approved",
        reviewedBy:  userName,
        reviewNote:  "Auto-approved: executed by admin",
      },
    });
  }

  switch (parsed.intent) {

    // ══ INCIDENTS ══════════════════════════════════════════════════════════════
    case "list_incidents": {
      const incidents = await prisma.incident.findMany({
        where: { userId }, orderBy: { createdAt: "desc" }, take: 15,
      });
      if (!incidents.length) return { text: "No incidents on record. Your platform is clean ✅", data: [] };
      const open = incidents.filter((i: { status: string }) => i.status !== "resolved").length;
      const critical = incidents.filter((i: { severity: string }) => i.severity === "critical").length;
      return {
        text: `Found **${incidents.length}** incident(s) — **${open} open**, **${critical} critical**.`,
        data: incidents.map((i: { id: string; title: string; severity: string; status: string; createdAt: Date }) => ({
          id: i.id, title: i.title, severity: i.severity, status: i.status, createdAt: i.createdAt,
        })),
        action: "incidents_table",
      };
    }

    case "create_incident": {
      const { title, severity, description } = parsed.params;
      const timeline = JSON.stringify([{ ts: new Date().toISOString(), msg: "Opened via AI chat", by: userName }]);
      const incident = await prisma.incident.create({
        data: { userId, title, severity, description, timeline },
      });
      return {
        text: `✅ Incident **"${incident.title}"** created with **${incident.severity}** severity.\nID: \`${incident.id}\``,
        data: { id: incident.id, title: incident.title, severity: incident.severity, status: incident.status },
        action: "incident_created",
      };
    }

    case "update_incident": {
      const query = parsed.params.query ?? "";
      const allOpen = await prisma.incident.findMany({
        where: { userId, status: { not: "resolved" } }, orderBy: { createdAt: "desc" },
      });
      if (!allOpen.length) return { text: "No open incidents to update." };
      const target = query
        ? (allOpen.find((i: { title: string }) => i.title.toLowerCase().includes(query.toLowerCase())) ?? allOpen[0])
        : allOpen[0];
      const updateData: Record<string, string> = {};
      if (parsed.params.severity) updateData.severity = parsed.params.severity;
      if (parsed.params.status) updateData.status = parsed.params.status;
      const updated = await prisma.incident.update({ where: { id: (target as { id: string }).id }, data: updateData });
      return {
        text: `✅ Updated incident **"${updated.title}"**${parsed.params.severity ? ` — severity set to **${updated.severity}**` : ""}${parsed.params.status ? ` — status set to **${updated.status}**` : ""}.`,
        data: { id: updated.id, title: updated.title, severity: updated.severity, status: updated.status },
        action: "incident_created",
      };
    }

    case "resolve_incident": {
      const query = parsed.params.query ?? "";
      const allOpen = await prisma.incident.findMany({
        where: { userId, status: { not: "resolved" } }, orderBy: { createdAt: "desc" },
      });
      if (!allOpen.length) return { text: "✅ No open incidents to resolve — everything is clean." };
      const target = query
        ? (allOpen.find((i: { title: string }) => i.title.toLowerCase().includes(query.toLowerCase())) ?? allOpen[0])
        : allOpen[0];
      await prisma.incident.update({ where: { id: (target as { id: string }).id }, data: { status: "resolved", resolvedAt: new Date() } });
      return { text: `✅ Resolved incident **"${(target as { title: string }).title}"**.\nThe incident has been closed and timestamped.`, action: "incident_resolved" };
    }

    case "delete_incident": {
      const query = parsed.params.query ?? "";
      const allIncidents = await prisma.incident.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (!allIncidents.length) return { text: "No incidents to delete." };
      const target = query
        ? (allIncidents.find((i: { title: string }) => i.title.toLowerCase().includes(query.toLowerCase())) ?? allIncidents[0])
        : allIncidents[0];
      await prisma.incident.delete({ where: { id: (target as { id: string }).id } });
      return { text: `🗑️ Deleted incident **"${(target as { title: string }).title}"**.` };
    }

    // ══ DRIFT ══════════════════════════════════════════════════════════════════
    case "list_drift": {
      const records = await prisma.driftRecord.findMany({
        where: { userId, status: "drifted" }, orderBy: { detectedAt: "desc" }, take: 15,
      });
      if (!records.length) return { text: "✅ No active config drifts detected. Your infrastructure is in sync.", data: [] };
      return {
        text: `Found **${records.length}** active drift record(s).`,
        data: records.map((r: { id: string; resourceId: string; resourceType: string; resourceName: string; status: string; detectedAt: Date }) => ({
          id: r.id, resource: r.resourceName, type: r.resourceType, status: r.status, detected: r.detectedAt,
        })),
        action: "drift_table",
      };
    }

    case "log_drift": {
      const { resourceName, resourceType } = parsed.params;
      const accounts = await prisma.cloudAccount.findMany({ where: { userId }, take: 1 });
      if (!accounts.length) return { text: "No cloud accounts found. Connect one first via **Cloud Integrations**." };
      const record = await prisma.driftRecord.create({
        data: {
          userId,
          accountId: accounts[0].id,
          resourceId: `manual-${Date.now()}`,
          resourceType: resourceType || "EC2",
          resourceName: resourceName || "Unknown Resource",
          status: "drifted",
          expected: "{}",
          actual: "{}",
          driftFields: '["manual"]',
        },
      });
      return {
        text: `✅ Drift record logged for **${record.resourceName}** (${record.resourceType}).\nID: \`${record.id}\``,
        data: { id: record.id, resource: record.resourceName, type: record.resourceType, status: record.status },
        action: "drift_table",
      };
    }

    case "scan_drift": {
      const accounts = await prisma.cloudAccount.findMany({ where: { userId }, take: 1 });
      if (!accounts.length) return { text: "No cloud accounts connected. Add an account via Cloud Integrations first." };
      return {
        text: `🔍 Drift scan triggered for **${accounts[0].name}**.\n\nHead to **Drift Detection** to view live results.`,
        action: "navigate", data: { page: "drift" },
      };
    }

    case "resolve_drift": {
      const latest = await prisma.driftRecord.findFirst({ where: { userId, status: "drifted" }, orderBy: { detectedAt: "desc" } });
      if (!latest) return { text: "✅ No active drifts to resolve." };
      await prisma.driftRecord.update({ where: { id: latest.id }, data: { status: "resolved", resolvedAt: new Date() } });
      return { text: `✅ Resolved drift on **${latest.resourceName}** (${latest.resourceType}).` };
    }

    case "resolve_all_drift": {
      const count = await prisma.driftRecord.updateMany({
        where: { userId, status: "drifted" },
        data: { status: "resolved", resolvedAt: new Date() },
      });
      return { text: `✅ Resolved **${count.count}** drift record(s). Your infrastructure is now fully in sync.` };
    }

    // ══ BUDGET ALERTS ══════════════════════════════════════════════════════════
    case "list_budget_alerts": {
      const budgets = await prisma.budgetAlert.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (!budgets.length) return { text: "No budget alerts configured yet.", data: [] };
      const triggered = budgets.filter((b: { triggered: boolean }) => b.triggered).length;
      return {
        text: `Found **${budgets.length}** budget alert(s) — **${triggered} triggered**.`,
        data: budgets.map((b: { id: string; name: string; provider: string; limitUsd: number; currentUsd: number; triggered: boolean }) => ({
          id: b.id, name: b.name, provider: b.provider,
          limit: `$${b.limitUsd.toLocaleString()}`, current: `$${b.currentUsd.toLocaleString()}`,
          status: b.triggered ? "triggered" : "ok",
        })),
        action: "budget_table",
      };
    }

    case "create_budget_alert": {
      const { name, limitUsd, provider, period, alertAt } = parsed.params;
      const budget = await prisma.budgetAlert.create({
        data: {
          userId,
          name,
          limitUsd: parseFloat(limitUsd),
          provider: provider === "all" || !provider ? "all" : provider,
          period: period || "monthly",
          alertAt: parseFloat(alertAt || "80"),
        },
      });
      return {
        text: `✅ Budget alert **"${budget.name}"** created.\nLimit: **$${budget.limitUsd.toLocaleString()}** · Provider: **${budget.provider}** · Period: **${budget.period}** · Alert at: **${budget.alertAt}%**`,
        data: { id: budget.id, name: budget.name, limit: `$${budget.limitUsd}`, provider: budget.provider, status: "ok" },
        action: "budget_created",
      };
    }

    case "delete_budget_alert": {
      const query = parsed.params.query ?? parsed.params.name ?? "";
      const allBudgets = await prisma.budgetAlert.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (!allBudgets.length) return { text: "No budget alerts to delete." };
      const target = query
        ? (allBudgets.find((b: { name: string }) => b.name.toLowerCase().includes(query.toLowerCase())) ?? allBudgets[0])
        : allBudgets[0];
      await prisma.budgetAlert.delete({ where: { id: (target as { id: string }).id } });
      return { text: `🗑️ Deleted budget alert **"${(target as { name: string }).name}"**.` };
    }

    // ══ HEALING RULES ══════════════════════════════════════════════════════════
    case "list_healing_rules": {
      const rules = await prisma.healingRule.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (!rules.length) return { text: "No self-healing rules configured yet.", data: [] };
      const active = rules.filter((r: { status: string }) => r.status === "active").length;
      return {
        text: `Found **${rules.length}** healing rule(s) — **${active} active**.`,
        data: rules.map((r: { name: string; condition: string; action: string; status: string; triggeredCount: number }) => ({
          name: r.name, condition: r.condition, action: r.action, status: r.status, triggered: r.triggeredCount,
        })),
        action: "rules_table",
      };
    }

    case "create_healing_rule": {
      const { name, condition, action: ruleAction, threshold, cooldown } = parsed.params;
      const conditionMap: Record<string, string> = {
        "cpu_high": "cpu_high", "cpu high": "cpu_high",
        "instance_stopped": "instance_stopped", "instance stopped": "instance_stopped",
        "status_check": "status_check_failed", "status check": "status_check_failed",
        "terminated": "instance_terminated", "memory_high": "memory_high",
        "disk_full": "disk_full", "network": "network_issue",
      };
      const rule = await prisma.healingRule.create({
        data: {
          userId, name,
          condition: conditionMap[condition] || condition || "instance_stopped",
          action: ruleAction || "start",
          threshold: parseFloat(threshold || "85"),
          cooldownMins: parseInt(cooldown || "10"),
          status: "active",
        },
      });
      return {
        text: `✅ Healing rule **"${rule.name}"** created and **active**.\nCondition: \`${rule.condition}\` → Action: \`${rule.action}\` · Threshold: **${rule.threshold}%** · Cooldown: **${rule.cooldownMins}min**`,
        data: { name: rule.name, condition: rule.condition, action: rule.action, status: rule.status, triggered: 0 },
        action: "rules_table",
      };
    }

    case "toggle_healing_rule": {
      const rules = await prisma.healingRule.findMany({ where: { userId } });
      if (!rules.length) return { text: "No healing rules found." };
      const target = parsed.params.query
        ? rules.find((r: { name: string }) => r.name.toLowerCase().includes(parsed.params.query.toLowerCase())) || rules[0]
        : rules[0];
      const newStatus = (target as { status: string }).status === "active" ? "paused" : "active";
      await prisma.healingRule.update({ where: { id: (target as { id: string }).id }, data: { status: newStatus } });
      return { text: `✅ Healing rule **"${(target as { name: string }).name}"** is now **${newStatus}**.` };
    }

    case "delete_healing_rule": {
      const query = parsed.params.query ?? parsed.params.name ?? "";
      const allRules = await prisma.healingRule.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (!allRules.length) return { text: "No healing rules to delete." };
      const target = query
        ? (allRules.find((r: { name: string }) => r.name.toLowerCase().includes(query.toLowerCase())) ?? allRules[0])
        : allRules[0];
      await prisma.healingRule.delete({ where: { id: (target as { id: string }).id } });
      return { text: `🗑️ Deleted healing rule **"${(target as { name: string }).name}"**.` };
    }

    case "run_healing_scan": {
      const accounts = await prisma.cloudAccount.findMany({ where: { userId, provider: "aws" }, take: 1 });
      if (!accounts.length) return { text: "No AWS account found. Connect one via Cloud Integrations to run a healing scan." };
      return {
        text: `⚡ Healing scan queued for **${accounts[0].name}**.\n\nNavigating to Self-Healing page to view live remediation results.`,
        action: "navigate", data: { page: "selfhealing" },
      };
    }

    // ══ USERS ══════════════════════════════════════════════════════════════════
    case "list_users": {
      if (userRole !== "admin") return { text: "⛔ Only admins can list users." };
      const users = await prisma.user.findMany({
        where: { org: userOrg },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
        orderBy: { createdAt: "asc" }, take: 20,
      });
      return {
        text: `Found **${users.length}** user(s) in the platform.`,
        data: users.map((u: { id: string; name: string | null; email: string; role: string; createdAt: Date }) => ({
          name: u.name ?? "—", email: u.email, role: u.role,
          joined: new Date(u.createdAt).toLocaleDateString(),
        })),
        action: "users_table",
      };
    }

    case "change_user_role": {
      if (userRole !== "admin") return { text: "⛔ Only admins can change user roles." };
      const { email } = parsed.params;
      // Normalise the legacy "operator" alias to the canonical "developer" role
      const role = parsed.params.role === "operator" ? "developer" : parsed.params.role;
      if (!email) return { text: "Please specify the user's email. Example: _\"set admin@company.com to viewer\"_" };
      if (!["admin", "developer", "viewer"].includes(role)) return { text: "Valid roles are: **admin**, **developer**, **viewer**." };
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return { text: `No user found with email **${email}**.` };
      if (user.id === userId) return { text: "You cannot change your own role." };
      if (user.org !== userOrg) return { text: `No user found with email **${email}**.` };
      await prisma.user.update({ where: { id: user.id }, data: { role } });
      return { text: `✅ **${user.name ?? user.email}**'s role changed to **${role}**.` };
    }

    case "delete_user": {
      if (userRole !== "admin") return { text: "⛔ Only admins can delete users." };
      const { email } = parsed.params;
      if (!email) return { text: "Please specify the user's email to delete. Example: _\"delete user john@company.com\"_" };
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return { text: `No user found with email **${email}**.` };
      if (user.id === userId) return { text: "⚠️ You cannot delete your own account." };
      if (user.org !== userOrg) return { text: `No user found with email **${email}**.` };
      await prisma.user.delete({ where: { id: user.id } });
      return { text: `🗑️ User **${user.name ?? user.email}** has been removed from the platform.` };
    }

    // ══ CLOUD ACCOUNTS ══════════════════════════════════════════════════════════
    case "list_accounts": {
      const accounts = await prisma.cloudAccount.findMany({ where: { userId } });
      if (!accounts.length) return { text: "No cloud accounts connected yet.\n\nGo to **Cloud Integrations** to add your first AWS, Azure, or GCP account." };
      const connected = accounts.filter((a: { status: string }) => a.status === "connected").length;
      return {
        text: `**${accounts.length}** cloud account(s) — **${connected} connected**.`,
        data: accounts.map((a: { id: string; name: string; provider: string; status: string; region: string }) => ({
          name: a.name, provider: a.provider.toUpperCase(), status: a.status, region: a.region || "—",
        })),
        action: "accounts_table",
      };
    }

    case "add_cloud_account": {
      const { provider, name } = parsed.params;
      // Cloud accounts require real credentials — navigate to the integrations UI
      return {
        text: `To connect a new **${provider.toUpperCase()}** account named **"${name}"**, you need to enter your cloud credentials securely.\n\nI'll take you to Cloud Integrations where you can add them safely.`,
        action: "navigate", data: { page: "clouds" },
      };
    }

    case "sync_account": {
      const accounts = await prisma.cloudAccount.findMany({ where: { userId }, take: 1 });
      if (!accounts.length) return { text: "No cloud accounts to sync. Add one via Cloud Integrations first." };
      return {
        text: `🔄 Sync triggered for **${accounts[0].name}**.\n\nNavigating to Cloud Integrations to view live sync status.`,
        action: "navigate", data: { page: "clouds" },
      };
    }

    // ══ AUDIT LOGS ══════════════════════════════════════════════════════════════
    case "list_audit_logs": {
      const logs = await prisma.auditLog.findMany({
        where: { userId }, orderBy: { createdAt: "desc" }, take: 15,
      });
      if (!logs.length) return { text: "No audit log entries found." };
      return {
        text: `Last **${logs.length}** audit event(s):`,
        data: logs.map((l: { action: string; resourceType: string; outcome: string; ipAddress: string; createdAt: Date }) => ({
          action: l.action, resource: l.resourceType, outcome: l.outcome,
          ip: l.ipAddress, time: l.createdAt,
        })),
        action: "audit_table",
      };
    }

    case "search_audit_logs": {
      const { query, limit } = parsed.params;
      const maxResults = parseInt(limit ?? "10");
      const allLogs = await prisma.auditLog.findMany({
        where: { userId }, orderBy: { createdAt: "desc" }, take: 200,
      });
      if (!allLogs.length) return { text: "No audit logs found." };

      // Semantic search: embed query, score against stored embeddings
      const queryVec = await embed(query);
      type LogRow = { id: string; action: string; resourceType: string; resourceId: string; outcome: string; ipAddress: string; createdAt: Date; metadata: string };
      let scored: { log: LogRow; score: number }[];

      if (queryVec) {
        scored = allLogs.map((l: LogRow) => {
          let logVec: number[] | null = null;
          try {
            const meta = JSON.parse(l.metadata || "{}") as { embedding?: number[] };
            if (meta.embedding?.length) logVec = meta.embedding;
          } catch { /* ignore */ }
          const score = logVec ? cosineSimilarity(queryVec, logVec) : 0;
          return { log: l, score };
        });
        scored.sort((a, b) => b.score - a.score);
      } else {
        // Keyword fallback when embeddings unavailable
        const q = query.toLowerCase();
        scored = allLogs.map((l: LogRow) => ({
          log: l,
          score: [l.action, l.resourceType, l.resourceId, l.outcome].some(f => f.toLowerCase().includes(q)) ? 1 : 0,
        }));
        scored = scored.filter(s => s.score > 0);
      }

      const top = scored.slice(0, maxResults).map(s => ({
        action: s.log.action, resource: s.log.resourceType,
        outcome: s.log.outcome, ip: s.log.ipAddress, time: s.log.createdAt,
      }));

      if (!top.length) return { text: `No audit logs matched **"${query}"**.` };
      return {
        text: `Found **${top.length}** audit event(s) matching _"${query}"_:`,
        data: top, action: "audit_table",
      };
    }

    // ══ API TOKENS ══════════════════════════════════════════════════════════════
    case "list_tokens": {
      const tokens = await prisma.apiToken.findMany({
        where: { userId }, orderBy: { createdAt: "desc" },
        select: { id: true, name: true, createdAt: true, lastUsed: true, expiresAt: true },
      });
      if (!tokens.length) return { text: "No API tokens found. Ask me to **create a token** to generate one." };
      return {
        text: `Found **${tokens.length}** API token(s).`,
        data: tokens.map((t: { id: string; name: string; createdAt: Date; lastUsed: Date | null; expiresAt: Date | null }) => ({
          name: t.name,
          created: new Date(t.createdAt).toLocaleDateString(),
          lastUsed: t.lastUsed ? new Date(t.lastUsed).toLocaleDateString() : "Never",
          expires: t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : "Never",
        })),
        action: "tokens_table",
      };
    }

    case "create_token": {
      const { name, expiresDays } = parsed.params;
      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = expiresDays && parseInt(expiresDays) > 0
        ? new Date(Date.now() + parseInt(expiresDays) * 86_400_000)
        : null;
      const token = await prisma.apiToken.create({
        data: { userId, name, tokenHash, expiresAt },
      });
      return {
        text: `✅ API token **"${token.name}"** created.\n\n\`\`\`\n${rawToken}\n\`\`\`\n\n⚠️ **Copy this now** — it will not be shown again.\n${expiresAt ? `Expires: **${expiresAt.toLocaleDateString()}**` : "No expiry set."}`,
        data: { name: token.name, created: new Date(token.createdAt).toLocaleDateString(), lastUsed: "Never", expires: expiresAt ? expiresAt.toLocaleDateString() : "Never" },
        action: "tokens_table",
      };
    }

    case "revoke_token": {
      const { query } = parsed.params;
      const tokens = await prisma.apiToken.findMany({ where: { userId } });
      if (!tokens.length) return { text: "No API tokens to revoke." };
      const target = query
        ? tokens.find((t: { name: string }) => t.name.toLowerCase().includes(query.toLowerCase())) || tokens[0]
        : tokens[0];
      await prisma.apiToken.delete({ where: { id: (target as { id: string }).id } });
      return { text: `🗑️ API token **"${(target as { name: string }).name}"** has been revoked.` };
    }

    // ══ DASHBOARD STATS ══════════════════════════════════════════════════════════
    case "dashboard_stats": {
      const [accounts, incidents, drifts, budgets, healingRules] = await Promise.all([
        prisma.cloudAccount.findMany({ where: { userId } }),
        prisma.incident.findMany({ where: { userId, status: { not: "resolved" } } }),
        prisma.driftRecord.findMany({ where: { userId, status: "drifted" } }),
        prisma.budgetAlert.findMany({ where: { userId, triggered: true } }),
        prisma.healingRule.findMany({ where: { userId, status: "active" } }),
      ]);
      return {
        text: `Here's your platform health overview:`,
        data: {
          connectedAccounts: accounts.filter((a: { status: string }) => a.status === "connected").length,
          totalAccounts: accounts.length,
          openIncidents: incidents.length,
          criticalIncidents: incidents.filter((i: { severity: string }) => i.severity === "critical").length,
          activeDrifts: drifts.length,
          triggeredBudgets: budgets.length,
          activeHealingRules: healingRules.length,
        },
        action: "stats_card",
      };
    }

    // ══ RUN AGENT ═════════════════════════════════════════════════════════════════
    case "run_agent": {
      const agentGoal = parsed.params.goal || parsed.params.original || "Perform a full platform health check";
      return {
        text: `🤖 Starting autonomous agent with goal:\n\n_"${agentGoal}"_\n\nNavigating to the **AI Agent** page where you can watch it execute step-by-step.`,
        action: "navigate",
        data:   { page: "agent", goal: agentGoal },
      };
    }

    // ══ NAVIGATION ══════════════════════════════════════════════════════════════
    case "navigate":
      return {
        text: `Navigating to **${parsed.params.page}**…`,
        action: "navigate", data: { page: parsed.params.page },
      };

    // ══ CONTINUE (multi-turn follow-up) ═════════════════════════════════════════
    case "continue":
      return { text: "Sure — what would you like to do?" };

    // ══ GREET ════════════════════════════════════════════════════════════════════
    case "greet":
      return {
        text: `Hello **${userName}**! 👋 I'm your Expleo AI Operations Assistant.\n\nI can create, manage, and monitor everything on your platform — just describe what you need naturally.\n\n**Quick examples:**\n- _"create a critical incident for API gateway timeout"_\n- _"set up a $5000 monthly budget alert for AWS"_\n- _"create an auto-restart healing rule for cpu_high"_\n- _"generate an API token for CI/CD that expires in 30 days"_\n- _"connect a new AWS account called Production"_\n\nType **help** to see every capability.`,
        action: "help",
      };

    // ══ HELP ════════════════════════════════════════════════════════════════════
    case "help":
      return {
        text:
          `Here's everything I can do — just describe it naturally:\n\n` +

          `**🚨 Incidents**\n` +
          `_"show open incidents"_ · _"create critical incident for API timeout"_ · _"create high incident for DB failure"_ · ` +
          `_"resolve incident"_ · _"update incident to critical"_ · _"mark incident as investigating"_ · ` +
          `_"mark incident as mitigated"_ · _"delete incident"_\n\n` +

          `**🔍 Drift Detection**\n` +
          `_"list drift records"_ · _"scan drift"_ · _"resolve drift"_ · _"resolve all drift"_ · ` +
          `_"log drift for instance i-0abc123 EC2"_\n\n` +

          `**💰 Budget Alerts**\n` +
          `_"show budget alerts"_ · _"create budget alert for AWS $5000 monthly"_ · ` +
          `_"create Azure budget $3000 alert at 75%"_ · _"create GCP budget $2000"_ · _"delete budget alert"_\n\n` +

          `**⚡ Self-Healing Rules**\n` +
          `_"list healing rules"_ · _"create healing rule for cpu_high action reboot"_ · ` +
          `_"create rule for instance_stopped action start"_ · _"create rule for status_check_failed action notify"_ · ` +
          `_"create rule for memory_high action scale"_ · _"toggle healing rule"_ · ` +
          `_"delete healing rule"_ · _"run healing scan"_\n\n` +

          `**🔑 API Tokens**\n` +
          `_"list tokens"_ · _"create token for CI/CD expires in 30 days"_ · ` +
          `_"create token named Monitoring expires in 90 days"_ · _"create token named Admin Key never expires"_ · ` +
          `_"revoke token CI/CD"_\n\n` +

          `**☁️ Cloud Accounts**\n` +
          `_"list cloud accounts"_ · _"connect new AWS account called Production"_ · ` +
          `_"connect new Azure account"_ · _"connect new GCP account"_ · _"sync account"_\n\n` +

          `**👥 Users & IAM**\n` +
          `_"list users"_ · _"set user@company.com to admin"_ · _"set user@company.com to developer"_ · ` +
          `_"set user@company.com to viewer"_ · _"delete user user@company.com"_\n\n` +

          `**📋 Audit Logs**\n` +
          `_"audit logs"_ · _"recent activity"_ · _"go to audit"_ · _"go to logs"_\n\n` +

          `**📊 Stats & Dashboard**\n` +
          `_"dashboard stats"_ · _"platform overview"_ · _"platform health"_\n\n` +

          `**🗺️ Navigate to any page**\n` +
          `_"go to security"_ · _"go to compliance"_ · _"go to monitoring"_ · _"go to billing"_ · ` +
          `_"go to infra"_ · _"go to cicd"_ · _"go to alerts"_ · _"go to resources"_ · ` +
          `_"go to cloud"_ · _"go to users"_ · _"go to iam"_ · _"go to settings"_ · ` +
          `_"go to drift"_ · _"go to incidents"_ · _"go to self-healing"_ · _"go to dashboard"_ · ` +
          `_"go to approvals"_ · _"go to kubernetes"_ · _"go to serverless"_ · _"go to inventory"_\n\n` +

          `If I'm missing any info, I'll ask one question at a time — no forms needed.`,
        action: "help",
      };

    default: {
      // If the LLM returned a conversational reply (not a tool call), surface it directly
      const llmReply = parsed.params?.llmReply;
      if (llmReply) return { text: llmReply };
      return {
        text: `I didn't quite catch that. Try:\n- _"show open incidents"_\n- _"dashboard stats"_\n- _"create budget alert for $2000"_\n- _"go to security"_\n\nType **help** to see everything I can do.`,
      };
    }
  }
}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized — valid session required" }, { status: 401 });
    const userId = (session.user as { id: string }).id;

    const messages = await prisma.chatMessage.findMany({
      where: { userId }, orderBy: { createdAt: "asc" }, take: 100,
    });

    return NextResponse.json({
      ok: true,
      messages: messages.map((m: { id: string; role: string; content: string; data: string; createdAt: Date }) => ({
        id: m.id, role: m.role, content: m.content,
        data: JSON.parse(m.data || "{}"),
        createdAt: m.createdAt,
      })),
    });
  } catch (e) {
    console.error("[GET /api/chat]", e);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized — valid session required" }, { status: 401 });
    const userId   = (session.user as { id: string; role?: string; org?: string }).id;
    const userName = session.user.name ?? "user";
    const userOrg  = (session.user as { org?: string }).org  ?? "";
    const userRole = (session.user as { role?: string }).role ?? "viewer";

    // Guard: stale JWT after DB reset — user row no longer exists
    const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!dbUser) {
      return NextResponse.json({ ok: false, error: "Session expired — please sign in again", code: "USER_NOT_FOUND" }, { status: 401 });
    }

    let message: string;
    try {
      const body = await req.json();
      message = body?.message;
    } catch (_e) {
      return NextResponse.json({ ok: false, error: "Invalid request body" }, { status: 400 });
    }
    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ ok: false, error: "Message is required" }, { status: 400 });
    }

    await prisma.chatMessage.create({
      data: { userId, role: "user", content: message.trim() },
    });

    // ── Check for pending multi-turn context ──────────────────────────────────
    const lastAssistant = await prisma.chatMessage.findFirst({
      where: { userId, role: "assistant" },
      orderBy: { createdAt: "desc" },
    });

    // Build recent conversation history for LLM context (last 8 turns)
    const recentMsgs = await prisma.chatMessage.findMany({
      where: { userId }, orderBy: { createdAt: "desc" }, take: 8,
      select: { role: true, content: true },
    });
    const history = recentMsgs.reverse().map((m: { role: string; content: string }) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    let parsed: ParsedIntent;
    if (lastAssistant) {
      let lastData: { data?: unknown; action?: string; pending?: PendingContext } = {};
      try { lastData = JSON.parse(lastAssistant.data || "{}"); } catch { /* ignore */ }
      if (lastData.pending && lastData.action === "ask_user") {
        parsed = resumePending(lastData.pending, message.trim());
      } else {
        parsed = await resolveIntent(message.trim(), history);
      }
    } else {
      parsed = await resolveIntent(message.trim(), history);
    }

    const result = await executeIntent(parsed, userId, userName, userOrg, userRole);

    const assistantMsg = await prisma.chatMessage.create({
      data: {
        userId, role: "assistant", content: result.text,
        data: JSON.stringify({
          data: result.data ?? null,
          action: result.action ?? null,
          pending: result.pending ?? null,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      reply: {
        id: assistantMsg.id, role: "assistant",
        content: result.text,
        data: result.data ?? null,
        action: result.action ?? null,
        createdAt: assistantMsg.createdAt,
      },
    });
  } catch (e) {
    console.error("[POST /api/chat]", e);
    return NextResponse.json({ ok: false, error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const userId = (session.user as { id: string }).id;
    await prisma.chatMessage.deleteMany({ where: { userId } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[DELETE /api/chat]", e);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}
