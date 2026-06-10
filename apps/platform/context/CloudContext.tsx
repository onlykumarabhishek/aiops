"use client";
import { createContext, useContext, useState, useCallback, useEffect } from "react";

export type CloudProvider = "aws" | "azure" | "gcp";

export interface CloudAccount {
  id: string;
  provider: CloudProvider;
  name: string;
  accountId: string;          // AWS Account ID / Azure Subscription ID / GCP Project ID
  region: string;
  status: "connected" | "error" | "pending";
  services: string[];
  /**
   * Credentials — present in memory only when freshly entered via the Add Account form.
   * After a page reload credentials are empty ({}); the server decrypts them from DB as needed.
   */
  credentials: {
    accessKeyId?: string;
    secretAccessKey?: string;
    region?: string;
    clientId?: string;
    clientSecret?: string;
    tenantId?: string;
    subscriptionId?: string;
    serviceAccountKey?: string;
    projectId?: string;
  };
  /** Which credential keys are stored (returned by GET /api/accounts, no values) */
  credentialKeys?: string[];
  lastSync: string;
  resources: {
    compute: number;
    storage: number;
    network: number;
    cost: string;
  };
  liveData?: {
    ec2?: unknown[];
    s3?: unknown[];
    iam?: unknown[];
    lambda?: unknown[];
    rds?: unknown[];
    virtualMachines?: unknown[];
    storageAccounts?: unknown[];
    resourceGroups?: unknown[];
    gcpProject?: unknown;
    error?: string;
  };
}

interface CloudContextType {
  accounts: CloudAccount[];
  loading: boolean;
  addAccount: (acc: Omit<CloudAccount, "id" | "status" | "lastSync" | "resources">) => Promise<{ ok: boolean; error?: string }>;
  updateAccount: (id: string, patch: Partial<CloudAccount>) => void;
  removeAccount: (id: string) => Promise<void>;
  syncAccount: (id: string) => Promise<void>;
  reloadAccounts: () => Promise<void>;
}

const CloudContext = createContext<CloudContextType | null>(null);

export const PROVIDER_REGIONS: Record<CloudProvider, string[]> = {
  aws:   ["ap-south-1 (Mumbai)", "us-east-1 (N. Virginia)", "us-west-2 (Oregon)", "eu-west-1 (Ireland)", "ap-northeast-1 (Tokyo)"],
  azure: ["East US", "West Europe", "Southeast Asia", "UK South", "Central India"],
  gcp:   ["asia-south1 (Mumbai)", "us-central1 (Iowa)", "europe-west1 (Belgium)", "us-east1 (S. Carolina)", "asia-east1 (Taiwan)"],
};

// ── API helpers ────────────────────────────────────────────────────────────

async function apiFetchAccounts(): Promise<CloudAccount[]> {
  const res = await fetch("/api/accounts");
  if (!res.ok) return [];
  const data = await res.json();
  if (!data.ok) return [];
  // Map DB shape → CloudAccount (credentials empty — decrypted server-side only)
  return (data.accounts ?? []).map((a: {
    id: string; provider: CloudProvider; name: string; accountId: string;
    region: string; status: "connected" | "error" | "pending"; services: string[];
    credentialKeys: string[]; lastSync: string;
    resources: CloudAccount["resources"]; liveData: CloudAccount["liveData"];
  }) => ({
    ...a,
    credentials: {},
  }));
}

async function apiAddAccount(
  acc: Omit<CloudAccount, "id" | "status" | "lastSync" | "resources">
): Promise<{ ok: boolean; error?: string; accountId?: string }> {
  const res = await fetch("/api/accounts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider:    acc.provider,
      name:        acc.name,
      region:      acc.region,
      credentials: acc.credentials,
    }),
  });
  return res.json();
}

async function apiDeleteAccount(id: string): Promise<boolean> {
  const res = await fetch(`/api/accounts?id=${id}`, { method: "DELETE" });
  const data = await res.json();
  return data.ok === true;
}

async function apiSyncAccount(id: string): Promise<{ ok: boolean; account?: CloudAccount }> {
  const res = await fetch(`/api/accounts/sync?id=${encodeURIComponent(id)}`, { method: "POST" });
  return res.json();
}

// ── Provider ───────────────────────────────────────────────────────────────

export function CloudProvider_({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<CloudAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const reloadAccounts = useCallback(async () => {
    try {
      const loaded = await apiFetchAccounts();
      setAccounts(loaded);
    } catch {
      // silently keep existing state
    } finally {
      setLoading(false);
    }
  }, []);

  // Load accounts from DB on mount
  useEffect(() => { reloadAccounts(); }, [reloadAccounts]);

  const addAccount = useCallback(async (
    acc: Omit<CloudAccount, "id" | "status" | "lastSync" | "resources">
  ): Promise<{ ok: boolean; error?: string }> => {
    // Optimistic placeholder
    const tempId = `pending-${Date.now()}`;
    setAccounts(prev => [...prev, {
      ...acc, id: tempId, status: "pending",
      lastSync: "Validating…",
      resources: { compute: 0, storage: 0, network: 0, cost: "—" },
    }]);

    const result = await apiAddAccount(acc);

    if (!result.ok) {
      // Remove placeholder, show error
      setAccounts(prev => prev.filter(a => a.id !== tempId));
      return { ok: false, error: result.error ?? "Validation failed" };
    }

    // Replace placeholder with persisted account from DB
    const refreshed = await apiFetchAccounts();
    setAccounts(refreshed);
    return { ok: true };
  }, []);

  const updateAccount = useCallback((id: string, patch: Partial<CloudAccount>) => {
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
  }, []);

  const removeAccount = useCallback(async (id: string) => {
    // Optimistic remove
    setAccounts(prev => prev.filter(a => a.id !== id));
    await apiDeleteAccount(id);
  }, []);

  const syncAccount = useCallback(async (id: string) => {
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, status: "pending" } : a));
    try {
      const result = await apiSyncAccount(id);
      if (result.ok && result.account) {
        setAccounts(prev => prev.map(a => a.id === id ? { ...a, ...result.account } : a));
      } else {
        // Fall back to reloading all accounts
        const refreshed = await apiFetchAccounts();
        setAccounts(refreshed);
      }
    } catch {
      setAccounts(prev => prev.map(a => a.id === id ? { ...a, status: "error", lastSync: "Sync failed" } : a));
    }
  }, []);

  return (
    <CloudContext.Provider value={{ accounts, loading, addAccount, updateAccount, removeAccount, syncAccount, reloadAccounts }}>
      {children}
    </CloudContext.Provider>
  );
}

export function useCloud() {
  const ctx = useContext(CloudContext);
  if (!ctx) throw new Error("useCloud must be used within CloudProvider_");
  return ctx;
}
