# Ghost Protocol: A Blockchain-Based Multi-Party Document Integrity and Approval System

*Course project report: Blockchain Technology*

---

## Abstract

Organizations routinely need several parties to sign off on a document (contracts, policies, budgets, certificates), and later need to prove that the approved document is exactly the one in hand. Centralized e-signature services keep that evidence in a database the operator controls. **Ghost Protocol** moves the evidence to a public blockchain while keeping the content private. The browser computes a SHA-256 fingerprint of the file and encrypts the file with AES-256-GCM before storing it off-chain. Only the fingerprint and a storage pointer are anchored in an Ethereum smart contract, which enforces an **M-of-N multi-party approval** workflow with deadlines, versioned revisions, revocation and a complete event-based audit trail. Anyone can verify a file without a wallet: any modification, even a single byte, is detected. The system consists of a Solidity contract (43 unit tests, 100% line coverage) and a React dApp, demonstrated on a local Hardhat network and deployable to the Sepolia testnet.

## 1. Introduction

### 1.1 Problem

- **Integrity:** after a document is approved, how can a third party confirm the copy they received is unchanged?
- **Accountability:** who approved what, and when, without trusting a single administrator's database?
- **Confidentiality:** the evidence must be public and permanent, but the document content must not be.

### 1.2 Objectives

1. Anchor tamper-evident fingerprints of documents on a blockchain.
2. Enforce configurable M-of-N approvals by a fixed approver set, with optional deadlines.
3. Support revisions without losing the history of earlier versions and decisions.
4. Keep contents confidential through client-side encryption and off-chain storage.
5. Provide public, wallet-free verification and a human-readable audit trail.

### 1.3 Why a blockchain?

The approval record is shared by mutually distrusting parties (owner, approvers, verifiers). A public chain gives an append-only log that no single party can rewrite. Smart-contract rules (who may approve, when the threshold is reached) are executed identically for everyone, and every action is signed with the actor's own key.

## 2. Background

- **Cryptographic hash (SHA-256):** a fixed 256-bit fingerprint. Finding two files with the same hash is computationally infeasible, so a matching hash proves identical content.
- **Smart contract:** a program on Ethereum whose state changes only through signed transactions that every node validates.
- **Events/logs:** cheap, indexed records emitted by contracts and readable by anyone. They form the audit trail.
- **AES-256-GCM:** authenticated symmetric encryption. Decryption fails if a single bit of the ciphertext changes.
- **IPFS:** content-addressed storage. A file's address (CID) is derived from its bytes.

## 3. System design

See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams.

### 3.1 Architecture

Three layers:

1. **Smart contract** (`GhostProtocol.sol`): the single source of truth for documents, versions, approvers, decisions and status.
2. **Client** (React + ethers.js): hashing, encryption, storage, wallet interaction and verification all happen in the user's browser.
3. **Off-chain storage:** IPFS via Pinata (or IndexedDB in local demo mode) holds only ciphertext.

### 3.2 Data split

On-chain: hash, pointer, title, owner, approvers, threshold, deadline, decisions, reasons and timestamps. Off-chain: the encrypted file, including its encrypted file name. The decryption key travels in the URL fragment of a share link.

### 3.3 Document lifecycle

`Pending → Approved | Rejected | Expired`. `revise` returns any non-revoked document to Pending as a new version with approvals reset. `revoke` is terminal. Expiry is computed in views as soon as the deadline passes and can be persisted with `markExpired`.

### 3.4 Key design decisions

| Decision | Reason |
|---|---|
| Store only the hash, not the file | storage cost and privacy |
| Per-version decisions | an approval can never carry over to a modified file |
| One hash → one version, globally | unambiguous verification lookup |
| Owner can't be an approver | prevents self-approval |
| `docId` first indexed event topic | the full history comes from a single log query |
| Custom errors | lower gas, and the UI decodes them into readable messages |
| No external calls, no ether held | removes reentrancy and fund-loss risk entirely |
| Hash-based routing in the dApp | keeps keys in the URL fragment and allows static hosting |

## 4. Implementation

### 4.1 Smart contract

Solidity 0.8.24, optimizer and `viaIR`, Hardhat 2.

