// Contract service: the only module that talks to GhostProtocol.sol.
// Pages call these functions and never touch ethers, storage or crypto directly.
import { Contract, JsonRpcProvider, Network, getAddress, isAddress, isHexString, toBeHex, zeroPadValue } from "ethers";
import { deployment, RPC_URL, CHAIN_ID } from "../lib/config.js";
import { hashFile, generateKey, exportKey, importKey, encryptFile, decryptFile, sha256Hex } from "./crypto.js";
import { uploadBlob, downloadBlob } from "./storage.js";
import { saveKey } from "./keys.js";

export const STATUS = ["Pending", "Approved", "Rejected", "Expired", "Revoked"];
export const DECISION = ["None", "Approved", "Rejected"];
export const MAX_APPROVERS = 20;

// ---- contract handles ------------------------------------------------

let readProvider;
export function getReadProvider() {
  if (!readProvider) {
    // cacheTimeout -1: ethers otherwise re-serves identical requests for 250 ms,
    // which shows stale data right after a transaction.
    readProvider = new JsonRpcProvider(RPC_URL, Network.from(CHAIN_ID), {
      staticNetwork: Network.from(CHAIN_ID),
      cacheTimeout: -1,
    });
  }
  return readProvider;
}

function requireDeployment() {
  if (!deployment) throw new Error("Contract not deployed for this network. Run the deploy script in contracts/.");
  return deployment;
}

export function getReadContract() {
  const d = requireDeployment();
  return new Contract(d.address, d.abi, getReadProvider());
}

export function getWriteContract(signer) {
  const d = requireDeployment();
  return new Contract(d.address, d.abi, signer);
}

// ---- shaping ----------------------------------------------------------

function toDocument(v) {
  return {
    id: Number(v.id),
    owner: v.owner,
    title: v.title,
    threshold: Number(v.threshold),
    approvalCount: Number(v.approvalCount),
    status: STATUS[Number(v.status)],
    createdAt: Number(v.createdAt),
    deadline: Number(v.deadline),
    currentVersion: Number(v.currentVersion),
    currentHash: v.currentHash,
    currentCid: v.currentCid,
    approvers: [...v.approvers],
  };
}

// ---- reads ---------------------------------------------------------------

export async function fetchDocument(id) {
  return toDocument(await getReadContract().getDocument(id));
}

export async function fetchDocuments(ids) {
  const docs = await Promise.all(ids.map((id) => fetchDocument(Number(id))));
  return docs.sort((a, b) => b.id - a.id);
}

export async function fetchOwnedDocuments(address) {
  return fetchDocuments(await getReadContract().getDocumentsByOwner(address));
}

export async function fetchApproverDocuments(address) {
  return fetchDocuments(await getReadContract().getDocumentsByApprover(address));
}

export async function fetchVersions(id) {
  const versions = await getReadContract().getVersions(id);
  return versions.map((v, i) => ({ version: i + 1, hash: v.hash, cid: v.cid, timestamp: Number(v.timestamp) }));
}

/** Decisions of each approver on one version: [{ approver, decision }] */
export async function fetchDecisions(id, version) {
  const [approvers, decisions] = await getReadContract().getDecisions(id, version);
  return approvers.map((a, i) => ({ approver: a, decision: DECISION[Number(decisions[i])] }));
}

export async function fetchMyDecision(id, version, address) {
  return DECISION[Number(await getReadContract().getDecision(id, version, address))];
}

export async function verifyHash(hash) {
  const r = await getReadContract().verify(hash);
  return {
    exists: r.exists,
    docId: Number(r.docId),
    version: Number(r.version),
    isLatest: r.isLatest,
    status: STATUS[Number(r.status)],
    anchoredAt: Number(r.anchoredAt),
  };
}

/** All contract events for one document, oldest first (the audit trail). */
// Public RPCs cap eth_getLogs ranges, so long histories are read in chunks.
const LOG_CHUNK = 45_000;

