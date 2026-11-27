# Security Analysis

## Assets and goals

| Goal | How it is achieved |
|---|---|
| **Integrity:** a file cannot be altered without detection | SHA-256 fingerprint stored immutably on-chain. Any change gives a different hash |
| **Accountability:** every approval is attributable | approvals are transactions signed by the approver's own key |
| **Non-repudiation of history** | state changes emit events. Old versions and decisions are never deleted |
| **Confidentiality** of the content | AES-256-GCM in the browser. Only ciphertext leaves the device |
| **Correct authorization** | contract-level checks. The UI's own checks only give faster feedback |

## Threat model and mitigations

| Threat | Mitigation |
|---|---|
| Outsider approves a document | `approve`/`reject` revert with `NotApprover` unless the sender is in the approver set |
| Approver votes twice / approves after rejecting | per-version decision map, `AlreadyDecided` |
| Old approvals reused for a modified file | decisions are keyed by version. `revise` resets `approvalCount` |
| Owner approves their own document | `OwnerCannotBeApprover` at registration |
| Duplicate / colliding registrations | each hash can be anchored once (`HashAlreadyRegistered`), so a hash maps to exactly one version |
| Someone else revises or revokes | `onlyOwner` modifier (`NotOwner`) |
| Decisions after the deadline | `DeadlinePassed`. Views report `Expired` automatically |
| Unbounded loops / gas griefing | approver list capped at 20. No loops over unbounded data in write paths |
| Reentrancy | the contract makes **no external calls** and holds no ether, so there is no reentrancy surface |
| Integer overflow | Solidity ≥0.8 checked arithmetic. Counters are bounded (≤20 approvers) |
| Tampered ciphertext on IPFS | AES-GCM authentication tag fails ("wrong key or corrupted file"), and the decrypted plaintext is re-hashed against the on-chain hash |
| Malicious storage gateway serving another file | same re-hash check: a different file cannot match the anchored SHA-256 |
| Key leakage via server logs | the key lives in the URL **fragment** (`#…`), which browsers never send in HTTP requests |
| Phishing / wrong network | the wallet is checked against the deployment's chain id before every transaction |
| Front-running a registration | an attacker who sees the hash in the mempool could register it first. The owner would see `HashAlreadyRegistered`, and the attacker's record would show the attacker as owner. See limitations |

## Static checks

- 43 unit tests cover every function, every custom error and the edge cases (deadline boundary, 20-approver maximum, revoke after approve, approval reset on revision): 100% statements and lines, 94% branches.
- Custom errors instead of revert strings (cheaper, and decodable in the UI).
- Compiler 0.8.24 with optimizer + `viaIR`. No inline assembly. No `delegatecall`, `selfdestruct` or `tx.origin`.

## Known limitations (honest list for the report)

1. **Metadata is public.** Titles, addresses, timestamps and rejection reasons are visible on-chain. Use neutral titles for sensitive documents.
2. **Key distribution is manual.** Share links must be sent over a private channel, and anyone holding the link can decrypt. A future version could wrap the key for each approver's public key (ECIES).
3. **Front-running a hash.** Registering `keccak(hash, owner)` commitments, or a commit–reveal step, would bind the hash to its owner.
4. **Timestamps.** `block.timestamp` can be nudged by a few seconds. That's fine for day-scale deadlines, not for second-precision ones.
5. **Local storage mode** keeps blobs in one browser. Multi-device use needs IPFS (Pinata) configured.
6. **No upgradeability by design.** A bug fix means deploying a new contract. That's the trade-off for immutability.
7. **Approver set is fixed** per document. Changing approvers means a new document.
