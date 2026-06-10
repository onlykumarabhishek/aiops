import { z } from "zod";
import { NextResponse } from "next/server";

// ── Region helper ─────────────────────────────────────────────────────────────
/** Strip display suffixes like " (Mumbai)" from region strings before passing to SDKs */
export function cleanRegion(r: string | undefined | null, fallback = "us-east-1"): string {
  if (!r) return fallback;
  return r.replace(/\s*\(.*?\)\s*$/, "").trim() || fallback;
}

// ── Shared primitives ────────────────────────────────────────────────────────

const resourceName = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, "Name must be lowercase alphanumeric with hyphens only");

const awsCreds = z.object({
  accessKeyId:     z.string().min(16).max(128),
  secretAccessKey: z.string().min(8).max(256),
  region:          z.string().max(32).default("us-east-1"),
});

const azureCreds = z.object({
  clientId:       z.string().uuid(),
  clientSecret:   z.string().min(1).max(256),
  tenantId:       z.string().uuid(),
  subscriptionId: z.string().uuid(),
});

const gcpCreds = z.object({
  serviceAccountKey: z.string().min(10),
  projectId:         z.string().min(6).max(64),
});

// ── Route-specific schemas ───────────────────────────────────────────────────

export const IacGenerateSchema = z.object({
  provider:     z.enum(["aws", "azure", "gcp"]),
  resourceType: z.enum(["vpc", "ec2", "s3", "rds", "eks", "vm", "vnet", "storage", "aks", "gce", "gcs", "gke"]),
  name:         resourceName,
  region:       z.string().min(2).max(64),
  env:          z.enum(["production", "staging", "development"]),
  config:       z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export const IacApplySchema = z.object({
  terraform:   z.string().min(10).max(100_000),
  provider:    z.enum(["aws", "azure", "gcp"]),
  name:        resourceName,
  credentials: z.record(z.string(), z.string()).optional(),
});

export const AwsResourceSchema = awsCreds;
export const AwsValidateSchema = awsCreds;
export const AwsMetricsSchema  = awsCreds.extend({ instanceIds: z.array(z.string()).max(20).default([]) });
export const AwsBillingSchema  = awsCreds;
export const AwsLogsSchema     = awsCreds.extend({
  logGroupName:  z.string().max(512).optional(),
  filterPattern: z.string().max(256).optional(),
  startTime:     z.number().optional(),
});

export const AwsActionsSchema  = awsCreds.extend({
  action:   z.enum(["ec2:start", "ec2:stop", "ec2:reboot", "ec2:terminate", "ec2:status", "s3:create", "s3:delete"]),
  resource: z.string().max(256).optional(),
  params:   z.record(z.string(), z.string()).optional(),
});

export const AzureValidateSchema  = azureCreds;
export const AzureResourceSchema  = azureCreds;
export const AzureActionsSchema   = azureCreds.extend({
  action:            z.enum(["vm:start", "vm:stop", "vm:restart", "vm:delete", "vm:status"]),
  resourceGroupName: z.string().max(90),
  vmName:            z.string().max(64),
});

export const GcpValidateSchema  = gcpCreds;
export const GcpResourceSchema  = gcpCreds;

export const AwsBootstrapSchema = awsCreds.extend({
  name: resourceName,
  env:  z.enum(["production", "staging", "development"]).default("production"),
  cidr: z.string().regex(/^\d+\.\d+\.\d+\.\d+\/\d+$/).default("10.0.0.0/16"),
});

export const AzureBootstrapSchema = azureCreds.extend({
  name:     resourceName,
  location: z.string().max(64).default("East US"),
  env:      z.enum(["production", "staging", "development"]).default("production"),
  cidr:     z.string().regex(/^\d+\.\d+\.\d+\.\d+\/\d+$/).default("10.1.0.0/16"),
});

export const GcpBootstrapSchema = gcpCreds.extend({
  name:   resourceName,
  region: z.string().max(64).default("asia-south1"),
  env:    z.enum(["production", "staging", "development"]).default("production"),
  cidr:   z.string().regex(/^\d+\.\d+\.\d+\.\d+\/\d+$/).default("10.2.0.0/20"),
});

export const HealSchema = z.object({
  accessKeyId:     z.string().min(16).max(128),
  secretAccessKey: z.string().min(8).max(256),
  region:          z.string().max(32).default("us-east-1"),
  dryRun:          z.boolean().default(true),
  rules: z.array(z.object({
    id:        z.string(),
    name:      z.string().max(128),
    condition: z.enum(["instance_stopped", "cpu_high", "status_check_failed", "instance_terminated"]),
    threshold: z.number().min(0).max(100).optional(),
    action:    z.enum(["start", "reboot", "notify", "scale_out"]),
    enabled:   z.boolean(),
  })).max(50),
});

export const HealthCheckSchema = z.object({
  accessKeyId:     z.string().min(16).max(128),
  secretAccessKey: z.string().min(8).max(256),
  region:          z.string().max(32).default("us-east-1"),
});

export const AlertSendSchema = z.object({
  slackWebhookUrl: z.string().url().optional(),
  teamsWebhookUrl: z.string().url().optional(),
  alert: z.object({
    title:     z.string().min(1).max(256),
    message:   z.string().min(1).max(4000),
    severity:  z.enum(["critical", "high", "medium", "low", "info"]),
    provider:  z.string().max(64).optional(),
    resource:  z.string().max(256).optional(),
    region:    z.string().max(64).optional(),
    timestamp: z.string().optional(),
    link:      z.string().url().optional(),
  }),
});

// ── Helper: validate and return 400 if invalid ───────────────────────────────

export function validateBody<T extends z.ZodTypeAny>(
  schema: T,
  data: unknown
): { data: z.infer<T>; error: null } | { data: null; error: ReturnType<typeof NextResponse.json> } {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      data: null,
      error: NextResponse.json(
        { ok: false, error: issue.message, field: issue.path.join(".") },
        { status: 400 }
      ),
    };
  }
  return { data: result.data, error: null };
}
