# Ghost Protocol — dApp Frontend (Part 2)

React + Vite + ethers v6. Files are hashed and encrypted in the browser. Only the SHA-256 and a storage pointer go on-chain.

## Run locally

```bash
# terminal 1 — blockchain
cd contracts && npm run node

# terminal 2 — deploy (also copies address + ABI into frontend/src/contracts/)
cd contracts && npm run deploy:local

# terminal 3 — app
cd frontend && npm install && npm run dev      # http://localhost:5173
```

**Wallet options**

- **MetaMask:** add the network *Hardhat Local* (RPC `http://127.0.0.1:8545`, chain id `31337`). The app offers to add it for you. Then import a few of the test accounts that `npm run node` prints. After restarting the node, use MetaMask → Settings → Advanced → *Clear activity tab data* to reset nonces.
- **Dev wallet (no MetaMask):** open `http://localhost:5173/?devwallet=1`. A yellow switcher in the top bar lets you act as Hardhat accounts #0–#5. It only works in `npm run dev` on chain 31337. Turn it off with `?devwallet=0`.

## How a document flows

1. **New document:** choose a file, title, approvers, M-of-N threshold and an optional deadline.
2. The browser computes the SHA-256, encrypts the file with a fresh AES-256-GCM key, stores the encrypted blob, then calls `registerDocument`.
3. You get a **share link** like `#/doc/7?v=1&key=…`. The key sits in the URL fragment, which browsers never send to a server. Send it to the approvers privately.
4. **Approvers** open the link, then *Download & decrypt*. The app checks that the decrypted file matches the on-chain hash before they approve or reject (rejection needs a reason, which is stored on-chain).
5. The **owner** can upload a new version (approvals reset, history kept), revoke the document, or record an expiry after the deadline.

## Storage

| Mode | When | Pointer on-chain |
|---|---|---|
| Local (default) | no `VITE_PINATA_JWT` | `local:<sha256 of blob>`, stored in this browser's IndexedDB. Fine when every account uses the same browser |
| IPFS | `VITE_PINATA_JWT` set in `.env` | a real IPFS CID, readable from any device through the gateway |

Copy `.env.example` to `.env` to configure the network, RPC URL and Pinata.

## Code map

```
src/
  lib/config.js          network, RPC, deployment (auto-loaded from src/contracts/*.json)
  services/crypto.js     SHA-256, AES-256-GCM, key export/import, blob format
  services/storage.js    Pinata IPFS or IndexedDB
  services/keys.js       per-version keys in localStorage, share links
  services/ghost.js      the ONLY module that talks to the contract (+ error messages)
  wallet/                MetaMask context, dev wallet
  pages/                 Dashboard, NewDocument, DocumentPage
  components/            Layout, FileDrop, small UI pieces
tests/                   crypto unit tests, service integration tests (need the local node)
```

## Tests

```bash
npm test     # crypto tests always; integration tests run when the local node + deployment are up
npm run build
```
