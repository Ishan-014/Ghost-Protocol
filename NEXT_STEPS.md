# Next Steps: Ghost Protocol

Where the project stands and what to do to finish, deploy and present it.

_Last updated: 27 Nov 2026_

---

## 1. Current status

| Part | Status | Check |
|---|---|---|
| Smart contract (`contracts/`) | ✅ Done | 43 tests passing, 100% line coverage |
| dApp frontend (`frontend/`) | ✅ Done | Production build (`npm run build`) succeeds |
| Verify page, audit trail, share links | ✅ Done | Unit tests passing |
| Documentation (`docs/`) | ✅ Done | Architecture, security, deployment, demo, report |
| Local deployment (Hardhat node) | ✅ Done | `contracts/deployments/localhost.json` |
| **Sepolia testnet deployment** | ❌ **Not done** | Needs your RPC URL and a funded test key |
| **End-to-end demo on Sepolia** | ❌ **Not done** | Depends on the Sepolia deployment |

**In short:** all the code is written. What's left is deploying to the public testnet and running the final demo there.

---

## 2. Requirements

| Tool | Version | Notes |
|---|---|---|
| Node.js | 18 or newer (tested on 24) | https://nodejs.org |
| npm | comes with Node | |
| Git | any | to clone or push |
| MetaMask | browser extension | optional for local runs (dev wallet works); required for Sepolia |

