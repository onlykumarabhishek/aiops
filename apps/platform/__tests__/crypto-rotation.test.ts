import { describe, it, expect, afterEach } from "vitest";
import { createCipheriv, randomBytes } from "crypto";
import { encrypt, decrypt, needsRotation, reencrypt } from "@/lib/crypto";

const KEYS = { CREDS_ENCRYPTION_KEYS: process.env.CREDS_ENCRYPTION_KEYS, CREDS_ENCRYPTION_KEY_ID: process.env.CREDS_ENCRYPTION_KEY_ID };

afterEach(() => {
  if (KEYS.CREDS_ENCRYPTION_KEYS === undefined) delete process.env.CREDS_ENCRYPTION_KEYS;
  else process.env.CREDS_ENCRYPTION_KEYS = KEYS.CREDS_ENCRYPTION_KEYS;
  if (KEYS.CREDS_ENCRYPTION_KEY_ID === undefined) delete process.env.CREDS_ENCRYPTION_KEY_ID;
  else process.env.CREDS_ENCRYPTION_KEY_ID = KEYS.CREDS_ENCRYPTION_KEY_ID;
});

describe("crypto GCM", () => {
  it("uses the authenticated v2 format and round-trips", () => {
    const c = encrypt("secret-value");
    expect(c.startsWith("v2:")).toBe(true);
    expect(decrypt(c)).toBe("secret-value");
  });

  it("detects tampering (auth tag)", () => {
    const c = encrypt("secret-value");
    const parts = c.split(":");
    // flip a byte in the ciphertext
    parts[4] = (parts[4].startsWith("a") ? "b" : "a") + parts[4].slice(1);
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
});

describe("crypto legacy CBC backward-compat", () => {
  it("still decrypts old aes-256-cbc ivHex:ctHex data", () => {
    // Reproduce the legacy dev-fallback key the library uses when no env key is set.
    const devKey = Buffer.from(
      "6578706c656f6465766b657900000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
      "hex"
    ).subarray(0, 32);
    const iv = randomBytes(16);
    const cipher = createCipheriv("aes-256-cbc", devKey, iv);
    const ct = Buffer.concat([cipher.update("legacy-secret", "utf8"), cipher.final()]);
    const legacy = iv.toString("hex") + ":" + ct.toString("hex");
    expect(decrypt(legacy)).toBe("legacy-secret");
  });
});

describe("crypto key rotation", () => {
  it("keeps old data readable and migrates to the active key", () => {
    process.env.CREDS_ENCRYPTION_KEYS = JSON.stringify({ k1: "11".repeat(32), k2: "22".repeat(32) });
    process.env.CREDS_ENCRYPTION_KEY_ID = "k1";
    const old = encrypt("rotate-me");
    expect(old.split(":")[1]).toBe("k1");

    // Rotate the active key to k2
    process.env.CREDS_ENCRYPTION_KEY_ID = "k2";
    expect(needsRotation(old)).toBe(true);        // encrypted under retired key
    expect(decrypt(old)).toBe("rotate-me");        // still readable (k1 retained)

    const migrated = reencrypt(old);
    expect(migrated.split(":")[1]).toBe("k2");
    expect(needsRotation(migrated)).toBe(false);
    expect(decrypt(migrated)).toBe("rotate-me");
  });
});
