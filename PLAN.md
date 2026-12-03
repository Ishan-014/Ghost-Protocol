# Ghost Protocol — Project Plan

**A Blockchain-Based Multi-Party Document Integrity and Approval System**

## Concept

- A document's **SHA-256 hash** is anchored on-chain; the file itself is AES-encrypted and stored off-chain (IPFS). Only fingerprints live on the blockchain — the content stays a "ghost".
- The owner names N approver wallets and a threshold M (M-of-N) plus a deadline.
- Approvers approve or reject on-chain. M approvals → **Approved**; any rejection or a passed deadline → **Rejected / Expired**.
- Revising a document creates a new version, resets approvals, and keeps the full version history on-chain.
- Anyone can verify a file: re-hash it in the browser and look it up on-chain. One changed byte → "not found / tampered".

## Tech stack

| Layer | Choice |
|---|---|
| Smart contract | Solidity 0.8.24, Hardhat 2, OpenZeppelin 5 |
| Tests | Mocha/Chai via hardhat-toolbox, solidity-coverage, gas reporter |
| Frontend | React + Vite, ethers.js v6, MetaMask |
| Storage / crypto | IPFS (Pinata or local node), Web Crypto (SHA-256, AES-GCM) |
| Networks | Local Hardhat node → Sepolia testnet |

## Status

- [x] Part 1: smart contract (43 tests, 100% line coverage)
- [x] Part 2: dApp frontend + encrypted storage (flows checked in the browser)
- [x] Part 3: Verify page, audit timeline, Sepolia/Etherscan tooling, terminal demo, docs (12 frontend tests)
- [x] End-to-end demo on the local Hardhat network
- [ ] Optional: Sepolia deployment (needs an RPC URL, a funded testnet key and optionally Pinata). See docs/DEPLOYMENT.md

## Part 1 — Smart contract layer (`contracts/`)

- `GhostProtocol.sol`: document registry, M-of-N approval state machine, rejection with reason, deadline expiry, versioned revisions, hash → document lookup, events as the audit trail.
- Full unit test suite (happy paths, access control, edge cases), coverage and gas reports.
- Deploy script (local + Sepolia), ABI export for the frontend, a seed script with demo data.

**Done when:** `npx hardhat test` passes and coverage is high on the contract.

## Part 2 — dApp frontend + storage (`frontend/`)

- Service layer: hashing, AES-GCM encryption, IPFS upload/fetch, typed contract wrapper.
- Pages: wallet connect, dashboard (my documents / pending approvals), upload with approvers & threshold, document detail with approve/reject/revise, download & decrypt.

**Done when:** the full flow works in the browser against the local Hardhat node.

## Part 3 — Verification, audit, deployment and docs

- Public Verify page (drop a file → authentic / tampered, status, approvers, timestamps).
- Audit timeline built from contract events.
- Sepolia deployment, end-to-end demo script, README, architecture diagrams, security notes and report material.

**Done when:** the demo scenario runs end to end (locally; Sepolia optional).

## Demo scenario

3 MetaMask accounts → owner uploads a PDF requiring 2-of-3 → two approve → status Approved → change one byte of the PDF → the Verify page flags it as tampered.
