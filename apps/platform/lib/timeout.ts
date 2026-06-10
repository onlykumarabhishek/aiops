/**
 * Creates an AbortSignal that times out after `ms` milliseconds.
 * Use this with all AWS/Azure/GCP SDK calls to prevent indefinite hangs.
 */
export function timeoutSignal(ms = 30_000): AbortSignal {
  return AbortSignal.timeout(ms);
}

/**
 * Wraps a promise with a timeout. Rejects with a clear message if exceeded.
 */
export async function withTimeout<T>(promise: Promise<T>, ms = 30_000, label = "SDK call"): Promise<T> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
  );
  return Promise.race([promise, timeout]);
}
