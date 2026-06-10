/**
 * Terraform runner.
 *
 * Extracts the Terraform execution previously inlined in the streaming
 * /api/iac/apply route into a reusable, non-streaming function the stack-run
 * orchestrator can call. Runs init → validate → apply in an isolated working
 * directory, then parses the resulting state into ResourceState[] so the stack's
 * remote state (and drift detection) reflects real resources.
 *
 * Gracefully degrades when the Terraform CLI is not installed (returns
 * available:false) so the platform still works in environments without it.
 *
 * `parseTfState` is pure and unit-tested.
 */
import { exec } from "child_process";
import { writeFile, mkdir, rm, readFile } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { promisify } from "util";
import type { ResourceState } from "./drift-detect";

const execAsync = promisify(exec);

export interface TerraformCredentials {
  accessKeyId?: string; secretAccessKey?: string; region?: string;       // aws
  clientId?: string; clientSecret?: string; tenantId?: string; subscriptionId?: string; // azure
  projectId?: string;                                                     // gcp
}

export interface TerraformResult {
  available: boolean;
  ok: boolean;
  logs: string[];
  outputs: Record<string, unknown>;
  resources: ResourceState[];
  stateJson: string;
  error?: string;
}

export async function isTerraformAvailable(): Promise<boolean> {
  try { await execAsync("terraform version"); return true; } catch { return false; }
}

/** Parse a Terraform state document into the normalized ResourceState[] shape. */
export function parseTfState(stateJson: string): ResourceState[] {
  let doc: { resources?: Array<{ type?: string; name?: string; instances?: Array<{ attributes?: Record<string, unknown> }> }> };
  try { doc = JSON.parse(stateJson); } catch { return []; }
  const out: ResourceState[] = [];
  for (const r of doc.resources ?? []) {
    const type = r.type ?? "unknown";
    const name = r.name ?? "unnamed";
    (r.instances ?? []).forEach((inst, idx) => {
      const attrs = inst.attributes ?? {};
      const id = String(attrs.id ?? attrs.arn ?? attrs.self_link ?? `${type}.${name}[${idx}]`);
      out.push({ id, type, attributes: attrs });
    });
  }
  return out;
}

function providerEnv(provider: string, creds: TerraformCredentials): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (provider === "aws") {
    if (creds.accessKeyId) env.AWS_ACCESS_KEY_ID = creds.accessKeyId;
    if (creds.secretAccessKey) env.AWS_SECRET_ACCESS_KEY = creds.secretAccessKey;
    if (creds.region) env.AWS_DEFAULT_REGION = creds.region;
  } else if (provider === "azure") {
    if (creds.clientId) env.ARM_CLIENT_ID = creds.clientId;
    if (creds.clientSecret) env.ARM_CLIENT_SECRET = creds.clientSecret;
    if (creds.tenantId) env.ARM_TENANT_ID = creds.tenantId;
    if (creds.subscriptionId) env.ARM_SUBSCRIPTION_ID = creds.subscriptionId;
  }
  return env;
}

export async function runTerraformApply(opts: {
  terraform: string;
  provider: string;
  credentials?: TerraformCredentials;
}): Promise<TerraformResult> {
  const base: TerraformResult = { available: false, ok: false, logs: [], outputs: {}, resources: [], stateJson: "{}" };
  if (!opts.terraform) return { ...base, error: "No Terraform HCL provided" };
  if (!(await isTerraformAvailable())) {
    return { ...base, logs: ["Terraform CLI not found — apply skipped (plan-only)."] };
  }

  const workDir = join(tmpdir(), `expleo-stack-${Date.now()}`);
  const logs: string[] = [];
  const env = providerEnv(opts.provider, opts.credentials ?? {});
  try {
    await mkdir(workDir, { recursive: true });
    await writeFile(join(workDir, "main.tf"), opts.terraform, "utf-8");

    const init = await execAsync("terraform init -no-color", { cwd: workDir, env });
    logs.push("terraform init complete", ...init.stdout.split("\n").filter(Boolean).slice(-3));

    await execAsync("terraform validate -no-color", { cwd: workDir, env });
    logs.push("validation passed");

    const apply = await execAsync("terraform apply -no-color -auto-approve", { cwd: workDir, env });
    logs.push(...apply.stdout.split("\n").filter(Boolean).slice(-5));

    let outputs: Record<string, unknown> = {};
    try {
      const o = await execAsync("terraform output -json", { cwd: workDir, env });
      const raw = JSON.parse(o.stdout) as Record<string, { value: unknown }>;
      outputs = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.value]));
    } catch { /* outputs optional */ }

    let stateJson = "{}";
    try { stateJson = await readFile(join(workDir, "terraform.tfstate"), "utf-8"); } catch { /* may be remote */ }

    return { available: true, ok: true, logs, outputs, resources: parseTfState(stateJson), stateJson };
  } catch (e) {
    return { ...base, available: true, ok: false, logs, error: (e as Error).message?.split("\n").slice(0, 8).join("\n") };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
