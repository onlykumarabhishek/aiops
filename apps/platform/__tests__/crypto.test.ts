import { describe, it, expect } from "vitest";

describe("Credentials encryption", () => {
  it("encrypts and decrypts a string round-trip", async () => {
    const { encrypt, decrypt } = await import("../lib/crypto");
    const original = JSON.stringify({
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      region: "ap-south-1",
    });
    const cipher = encrypt(original);
    expect(cipher).not.toEqual(original);
    expect(cipher).toContain(":");  // iv:ciphertext format
    const decrypted = decrypt(cipher);
    expect(decrypted).toEqual(original);
  });

  it("produces different ciphertexts for same input (random IV)", async () => {
    const { encrypt } = await import("../lib/crypto");
    const plaintext = "same-plaintext-value";
    const c1 = encrypt(plaintext);
    const c2 = encrypt(plaintext);
    expect(c1).not.toEqual(c2);
  });

  it("passes through non-encrypted strings in decrypt", async () => {
    const { decrypt } = await import("../lib/crypto");
    const plain = "not-encrypted";
    expect(decrypt(plain)).toEqual(plain);
  });
});