export async function fetchEvents(id) {
  const c = getReadContract();
  const provider = getReadProvider();
  const from = deployment?.deployBlock ?? 0;
  const latest = await provider.getBlockNumber();
  // Every Ghost Protocol event has docId as its first indexed parameter,
  // so one topic filter returns the document's whole history.
  const topics = [null, zeroPadValue(toBeHex(id), 32)];
  // getBlockNumber() is cached briefly by ethers, so the final chunk always
  // runs to "latest" to include transactions mined a moment ago.
  const ranges = [];
  for (let start = from; start <= latest; start += LOG_CHUNK) {
    const end = start + LOG_CHUNK - 1;
    ranges.push([start, end >= latest ? "latest" : end]);
  }
  if (ranges.length === 0) ranges.push([from, "latest"]);
  const logs = (
    await Promise.all(ranges.map(([fromBlock, toBlock]) => provider.getLogs({ address: deployment.address, topics, fromBlock, toBlock })))
  ).flat();

  const events = logs
    .map((log) => {
      const parsed = c.interface.parseLog(log);
      if (!parsed) return null;
      return {
        name: parsed.name.replace(/^Document/, ""),
        args: parsed.args.toObject(),
        blockNumber: log.blockNumber,
        logIndex: log.index,
        txHash: log.transactionHash,
      };
    })
    .filter(Boolean);
  events.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
  const blocks = new Map();
  await Promise.all(
    [...new Set(events.map((e) => e.blockNumber))].map(async (n) => blocks.set(n, (await getReadProvider().getBlock(n)).timestamp)),
  );
  return events.map((e) => ({ ...e, timestamp: blocks.get(e.blockNumber) }));
}

// ---- verification (public, no wallet needed) ---------------------------------

export const isBytes32 = (v) => isHexString(v, 32);

/**
 * Everything the Verify page shows for one SHA-256 hash.
 * verdict: "authentic" | "superseded" | "pending" | "rejected" | "expired" | "revoked" | "unknown"
 */
export async function getVerificationReport(hash) {
  const h = hash.toLowerCase();
  const match = await verifyHash(h);
  if (!match.exists) return { hash: h, exists: false, verdict: "unknown" };

  const [doc, decisions, events] = await Promise.all([
    fetchDocument(match.docId),
    fetchDecisions(match.docId, match.version),
    fetchEvents(match.docId),
  ]);
  // When each approver signed this version.
  const signedAt = Object.fromEntries(
    events
      .filter((e) => (e.name === "Approved" || e.name === "Rejected") && Number(e.args.version) === match.version)
      .map((e) => [e.args.approver.toLowerCase(), { time: e.timestamp, txHash: e.txHash, reason: e.args.reason }]),
  );
  const finalized = events.find((e) => e.name === "Finalized" && Number(e.args.version) === match.version);

  let verdict;
  if (doc.status === "Revoked") verdict = "revoked";
  else if (!match.isLatest) verdict = "superseded";
  else verdict = { Approved: "authentic", Pending: "pending", Rejected: "rejected", Expired: "expired" }[doc.status];

  return {
    hash: h,
    exists: true,
    verdict,
    match,
    doc,
    approvedAt: finalized?.timestamp ?? null,
    wasApproved: !!finalized,
    decisions: decisions.map((d) => ({ ...d, ...signedAt[d.approver.toLowerCase()] })),
    events,
  };
}

// ---- validation (mirrors the contract's checks for instant feedback) -------

export function validateApprovers(list, owner) {
  const cleaned = list.map((a) => a.trim()).filter(Boolean);
  if (cleaned.length === 0) return { error: "Add at least one approver." };
  if (cleaned.length > MAX_APPROVERS) return { error: `At most ${MAX_APPROVERS} approvers.` };
  const seen = new Set();
  const out = [];
  for (const a of cleaned) {
    if (!isAddress(a)) return { error: `Not a valid address: ${a}` };
    const addr = getAddress(a);
    if (owner && addr === getAddress(owner)) return { error: "You (the owner) cannot be an approver." };
    if (seen.has(addr)) return { error: `Duplicate approver: ${addr}` };
    seen.add(addr);
    out.push(addr);
  }
  return { approvers: out };
}

// ---- writes ----------------------------------------------------------------

async function prepareUpload(file, onStep) {
  onStep?.("hash");
  const { bytes, hash } = await hashFile(file);
  const existing = await verifyHash(hash);
  if (existing.exists) {
    throw new Error(`This exact file is already anchored as document #${existing.docId} (version ${existing.version}).`);
  }
  onStep?.("encrypt");
  const key = await generateKey();
  const keyStr = await exportKey(key);
  const blob = await encryptFile(bytes, key, { name: file.name, type: file.type });
  onStep?.("upload");
  const cid = await uploadBlob(blob, hash.slice(2, 18));
  saveKey(cid, keyStr);
  return { hash, cid, key: keyStr };
}

