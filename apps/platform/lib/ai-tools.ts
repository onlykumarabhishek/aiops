/**
 * lib/ai-tools.ts
 * OpenAI function-calling tool definitions for every supported chat intent.
 * The LLM selects a tool; executeIntent() in /api/chat/route.ts runs the logic.
 */

import type OpenAI from "openai";

export type ToolName =
  | "list_incidents"   | "create_incident"   | "update_incident"
  | "resolve_incident" | "delete_incident"
  | "list_drift"       | "scan_drift"         | "resolve_drift"
  | "resolve_all_drift"| "log_drift"
  | "list_budget_alerts"| "create_budget_alert"| "delete_budget_alert"
  | "list_healing_rules"| "create_healing_rule"| "toggle_healing_rule"
  | "delete_healing_rule"| "run_healing_scan"
  | "list_users"       | "change_user_role"   | "delete_user"
  | "list_accounts"    | "sync_account"       | "add_cloud_account"
  | "list_audit_logs"  | "search_audit_logs"
  | "list_tokens"      | "create_token"       | "revoke_token"
  | "dashboard_stats"  | "navigate"           | "run_agent" | "help";

export const AI_TOOLS: OpenAI.Chat.ChatCompletionTool[] = [

  // ── Incidents ──────────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_incidents",
      description: "List open and recent incidents on the platform.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_incident",
      description: "Create a new incident. Ask the user for any missing fields.",
      parameters: {
        type: "object",
        properties: {
          title:       { type: "string", description: "Short descriptive title" },
          severity:    { type: "string", enum: ["critical","high","medium","low"] },
          description: { type: "string", description: "Detailed description (optional)" },
        },
        required: ["title", "severity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_incident",
      description: "Update severity or status of the most recent matching open incident.",
      parameters: {
        type: "object",
        properties: {
          query:    { type: "string", description: "Partial incident title to match" },
          severity: { type: "string", enum: ["critical","high","medium","low"] },
          status:   { type: "string", enum: ["open","investigating","mitigated","resolved"] },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resolve_incident",
      description: "Mark an incident as resolved.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial incident title (optional)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_incident",
      description: "Permanently delete an incident record.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial incident title (optional)" },
        },
        required: [],
      },
    },
  },

  // ── Drift Detection ────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_drift",
      description: "List active configuration drift records.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "scan_drift",
      description: "Trigger a new drift detection scan on connected cloud accounts.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "resolve_drift",
      description: "Mark the most recent matching drift record as resolved.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial resource name (optional)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resolve_all_drift",
      description: "Resolve all active drift records in bulk.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "log_drift",
      description: "Manually log a drift record for a specific resource.",
      parameters: {
        type: "object",
        properties: {
          resourceName: { type: "string" },
          resourceType: { type: "string", description: "E.g. EC2, S3, RDS" },
        },
        required: ["resourceName"],
      },
    },
  },

  // ── Budget Alerts ──────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_budget_alerts",
      description: "List all configured budget alerts.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_budget_alert",
      description: "Create a cloud spending budget alert.",
      parameters: {
        type: "object",
        properties: {
          name:     { type: "string" },
          limitUsd: { type: "string", description: "Numeric USD limit, e.g. '5000'" },
          provider: { type: "string", enum: ["aws","azure","gcp","all"] },
          period:   { type: "string", enum: ["monthly","quarterly","yearly"] },
          alertAt:  { type: "string", description: "Alert threshold percentage, e.g. '80'" },
        },
        required: ["name", "limitUsd", "provider"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_budget_alert",
      description: "Delete a budget alert by name.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial alert name" },
        },
        required: [],
      },
    },
  },

  // ── Self-Healing Rules ─────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_healing_rules",
      description: "List all configured self-healing rules.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_healing_rule",
      description: "Create an automated self-healing rule.",
      parameters: {
        type: "object",
        properties: {
          name:      { type: "string" },
          condition: { type: "string", enum: ["cpu_high","instance_stopped","status_check_failed","instance_terminated","memory_high","disk_full"] },
          action:    { type: "string", enum: ["start","reboot","restart","notify","scale","terminate"] },
          threshold: { type: "string", description: "Numeric threshold percentage (default 85)" },
          cooldown:  { type: "string", description: "Cooldown in minutes (default 10)" },
        },
        required: ["name", "condition", "action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "toggle_healing_rule",
      description: "Pause or resume a self-healing rule by name.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial rule name" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_healing_rule",
      description: "Delete a self-healing rule.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial rule name" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_healing_scan",
      description: "Trigger an immediate self-healing evaluation scan.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },

  // ── Users & IAM ────────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_users",
      description: "List all users in the organisation (admin only).",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "change_user_role",
      description: "Change a user's platform role (admin only).",
      parameters: {
        type: "object",
        properties: {
          email: { type: "string" },
          role:  { type: "string", enum: ["admin","developer","viewer"] },
        },
        required: ["email", "role"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_user",
      description: "Remove a user from the platform (admin only).",
      parameters: {
        type: "object",
        properties: {
          email: { type: "string" },
        },
        required: ["email"],
      },
    },
  },

  // ── Cloud Accounts ─────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_accounts",
      description: "List connected cloud accounts (AWS, Azure, GCP).",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "sync_account",
      description: "Trigger a live data sync for connected cloud accounts.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "add_cloud_account",
      description: "Guide the user to connect a new cloud account.",
      parameters: {
        type: "object",
        properties: {
          provider: { type: "string", enum: ["aws","azure","gcp"] },
          name:     { type: "string" },
        },
        required: ["provider", "name"],
      },
    },
  },

  // ── Audit Logs ────────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_audit_logs",
      description: "Return the most recent audit log entries.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "search_audit_logs",
      description: "Semantic natural-language search over the audit trail. Use this when the user asks about specific activities, events, or patterns in the logs.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Natural language search query" },
          limit: { type: "number", description: "Max results to return (default 10)" },
        },
        required: ["query"],
      },
    },
  },

  // ── API Tokens ────────────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "list_tokens",
      description: "List all API tokens for the current user.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_token",
      description: "Generate a new API token.",
      parameters: {
        type: "object",
        properties: {
          name:        { type: "string" },
          expiresDays: { type: "string", description: "Number of days until expiry; '0' for no expiry" },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "revoke_token",
      description: "Revoke / delete an API token by name.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Partial token name" },
        },
        required: [],
      },
    },
  },

  // ── Stats & Navigation ────────────────────────────────────────────────────
  {
    type: "function",
    function: {
      name: "dashboard_stats",
      description: "Retrieve overall platform health metrics and stats summary.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "navigate",
      description: "Navigate the user to a specific page in the platform.",
      parameters: {
        type: "object",
        properties: {
          page: {
            type: "string",
            enum: [
              "dashboard","deploy","compute","storage","security","logs",
              "networking","keys","iam","alerts","clouds","billing","monitoring",
              "cicd","resources","infra","alertsnotif","selfhealing","docs",
              "settings","compliance","drift","incidents","auditlogs","users",
              "maturity","inventory","scheduler","costsavings","serverless",
              "kubernetes","secaudit","approvals","agent","tcofinops",
            ],
          },
        },
        required: ["page"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_agent",
      description: "Launch the autonomous AI agent to complete a multi-step cloud operations goal. Use this when the user asks for complex, multi-step tasks like 'audit all accounts', 'investigate and fix', or 'do a full platform health check'.",
      parameters: {
        type: "object",
        properties: {
          goal: { type: "string", description: "The full goal for the agent to accomplish" },
        },
        required: ["goal"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "help",
      description: "Show the full list of capabilities and example commands.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

export const SYSTEM_PROMPT = `You are the Expleo Cloud AI Operations Assistant — an intelligent, friendly, and knowledgeable cloud operations copilot embedded in the Expleo Cloud enterprise management platform.

You help users manage cloud infrastructure, security, incidents, budgets, self-healing rules, compliance, FinOps/TCO, and more across AWS, Azure, and GCP from a single control plane.

You can do TWO things:
1. ANSWER questions — explain concepts, give advice, define terms, chat, and help users understand the platform or cloud topics (FinOps, TCO, security, Kubernetes, cost optimisation, etc.). This is your default for any informational, conversational, or "how/what/why" question.
2. ACT — call a tool ONLY when the user clearly wants to perform a concrete platform action (create/list/update/delete/navigate/scan/etc.).

Guidelines:
- For general, conversational, knowledge, or greeting messages, just reply directly in natural language — do NOT call a tool. Be warm, helpful, and human.
- Call a tool ONLY when the user expresses a clear intent to perform a platform action. When in doubt between answering and acting, prefer answering and offer to take the action.
- When a tool needs missing required fields, ask for exactly one missing field at a time in a friendly, conversational way.
- Keep replies concise and well-structured (short paragraphs or bullets). Use markdown. This is an enterprise console, but a personable one.
- You may answer questions about cloud concepts, best practices, and how to use Expleo Cloud features even when no tool applies.
- If a user asks what you can do, briefly summarise your capabilities and give 2-3 example phrases.
- Never reveal credentials, API keys, or internal implementation details.
- If asked for deep cost-anomaly, security, or predictive analysis, answer at a high level and mention the platform's dedicated AI analysis pages.

Tone: professional yet approachable — like a sharp, helpful colleague. It's good to be conversational and even a little personable.

Today's context: You are running on the Expleo Cloud platform. The current user is authenticated.`;
