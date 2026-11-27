# 👻 Ghost Protocol

**A blockchain-based multi-party document integrity and approval system.**

A document's SHA-256 fingerprint is anchored on Ethereum, while the file itself stays encrypted off-chain. A fixed group of approvers signs it on-chain under an M-of-N rule. Anyone can later drop the file into the Verify page: if even one byte changed, it no longer matches.

| | |
|---|---|
| Smart contract | Solidity 0.8.24 · Hardhat · [contracts/](contracts/) |
| dApp | React + Vite · ethers v6 · MetaMask · [frontend/](frontend/) |
| Storage | AES-256-GCM in the browser → IPFS (Pinata) or local IndexedDB |
| Tests | 43 contract tests (100% line coverage) · 12 frontend tests |

## Quick start (local)

```bash
cd contracts && npm install && npm run node          # terminal 1: local chain
cd contracts && npm run deploy:local                 # terminal 2: deploy + copy ABI to frontend
cd frontend  && npm install && npm run dev           # terminal 3: http://localhost:5173
```

Open **http://localhost:5173/?devwallet=1** to use Hardhat's test accounts without MetaMask (the switcher is in the top bar), or connect MetaMask to `http://127.0.0.1:8545`, chain 31337.

Terminal-only demo: `cd contracts && npm run demo`.

## Features

- **Anchor:** hash, encrypt and store a file, then register it with approvers, a threshold and an optional deadline.
- **Approve / reject:** one signed vote per approver per version. Rejections carry a public reason.
- **Revise:** a new version resets approvals. Every past version stays verifiable.
- **Revoke / expire:** the owner withdraws a document, or the deadline passes.
- **Verify (public, no wallet):** drop a file or paste a hash to get a verdict, the signatures and the full audit trail.
- **Audit trail:** a timeline built only from contract events, with links to the block explorer.
- **Share links:** the decryption key travels in the URL fragment, which is never sent to a server.

## Repository

```
contracts/   GhostProtocol.sol, tests, deploy / seed / demo / Etherscan scripts
frontend/    React dApp: services/ (crypto, storage, contract), pages/, components/
docs/        ARCHITECTURE.md · SECURITY.md · DEMO.md · DEPLOYMENT.md · REPORT.md
PLAN.md      project plan and status
NEXT_STEPS.md  what's left: Sepolia deployment, final demo, submission checklist
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): components, data flow, contract state machine
- [Security analysis](docs/SECURITY.md): threat model, mitigations, limitations
- [Deployment to Sepolia](docs/DEPLOYMENT.md)
- [Demo script](docs/DEMO.md): a 5-minute presentation run
- [Project report](docs/REPORT.md): material for the course submission