| Function | Access | Purpose |
|---|---|---|
| `registerDocument(hash, cid, title, approvers[], threshold, deadline)` | anyone | create a document (v1) |
| `approve(docId)` | approver | approve the current version. Finalizes at the threshold |
| `reject(docId, reason)` | approver | reject the current version |
| `revise(docId, hash, cid, deadline)` | owner | new version, approvals reset |
| `revoke(docId)` | owner | permanently withdraw |
| `markExpired(docId)` | anyone | persist expiry after the deadline |
| `verify(hash)` | view | document, version, latest?, status, time |
| `getDocument`, `getVersions`, `getDecisions`, … | view | data for the UI |

### 4.2 Client

- `services/crypto.js`: Web Crypto SHA-256 and AES-256-GCM, with the blob format `GP|v1|IV|ciphertext(header‖file)`.
- `services/storage.js`: Pinata upload and gateway download, with an IndexedDB fallback.
- `services/ghost.js`: every contract interaction, chunked event retrieval, the verification report, and error translation.
- Pages: Dashboard, New Document, Document (decisions, versions, file, audit trail) and Verify.
- A development-only wallet that uses the local node's unlocked test accounts, for demos without MetaMask.

## 5. Testing and results

### 5.1 Automated tests

| Suite | Tests | Result |
|---|---|---|
| Contract unit tests (Mocha/Chai) | 43 | all pass. 100% statements/lines/functions, 94% branches |
| Crypto unit tests (Vitest) | 6 | all pass: known vector, round-trip, wrong key, tampered ciphertext |
| Service integration tests (Vitest, live local node) | 6 | all pass: full lifecycle, audit trail, every verification verdict |

Contract tests cover every custom error, the deadline boundary (exactly at the deadline vs. one second after), the 20-approver maximum, approval reset on revision, and an end-to-end demo scenario.

### 5.2 Manual end-to-end test (browser)

Owner registered a 2-of-3 document → approver 1 approved → approver 2 opened the share link, decrypted the file (integrity check passed) and approved, so the status became Approved → owner uploaded v2 → approver 3 rejected it with a reason → owner uploaded v3 → the Verify page reported v1 as "authentic, older version, previously approved", and a modified file as "not found: possibly tampered".

### 5.3 Gas costs (Hardhat, optimizer on)

| Operation | Gas (approx.) |
|---|---|
| Deploy contract | 1.84M |
| `registerDocument` (1 approver) | 359k |
| `registerDocument` (3 approvers) | 505k |
| `registerDocument` (20 approvers, maximum) | 2.12M |
| `approve` | 57k–63k |
| `reject` | 58k |
| `revise` | 153k |
| `revoke` | 32k |
| `markExpired` | 31k |
| `verify` and other views | free (no transaction) |

Registration cost is dominated by new storage slots (approver flags, index arrays, the title string). It's paid once per document. Each approval is cheap.

## 6. Security analysis

Summarized from [SECURITY.md](SECURITY.md): authorization is enforced in the contract (approver set, owner-only operations, one decision per version), the contract has no reentrancy surface, encrypted blobs are authenticated by AES-GCM, and decrypted files are re-checked against the on-chain hash. Known limitations are public metadata, manual key distribution, theoretical hash front-running, and timestamp precision.

## 7. Limitations and future work

- **Key wrapping per approver** (ECIES with each approver's public key) instead of share links.
- **Off-chain signatures (EIP-712):** approvers sign for free and one relayer submits a batch, which lowers cost.
- **Commit–reveal registration** to prevent front-running of hashes.
- **Approver management:** add or remove approvers through a governance vote.
- **Layer-2 deployment** (Optimism, Arbitrum, Base) for roughly 10–50× cheaper transactions.
- **NFT certificate** minted to the owner when a document is finalized.
- **Indexer** (The Graph) for fast dashboards over many documents.

## 8. Conclusion

Ghost Protocol shows that a small, auditable smart contract can provide strong integrity and accountability guarantees for multi-party document approval, while client-side cryptography keeps the documents themselves private. The blockchain stores only what must be trusted by everyone (fingerprints, rules and signed decisions) and leaves everything else off-chain. The result is a verifiable approval record that no single party, including the system's operators, can alter.

## Appendix A: How to run

See the root [README](../README.md) and [NEXT_STEPS.md](../NEXT_STEPS.md).

## Appendix B: Repository layout

```
contracts/contracts/GhostProtocol.sol   smart contract
contracts/test/                         43 unit tests
contracts/scripts/                      deploy, seed, demo, balance, Etherscan verification
frontend/src/services/                  crypto, storage, keys, contract service
frontend/src/pages/                     Dashboard, NewDocument, DocumentPage, Verify
frontend/tests/                         crypto + integration tests
docs/                                   architecture, security, deployment, demo, this report
```
