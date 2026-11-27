// Per-version decryption keys, remembered in this browser.
// Keys are indexed by the blob pointer (CID), which is unique per version.
// They are shared with approvers out of band, e.g. via a share link whose
// key sits in the URL fragment (never sent to any server).
const PREFIX = "gp:key:";
const mem = new Map();

const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function saveKey(cid, key) {
  mem.set(cid, key);
  try {
    ls()?.setItem(PREFIX + cid, key);
  } catch {
    /* storage blocked: keep in memory only */
  }
}

export function loadKey(cid) {
  try {
    return ls()?.getItem(PREFIX + cid) ?? mem.get(cid) ?? null;
  } catch {
    return mem.get(cid) ?? null;
  }
}

/** Link that opens a document version with its key pre-filled. */
export function shareLink(docId, version, key) {
  const base = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
  return `${base}#/doc/${docId}?v=${version}&key=${encodeURIComponent(key)}`;
}
