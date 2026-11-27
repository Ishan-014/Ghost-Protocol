# Presentation Demo (about 5 minutes)

## Before class

```bash
cd contracts && npm run node              # keep running
cd contracts && npm run deploy:local
cd frontend  && npm run dev
```

- Open `http://localhost:5173/?devwallet=1` (no MetaMask needed; the yellow switcher picks the account).
- Prepare a small PDF, e.g. `contract.pdf`, plus a copy `contract-edited.pdf` with one character changed.
- Backup if the UI misbehaves: `cd contracts && npm run demo` runs the whole story in the terminal.

## Script

| # | Account | Action | What to say |
|---|---|---|---|
| 1 | Dev #0 (Owner) | **New document** → drop `contract.pdf` | "The SHA-256 appears immediately. It's computed in the browser and the file is never uploaded in plain form." |
| 2 | Dev #0 | Title *Service Agreement*. Approvers: Dev #1, #2, #3 addresses. **2 of 3**. Submit | Point at the steps: hash → encrypt → store → sign → mined. "Only the hash and an encrypted-file pointer go on-chain." |
| 3 | Dev #0 | Copy the **share link** | "The key is after the `#`. Browsers never send that part to a server." |
| 4 | Dev #1 | Switch account → **Dashboard** shows *Awaiting my decision* → open doc → **Download & decrypt** | "Integrity check passed: the decrypted file matches the on-chain hash." |
| 5 | Dev #1 | **Approve** | 1/2 approvals |
| 6 | Dev #4 | Switch to a non-approver and open the doc | No approve button. The contract would revert with `NotApprover` anyway. |
| 7 | Dev #2 | **Approve** | Status flips to **Approved** (threshold reached, `DocumentFinalized` event) |
| 8 | anyone | **Verify** → drop `contract.pdf` | Green: *Authentic and approved*, signatures with times, audit trail |
| 9 | anyone | **Verify** → drop `contract-edited.pdf` | Red: *Not found: possibly tampered*. "One character changed, a completely different hash." |
| 10 | Dev #0 | Document page → **Upload new version** → `contract-edited.pdf` | Approvals reset. Verifying the *original* file now says "older version, which had been approved". |

## Likely questions

- **Why not store the file on-chain?** Cost (about 20k gas per 32 bytes) and privacy: chain data is public forever.
- **What if IPFS loses the file?** The hash on-chain still proves what the file *was*. Anyone who has a copy can verify it. Pinning keeps it available.
- **Can the owner fake approvals?** No. Each approval is a transaction signed by the approver's own key, and the owner can't be an approver.
- **Can approvals be edited later?** No. Decisions are per-version and append-only, and events keep the full history.
- **Gas cost?** Register ≈ 360k gas with 1 approver, ≈ 505k with 3 (it grows per approver). Approve ≈ 59k. Reject ≈ 58k. Revise ≈ 153k.