After cloning, install dependencies in both folders (they aren't committed):

```bash
cd contracts && npm install
cd ../frontend && npm install
```

---

## 3. Run it locally

Use three terminals:

```bash
# Terminal 1: local blockchain (leave it running)
cd contracts
npm run node

# Terminal 2: deploy the contract and copy the ABI and address to the frontend
cd contracts
npm run deploy:local
npm run seed:local        # optional: demo documents

# Terminal 3: the web app
cd frontend
npm run dev
```

Open **http://localhost:5173/?devwallet=1**. This uses Hardhat's built-in test accounts (switch between them in the top bar), so MetaMask isn't needed.

To use MetaMask locally, add the network `http://127.0.0.1:8545` with chain ID `31337` and import one of the private keys that `npm run node` prints. **Those keys are public. Never send real funds to them.**

Terminal-only demo (with the node running and the contract deployed):

```bash
cd contracts
npm run demo
```

> Every time you restart `npm run node`, the chain starts empty. Run `npm run deploy:local` again afterwards.

---

## 4. Verify everything still works

Run these before a submission or a demo.

```bash
# Contract tests: expect "43 passing"
cd contracts
npx hardhat test
npm run coverage            # optional coverage report → contracts/coverage/index.html

# Frontend tests: start the node and deploy first (section 3, terminals 1–2),
# otherwise the 6 integration tests are skipped
cd ../frontend
npm test                    # expect 12 passed

# Production build
npm run build
```

Then click through the app by hand:

- [ ] Create a document with 3 approvers and a threshold of 2
- [ ] Switch to approver 1 and approve, then approver 2 and approve → status **Approved**
- [ ] Download the file and check it decrypts correctly
- [ ] Revise the document → new version, approvals reset
- [ ] Reject with a reason → status **Rejected**
- [ ] Verify page: drop the original file → **Authentic**. Change one byte → **Not found / tampered**
- [ ] The audit trail shows every event

---

## 5. Deploy to Sepolia (the main remaining task)

Full guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Short version:

### 5.1 Get what you need

1. **A throwaway MetaMask account.** Create a fresh one and **never use an account with real money**.
2. **Sepolia test ETH** (about 0.05 ETH) from a faucet, for example the Google Cloud Web3 faucet, Alchemy's or Infura's Sepolia faucet.
3. **An RPC URL** from a free Alchemy or Infura account, or the public `https://ethereum-sepolia-rpc.publicnode.com`.
4. Optional: an **Etherscan API key** (etherscan.io → API keys) to publish the source code.
5. Recommended: a **Pinata JWT** (pinata.cloud) so approvers on other computers can download files. Without it, files only live in one browser.
6. **Two more MetaMask accounts** with a little Sepolia ETH, to act as approvers in the demo.

### 5.2 Store the secrets

Hardhat stores these outside the project folder, so they never end up in Git:

```bash
cd contracts
npx hardhat vars set SEPOLIA_RPC_URL
npx hardhat vars set SEPOLIA_PRIVATE_KEY
npx hardhat vars set ETHERSCAN_API_KEY     # optional
```

### 5.3 Deploy

```bash
npm run balance:sepolia      # confirm the account has test ETH
npm run deploy:sepolia       # writes deployments/sepolia.json + frontend/src/contracts/sepolia.json
npm run verify:sepolia       # optional: publish the source on Etherscan
```

**Write down the contract address**. You'll want it in your report.

### 5.4 Run the frontend against Sepolia

```bash
cd ../frontend
cp .env.sepolia.example .env.sepolia
# edit .env.sepolia: set VITE_RPC_URL and VITE_PINATA_JWT
npm run dev:sepolia
```

Connect MetaMask, and it will offer to switch to Sepolia.

### 5.5 Commit the deployment record

The Sepolia deployment files hold only public data (contract address, ABI), so it's safe to commit them:

```bash
git add contracts/deployments/sepolia.json frontend/src/contracts/sepolia.json
git commit -m "Deploy GhostProtocol to Sepolia"
git push
```

**Never commit** `.env.sepolia`, private keys, or the Pinata JWT.

---

## 6. Run the final demo on Sepolia

Follow [docs/DEMO.md](docs/DEMO.md). The core scenario:

1. The owner uploads a PDF that needs **2 of 3** approvals.
2. Approver 1 and approver 2 approve from their MetaMask accounts → **Approved**.
3. Change one byte of the PDF (or use a different copy) and drop it on the Verify page → **Tampered**.
4. Show the transactions on sepolia.etherscan.io.

Then update `PLAN.md`: tick the Sepolia item in the **Status** section.

---

## 7. Optional: host the app online

```bash
cd frontend
npm run build:sepolia        # creates dist/
```

Upload `dist/` to **Netlify**, **Vercel** or **GitHub Pages**. The app uses hash routing, so no server setup is needed.

⚠️ **Don't put a Pinata JWT in a public build.** Anyone can read it from the JavaScript. For a public site, use an upload-only scoped key or a small serverless upload function.

---

## 8. Submission checklist

- [ ] Code pushed to GitHub (see section 10)
- [ ] Contract deployed on Sepolia and the address noted
- [ ] Contract source verified on Etherscan (optional, looks good)
- [ ] Demo run end to end on Sepolia
- [ ] Screenshots: dashboard, approval flow, Verify "authentic" and "tampered", Etherscan page
- [ ] `docs/REPORT.md` updated with the Sepolia address and screenshots
- [ ] `PLAN.md` status fully ticked
- [ ] Test and coverage output saved for the report

---

## 9. Optional improvements (future work)

These are in the report under "Limitations and future work". None are needed to finish the project.

- **Per-approver key encryption (ECIES)** instead of share links
- **EIP-712 off-chain signatures** so approvers don't pay gas
- **Commit–reveal registration** to prevent hash front-running
- **Approver management** (add or remove approvers by vote)
- **Layer-2 deployment** (Base, Arbitrum, Optimism) for cheaper transactions
- **NFT certificate** for approved documents
- **The Graph indexer** for faster dashboards

---

## 10. Push to GitHub

1. On github.com, create a **new empty repository** (no README, no .gitignore, no license).
2. In the project folder:

```bash
cd E:/Ghost_Protocol
git init -b main
git add .
git status                   # check: no node_modules, no .env files, no keys
git commit -m "Ghost Protocol: contract, dApp, docs"
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

The `.gitignore` files already exclude `node_modules/`, build output, coverage, caches and `.env` files. Example files such as `.env.example` are kept on purpose.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| App says the contract isn't deployed / calls fail | The node was restarted. Run `npm run deploy:local` again |
| MetaMask "nonce too high" after restarting the node | MetaMask → Settings → Advanced → **Clear activity tab data** |
| Integration tests show "skipped" | Start `npm run node` and run `npm run deploy:local` first |
| `deploy:sepolia` says insufficient funds | Get more Sepolia ETH from a faucet. Check with `npm run balance:sepolia` |
| Approver on another computer can't download the file | Set `VITE_PINATA_JWT`. Local IndexedDB storage only works in one browser |
| Port 8545 or 5173 already in use | Close the old terminal running the node or dev server |
