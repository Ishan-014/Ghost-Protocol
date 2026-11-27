# Ghost Protocol — Smart Contracts (Part 1)

`GhostProtocol.sol` anchors document fingerprints on-chain and runs an M-of-N multi-party approval workflow.

## Commands

```bash
npm install
npm test               # 43 unit tests
npm run coverage       # 100% lines / 94% branches
npm run gas            # gas report
npm run node           # local chain on :8545 (keep running)
npm run deploy:local   # writes deployments/localhost.json (+ frontend copy)
npm run seed:local     # demo documents in every status
```

```bash
npm run demo              # narrated terminal demo (needs node + deploy:local)
npm run balance:sepolia   # check the testnet deployer
npm run deploy:sepolia
npm run verify:sepolia    # publish source on Etherscan
```

Sepolia secrets go in Hardhat's config store, outside the repo: `npx hardhat vars set SEPOLIA_RPC_URL`, `SEPOLIA_PRIVATE_KEY` (a throwaway test account) and `ETHERSCAN_API_KEY`. See [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).

## Lifecycle

```
registerDocument ──► Pending ──(M approvals)──► Approved
                       │  └──(any reject)────► Rejected
                       │  └──(deadline passes)► Expired
                       └──(owner revoke)─────► Revoked (terminal)

revise (owner): Approved / Rejected / Expired / Pending ──► new version, Pending, approvals reset
```

## Functions

| Function | Who | What it does |
|---|---|---|
| `registerDocument(hash, cid, title, approvers[], threshold, deadline)` | anyone (becomes owner) | Anchors v1. 1–20 distinct approvers, owner excluded; `deadline` 0 = none |
| `approve(docId)` | approver | One vote per version; reaching the threshold finalizes the document |
| `reject(docId, reason)` | approver | Rejects the current version (reason required) |
| `revise(docId, newHash, newCid, deadline)` | owner | New version, resets approvals |
| `revoke(docId)` | owner | Permanently withdraws the document |
| `markExpired(docId)` | anyone | Persists Expired after the deadline (views already report it) |
| `verify(hash)` | view | `{exists, docId, version, isLatest, status, anchoredAt}` |
| `getDocument`, `getVersions`, `getApprovers`, `getDecisions`, `getDecision`, `isApprover`, `getDocumentsByOwner`, `getDocumentsByApprover` | view | Data for the dashboard and audit pages |

Status enum: `0 Pending, 1 Approved, 2 Rejected, 3 Expired, 4 Revoked`. Decision enum: `0 None, 1 Approved, 2 Rejected`.

## Events (audit trail)

`DocumentRegistered`, `DocumentApproved`, `DocumentRejected`, `DocumentFinalized`, `DocumentRevised`, `DocumentExpired`, `DocumentRevoked`.

## Security notes

- No ether handling and no external calls, so there is no reentrancy surface.
- Custom errors and modifiers enforce access control (owner-only revise/revoke, approver-only voting).
- A hash can be anchored only once across all documents, so every hash maps to exactly one document version.
- Approvals are stored per version, so an old approval can never count toward a revised file.
- Only the hash and the CID are public. The file should be encrypted before upload (Part 2).
- Deadlines use `block.timestamp`, which validators can shift by a few seconds. That's fine at day-level granularity.
