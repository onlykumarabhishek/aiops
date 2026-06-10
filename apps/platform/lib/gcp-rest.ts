/**
 * Minimal GCP REST helper.
 *
 * The project ships GCP client libs for compute/storage/GKE/pub-sub/resource-
 * manager but not for Monitoring, Logging, Cloud Functions or Billing. Rather
 * than add four dependencies, this uses google-auth-library (already present) to
 * mint an access token from the service-account key and call the documented REST
 * APIs — giving GCP metrics/logs/serverless/billing parity with AWS/Azure.
 */
import { GoogleAuth } from "google-auth-library";

export function parseServiceAccountKey(serviceAccountKey: string | Record<string, unknown>): Record<string, unknown> {
  return typeof serviceAccountKey === "string" ? JSON.parse(serviceAccountKey) : serviceAccountKey;
}

export async function gcpAccessToken(
  keyJson: Record<string, unknown>,
  scopes: string[] = ["https://www.googleapis.com/auth/cloud-platform.read-only"]
): Promise<string> {
  const auth = new GoogleAuth({ credentials: keyJson as never, scopes });
  const client = await auth.getClient();
  const tok = await client.getAccessToken();
  const token = typeof tok === "string" ? tok : tok?.token;
  if (!token) throw new Error("Failed to obtain GCP access token");
  return token;
}

async function call<T = unknown>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message ?? `GCP API ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const gcpGet = <T = unknown>(url: string, token: string) => call<T>(url, token);
export const gcpPost = <T = unknown>(url: string, token: string, body: unknown) =>
  call<T>(url, token, { method: "POST", body: JSON.stringify(body) });
