// Off-chain storage for encrypted blobs.
//
// - With VITE_PINATA_JWT set: pins to IPFS through Pinata and returns a real CID.
// - Without it: keeps the blob in this browser's IndexedDB and returns a
//   "local:<sha256>" pointer. Good enough for a demo where all MetaMask
//   accounts live in the same browser; switch to Pinata for multi-device use.
import { PINATA_JWT, IPFS_GATEWAY } from "../lib/config.js";
import { sha256Hex } from "./crypto.js";

const DB_NAME = "ghost-protocol";
const STORE = "blobs";
const memoryStore = new Map(); // fallback where IndexedDB is unavailable (tests)

export const storageMode = () => (PINATA_JWT ? "ipfs" : "local");

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function localPut(key, bytes) {
  if (typeof indexedDB === "undefined") return void memoryStore.set(key, bytes);
  await idb("readwrite", (s) => s.put(bytes, key));
}

async function localGet(key) {
  if (typeof indexedDB === "undefined") return memoryStore.get(key);
  return idb("readonly", (s) => s.get(key));
}

/** Store an encrypted blob. Returns the pointer to anchor on-chain. */
export async function uploadBlob(bytes, label = "ghost-document") {
  if (PINATA_JWT) {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: "application/octet-stream" }), `${label}.gp`);
    form.append("pinataMetadata", JSON.stringify({ name: label }));
    const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST",
      headers: { Authorization: `Bearer ${PINATA_JWT}` },
      body: form,
    });
    if (!res.ok) throw new Error(`IPFS upload failed (${res.status}): ${await res.text()}`);
    return (await res.json()).IpfsHash;
  }
  const cid = "local:" + (await sha256Hex(bytes)).slice(2);
  await localPut(cid, bytes);
  return cid;
}

/** Fetch an encrypted blob by its pointer. */
export async function downloadBlob(cid) {
  if (cid.startsWith("local:")) {
    const bytes = await localGet(cid);
    if (!bytes) {
      throw new Error("This file was stored in another browser's local storage. Configure IPFS (Pinata) to share files across devices.");
    }
    return new Uint8Array(bytes);
  }
  const res = await fetch(IPFS_GATEWAY.replace(/\/?$/, "/") + cid);
  if (!res.ok) throw new Error(`IPFS download failed (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

export function gatewayUrl(cid) {
  return cid.startsWith("local:") ? null : IPFS_GATEWAY.replace(/\/?$/, "/") + cid;
}
