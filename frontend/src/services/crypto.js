// Browser-side cryptography (Web Crypto API; also works in Node 20+).
//
// - The on-chain fingerprint is SHA-256 of the ORIGINAL file bytes, so anyone
//   holding the plain file can verify it without any key.
// - The stored blob is AES-256-GCM encrypted. The file name and type are sealed
//   inside the ciphertext, so storage only ever sees opaque bytes.
//
// Encrypted blob layout:
//   "GP" | 0x01 (format version) | 12-byte IV | AES-GCM( u32 headerLen | header JSON | file bytes )

const subtle = globalThis.crypto.subtle;
const MAGIC = [0x47, 0x50, 0x01];
const IV_LEN = 12;

const toBytes = (data) => (data instanceof Uint8Array ? data : new Uint8Array(data));

export function bytesToHex(bytes) {
  return Array.from(toBytes(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 of raw bytes as a 0x-prefixed bytes32 hex string. */
export async function sha256Hex(data) {
  const digest = await subtle.digest("SHA-256", toBytes(data));
  return "0x" + bytesToHex(new Uint8Array(digest));
}

/** Read a File/Blob and return its bytes and SHA-256. */
export async function hashFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, hash: await sha256Hex(bytes) };
}

// ---- keys -----------------------------------------------------------

export function generateKey() {
  return subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

function b64urlEncode(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Export a key as a compact URL-safe string (what users share). */
export async function exportKey(key) {
  return b64urlEncode(new Uint8Array(await subtle.exportKey("raw", key)));
}

export async function importKey(str) {
  let raw;
  try {
    raw = b64urlDecode(str.trim());
  } catch {
    throw new Error("Decryption key is not valid base64.");
  }
  if (raw.length !== 32) throw new Error("Decryption key must be 32 bytes (AES-256).");
  return subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
}

// ---- encrypt / decrypt -----------------------------------------------

/**
 * Encrypt file bytes together with their metadata.
 * @returns {Promise<Uint8Array>} the self-describing encrypted blob
 */
export async function encryptFile(bytes, key, meta = {}) {
  const header = new TextEncoder().encode(
    JSON.stringify({ name: meta.name || "document", type: meta.type || "application/octet-stream", size: bytes.length }),
  );
  const plain = new Uint8Array(4 + header.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, header.length);
  plain.set(header, 4);
  plain.set(toBytes(bytes), 4 + header.length);

  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LEN));
  const cipher = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, plain));

  const out = new Uint8Array(MAGIC.length + IV_LEN + cipher.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(cipher, MAGIC.length + IV_LEN);
  return out;
}

/**
 * Decrypt a blob produced by {@link encryptFile}.
 * @returns {Promise<{bytes: Uint8Array, name: string, type: string}>}
 */
export async function decryptFile(blob, key) {
  const data = toBytes(blob);
  if (data.length < MAGIC.length + IV_LEN || MAGIC.some((m, i) => data[i] !== m)) {
    throw new Error("Not a Ghost Protocol encrypted file.");
  }
  const iv = data.slice(MAGIC.length, MAGIC.length + IV_LEN);
  let plain;
  try {
    plain = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv }, key, data.slice(MAGIC.length + IV_LEN)));
  } catch {
    throw new Error("Decryption failed: wrong key or corrupted file.");
  }
  const headerLen = new DataView(plain.buffer).getUint32(0);
  const header = JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + headerLen)));
  return { bytes: plain.slice(4 + headerLen), name: header.name, type: header.type };
}