async function send(txPromise, onStep) {
  onStep?.("sign");
  const tx = await txPromise;
  onStep?.("mine");
  const receipt = await tx.wait();
  onStep?.("done");
  return receipt;
}

/**
 * Hash, encrypt, upload and anchor a new document.
 * onStep receives: hash → encrypt → upload → sign → mine → done
 */
export async function registerDocument({ file, title, approvers, threshold, deadline = 0 }, signer, onStep) {
  const up = await prepareUpload(file, onStep);
  const c = getWriteContract(signer);
  const receipt = await send(c.registerDocument(up.hash, up.cid, title, approvers, threshold, deadline), onStep);
  const log = receipt.logs.map((l) => c.interface.parseLog(l)).find((l) => l?.name === "DocumentRegistered");
  return { ...up, docId: Number(log.args.docId), txHash: receipt.hash, version: 1 };
}

export async function reviseDocument({ docId, file, deadline = 0 }, signer, onStep) {
  const up = await prepareUpload(file, onStep);
  const c = getWriteContract(signer);
  const receipt = await send(c.revise(docId, up.hash, up.cid, deadline), onStep);
  const log = receipt.logs.map((l) => c.interface.parseLog(l)).find((l) => l?.name === "DocumentRevised");
  return { ...up, docId, version: Number(log.args.version), txHash: receipt.hash };
}

export const approveDocument = (docId, signer, onStep) => send(getWriteContract(signer).approve(docId), onStep);
export const rejectDocument = (docId, reason, signer, onStep) => send(getWriteContract(signer).reject(docId, reason), onStep);
export const revokeDocument = (docId, signer, onStep) => send(getWriteContract(signer).revoke(docId), onStep);
export const markExpired = (docId, signer, onStep) => send(getWriteContract(signer).markExpired(docId), onStep);

/**
 * Download, decrypt and integrity-check one version.
 * @returns {{ blob: Blob, name: string, hashMatches: boolean }}
 */
export async function downloadVersion({ cid, hash }, keyStr) {
  const key = await importKey(keyStr);
  const encrypted = await downloadBlob(cid);
  const { bytes, name, type } = await decryptFile(encrypted, key);
  const hashMatches = (await sha256Hex(bytes)) === hash.toLowerCase();
  return { blob: new Blob([bytes], { type }), name, hashMatches };
}

// ---- errors ----------------------------------------------------------------

const FRIENDLY = {
  InvalidHash: "The file hash is empty.",
  HashAlreadyRegistered: "This exact file is already anchored on-chain.",
  InvalidApprovers: "The approver list is invalid (1–20 non-zero addresses).",
  DuplicateApprover: "The same approver is listed twice.",
  OwnerCannotBeApprover: "The owner cannot be an approver.",
  InvalidThreshold: "The threshold must be between 1 and the number of approvers.",
  InvalidDeadline: "The deadline must be in the future.",
  DocumentNotFound: "Document not found.",
  NotOwner: "Only the document owner can do this.",
  NotApprover: "Your account is not an approver of this document.",
  AlreadyDecided: "You have already decided on this version.",
  NotPending: "The document is no longer open for decisions.",
  DeadlinePassed: "The approval deadline has passed.",
  DeadlineNotPassed: "The deadline has not passed yet.",
  EmptyReason: "Please give a reason for rejecting.",
};

/** Turn a wallet / RPC / contract error into one readable sentence. */
export function explainError(err) {
  if (!err) return "Unknown error.";
  if (err.code === "ACTION_REJECTED" || err.info?.error?.code === 4001 || err.code === 4001) {
    return "Transaction rejected in your wallet.";
  }
  let name = err.revert?.name;
  if (!name && deployment) {
    const iface = getReadContract().interface;
    for (const data of [err.data, err.info?.error?.data, err.info?.error?.data?.data, err.error?.data]) {
      if (typeof data !== "string") continue;
      try {
        name = iface.parseError(data)?.name;
        if (name) break;
      } catch {
        /* not a contract error */
      }
    }
  }
  if (name && FRIENDLY[name]) return FRIENDLY[name];
  if (err.code === "NETWORK_ERROR" || /failed to fetch|ECONNREFUSED/i.test(err.message || "")) {
    return "Cannot reach the blockchain node. Is it running?";
  }
  return err.shortMessage || err.reason || err.message || String(err);
}
