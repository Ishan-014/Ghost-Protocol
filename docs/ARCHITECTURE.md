# Architecture

## Components

```mermaid
flowchart LR
  subgraph Browser["Browser (React dApp)"]
    UI[Pages<br/>Dashboard · New · Document · Verify]
    SVC[services/ghost.js<br/>contract service]
    CR[services/crypto.js<br/>SHA-256 · AES-256-GCM]
    ST[services/storage.js]
    KS[services/keys.js<br/>keys + share links]
    UI --> SVC
    SVC --> CR
    SVC --> ST
    SVC --> KS
  end
  W[MetaMask<br/>signs transactions]
  RPC[(JSON-RPC node<br/>Hardhat / Sepolia)]
  SC[[GhostProtocol.sol]]
  IPFS[(IPFS via Pinata<br/>or IndexedDB)]

  SVC -- write tx --> W --> RPC
  SVC -- reads, events --> RPC
  RPC --- SC
  ST -- encrypted blob --> IPFS
```

**Design rule:** pages never touch ethers, storage or crypto directly. Everything goes through `services/ghost.js`, so the UI could be replaced without touching blockchain code.

## What lives where

| Data | Location | Public? |
|---|---|---|
| SHA-256 of each version | contract storage | yes |
| Pointer (CID) to the encrypted file | contract storage | yes |
| Title, owner, approvers, threshold, deadline | contract storage | yes |
| Decisions and rejection reasons | contract storage + events | yes |
| File contents and file name | AES-GCM ciphertext on IPFS | no (encrypted) |
| Decryption key | owner's browser; share link fragment | only to people given the link |

## Anchoring a document

```mermaid
sequenceDiagram
  actor O as Owner
  participant B as Browser
  participant S as IPFS / IndexedDB
  participant M as MetaMask
  participant C as GhostProtocol
  O->>B: choose file, approvers, M-of-N, deadline
  B->>B: h = SHA-256(file)
  B->>C: verify(h) — refuse duplicates early
  B->>B: k = new AES-256 key; blob = AES-GCM(k, header‖file)
  B->>S: store blob → cid
  B->>M: registerDocument(h, cid, title, approvers, M, deadline)
  M->>C: signed transaction
  C-->>B: DocumentRegistered(docId…)
  B-->>O: share link  …#/doc/{id}?v=1&key={k}
```

## Approving and verifying

```mermaid
sequenceDiagram
  actor A as Approver
  actor V as Verifier (anyone)
  participant B as Browser
  participant S as Storage
  participant C as GhostProtocol
  A->>B: open share link (key in URL fragment)
  B->>S: fetch blob(cid)
  B->>B: decrypt with k, check SHA-256 == on-chain hash
  A->>C: approve(docId) or reject(docId, reason)
  C-->>C: approvals ≥ M → status Approved, emit DocumentFinalized
  V->>B: drop file on Verify page
  B->>B: h' = SHA-256(file)   (file never leaves the browser)
  B->>C: verify(h'), getDocument, getDecisions, logs(docId)
  C-->>B: version, status, signatures, audit trail → verdict
```

## Contract state machine

```mermaid
stateDiagram-v2
  [*] --> Pending: registerDocument
  Pending --> Approved: approve() reaches threshold
  Pending --> Rejected: reject(reason)
  Pending --> Expired: deadline passes (markExpired persists it)
  Approved --> Pending: revise (new version)
  Rejected --> Pending: revise
  Expired --> Pending: revise
  Pending --> Pending: revise
  Pending --> Revoked: revoke
  Approved --> Revoked: revoke
  Rejected --> Revoked: revoke
  Expired --> Revoked: revoke
  Revoked --> [*]
```

## Contract storage layout (simplified)

```
documentCount
_docs[docId]                    → { owner, title, threshold, approvalCount, status, createdAt, deadline, currentVersion }
_versions[docId][]              → { hash, cid, timestamp }
_approvers[docId][]             → address[]
_isApprover[docId][addr]        → bool
_decisions[docId][version][addr]→ None | Approved | Rejected
_hashToDoc[hash], _hashToVersion[hash]   → O(1) verification lookup
_ownerDocs[addr][], _approverDocs[addr][] → dashboard indexes
```

Decisions are keyed by **version**, so an approval of v1 can never be counted toward v2.

## Events (audit trail)

Every event has `docId` as its first indexed topic, so a document's whole history is a single `eth_getLogs` filter (`topics: [null, docId]`). The frontend reads it in 45k-block chunks to stay within public RPC limits.

| Event | Emitted by |
|---|---|
| `DocumentRegistered(docId, owner, hash, cid, title, threshold, approvers, deadline)` | registerDocument |
| `DocumentApproved(docId, version, approver, approvalCount)` | approve |
| `DocumentRejected(docId, version, approver, reason)` | reject |
| `DocumentFinalized(docId, version, hash)` | approve (threshold reached) |
| `DocumentRevised(docId, version, hash, cid, deadline)` | revise |
| `DocumentExpired(docId, version)` | markExpired |
| `DocumentRevoked(docId, version)` | revoke |

## Verify-page verdicts

| Verdict | Condition |
|---|---|
| Authentic and approved | hash is the current version and status is Approved |
| Approval in progress | current version, Pending |
| Older version | hash matches a superseded version (shows whether it had been approved) |
| Rejected / Expired / Revoked | document status |
| Not found: possibly tampered | no document has this hash |
