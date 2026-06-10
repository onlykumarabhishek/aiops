import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * Credential encryption.
 *
 * Format (current):  v2:<keyId>:<ivHex>:<tagHex>:<ctHex>   — AES-256-GCM (authenticated)
 * Format (legacy):   <ivHex>:<ctHex>                        — AES-256-CBC (still decryptable)
 *
 * GCM is authenticated encryption: tampering with stored ciphertext is detected
 * on decrypt. The embedded <keyId> enables key rotation — multiple keys can be
 * configured at once and old data stays readable while new data uses the active
 * key.
 *
 * Key configuration (in priority order):
 *   1. CREDS_ENCRYPTION_KEYS   JSON map of id -> 64-char hex key, plus
 *      CREDS_ENCRYPTION_KEY_ID naming the active key. Enables rotation:
 *      add a new key, point KEY_ID at it, re-encrypt over time, then retire old.
 *   2. CREDS_ENCRYPTION_KEY    single 64-char hex key (id "default").
 *   3. dev fallback            insecure, non-production only, id "dev".
 *
 * KMS readiness: to back this with a cloud KMS (AWS KMS / Azure Key Vault /
 * GCP KMS) use envelope encryption — have the KMS wrap/unwrap the data keys and
 * feed the resolved key bytes into `loadKeys()`'s map. The on-disk format and
 * call sites do not change. Rotation then becomes a KMS key-version bump.
 */

const GCM = "aes-256-gcm";
const CBC = "aes-256-cbc";
const IV_LEN = 12;      // 96-bit nonce, recommended for GCM
const LEGACY_IV_HEX = 32; // 16-byte IV as hex, for legacy CBC detection

// Insecure deterministic dev key — never used in production (loadKeys throws there).
const DEV_FALLBACK = Buffer.from(
  "6578706c656f6465766b657900000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
  "hex"
).subarray(0, 32);

let _warnedFallback = false;

function hexKey(hex: string): Buffer | null {
  if (!hex || hex.length < 64) return null;
  return Buffer.from(hex.slice(0, 64), "hex");
}

/** Resolves the configured keys and the currently active key. */
function loadKeys(): { activeId: string; activeKey: Buffer; byId: Map<string, Buffer> } {
  const byId = new Map<string, Buffer>();
  let activeId: string | undefined;

  const mapJson = process.env.CREDS_ENCRYPTION_KEYS;
  if (mapJson) {
    try {
      const obj = JSON.parse(mapJson) as Record<string, string>;
      for (const [id, hex] of Object.entries(obj)) {
        const k = hexKey(hex);
        if (k) byId.set(id, k);
      }
    } catch {
      // malformed map — ignore and fall through to single-key handling
    }
    if (byId.size) {
      const wanted = process.env.CREDS_ENCRYPTION_KEY_ID;
      activeId = wanted && byId.has(wanted) ? wanted : [...byId.keys()][0];
    }
  }

  if (!byId.size) {
    const single = hexKey(process.env.CREDS_ENCRYPTION_KEY ?? "");
    if (single) {
      byId.set("default", single);
      activeId = "default";
    }
  }

  if (!byId.size) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("CREDS_ENCRYPTION_KEY (or CREDS_ENCRYPTION_KEYS) must be set in production");
    }
    if (!_warnedFallback) {
      console.warn(
        "[crypto] No encryption key configured — using insecure dev fallback. " +
        "Set CREDS_ENCRYPTION_KEY=<64-char hex> before storing real credentials."
      );
      _warnedFallback = true;
    }
    byId.set("dev", DEV_FALLBACK);
    activeId = "dev";
  }

  return { activeId: activeId!, activeKey: byId.get(activeId!)!, byId };
}

/** Key used to decrypt legacy AES-256-CBC ciphertext (pre-rotation data). */
function legacyKey(): Buffer {
  const { byId } = loadKeys();
  return byId.get("default") ?? byId.get("dev") ?? [...byId.values()][0];
}

export function encrypt(plaintext: string): string {
  const { activeId, activeKey } = loadKeys();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(GCM, activeKey, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2:${activeId}:${iv.toString("hex")}:${tag.toString("hex")}:${ct.toString("hex")}`;
}

export function decrypt(ciphertext: string): string {
  // Current authenticated format
  if (ciphertext.startsWith("v2:")) {
    const [, id, ivHex, tagHex, ctHex] = ciphertext.split(":");
    if (!id || !ivHex || !tagHex || !ctHex) return ciphertext;
    const { byId } = loadKeys();
    const key = byId.get(id);
    if (!key) throw new Error(`No encryption key configured for id "${id}" — cannot decrypt`);
    const decipher = createDecipheriv(GCM, key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(ctHex, "hex")), decipher.final()]).toString("utf8");
  }

  // Legacy AES-256-CBC: ivHex:ctHex (both hex, 16-byte IV)
  const parts = ciphertext.split(":");
  if (
    parts.length === 2 &&
    parts[0].length === LEGACY_IV_HEX &&
    /^[0-9a-fA-F]+$/.test(parts[0]) &&
    /^[0-9a-fA-F]+$/.test(parts[1])
  ) {
    try {
      const decipher = createDecipheriv(CBC, legacyKey(), Buffer.from(parts[0], "hex"));
      return Buffer.concat([decipher.update(Buffer.from(parts[1], "hex")), decipher.final()]).toString("utf8");
    } catch {
      return ciphertext;
    }
  }

  return ciphertext; // not encrypted
}

/** True if a stored value uses the legacy format or a non-active key (rotation candidate). */
export function needsRotation(ciphertext: string): boolean {
  if (!ciphertext.startsWith("v2:")) return true;
  const id = ciphertext.split(":")[1];
  return id !== loadKeys().activeId;
}

/** Decrypt then re-encrypt with the active key — used to migrate data during key rotation. */
export function reencrypt(ciphertext: string): string {
  return encrypt(decrypt(ciphertext));
}
