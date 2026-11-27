import { describe, it, expect } from "vitest";
import { sha256Hex, generateKey, exportKey, importKey, encryptFile, decryptFile } from "../src/services/crypto.js";

const enc = (s) => new TextEncoder().encode(s);

describe("crypto", () => {
  it("sha256Hex matches a known vector", async () => {
    expect(await sha256Hex(enc("abc"))).toBe("0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("round-trips a file with its metadata", async () => {
    const key = await generateKey();
    const keyStr = await exportKey(key);
    const blob = await encryptFile(enc("hello ghost"), key, { name: "a.txt", type: "text/plain" });
    const out = await decryptFile(blob, await importKey(keyStr));
    expect(new TextDecoder().decode(out.bytes)).toBe("hello ghost");
    expect(out.name).toBe("a.txt");
    expect(out.type).toBe("text/plain");
  });

  it("does not leak the plaintext or file name", async () => {
    const blob = await encryptFile(enc("TOP-SECRET-CONTENT"), await generateKey(), { name: "secret-name.pdf" });
    const asText = new TextDecoder("latin1").decode(blob);
    expect(asText).not.toContain("TOP-SECRET");
    expect(asText).not.toContain("secret-name");
  });

  it("fails with the wrong key", async () => {
    const blob = await encryptFile(enc("x"), await generateKey());
    const wrong = await importKey(await exportKey(await generateKey()));
    await expect(decryptFile(blob, wrong)).rejects.toThrow(/wrong key/);
  });

  it("detects a tampered ciphertext", async () => {
    const key = await generateKey();
    const blob = await encryptFile(enc("integrity"), key);
    blob[blob.length - 1] ^= 1;
    await expect(decryptFile(blob, key)).rejects.toThrow(/corrupted/);
  });

  it("rejects malformed keys and blobs", async () => {
    await expect(importKey("AAAAAAAAAAAAAAAAAAAAAA")).rejects.toThrow(/32 bytes/); // 16 bytes
    await expect(importKey("not base64!")).rejects.toThrow(/base64/);
    await expect(decryptFile(new Uint8Array(40), await generateKey())).rejects.toThrow(/Not a Ghost Protocol/);
  });
});
