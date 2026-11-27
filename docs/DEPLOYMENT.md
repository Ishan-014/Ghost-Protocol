# Deploying to Sepolia

You need:

- a **throwaway** MetaMask account holding some Sepolia test ETH (from any Sepolia faucet; 0.05 ETH is plenty)
- a Sepolia RPC URL (Alchemy or Infura free tier; the public `https://ethereum-sepolia-rpc.publicnode.com` works for light use)
- optional: an Etherscan API key (to publish the contract source)
- optional but recommended: a Pinata JWT, so approvers on other devices can download files

Never use an account that holds real funds. The key is only for this testnet.

## 1. Store the secrets (once)

Hardhat keeps these in its own config folder, outside the repository, so they can't be committed by accident:

```bash
cd contracts
npx hardhat vars set SEPOLIA_RPC_URL
npx hardhat vars set SEPOLIA_PRIVATE_KEY
npx hardhat vars set ETHERSCAN_API_KEY
```

Each command prompts for the value.

## 2. Check the account and deploy

```bash
npm run balance:sepolia
npm run deploy:sepolia
```

The deploy writes `contracts/deployments/sepolia.json` and copies it to `frontend/src/contracts/sepolia.json`.

## 3. Publish the source (optional)

```bash
npm run verify:sepolia
```

The contract page on sepolia.etherscan.io then shows the readable source.

## 4. Run the frontend against Sepolia

```bash
cd ../frontend
cp .env.sepolia.example .env.sepolia     # then add your RPC URL and Pinata JWT
npm run dev:sepolia                      # or: npm run build:sepolia → dist/
```

MetaMask will offer to switch to Sepolia when you connect. The audit trail links each event to Sepolia Etherscan.

## Hosting the built app (optional)

`npm run build:sepolia` produces a static `dist/` folder. It uses hash-based routing, so any static host works (GitHub Pages, Netlify, Vercel) with no server rewrites. Don't put a Pinata JWT in a public build. Anyone could read it from the JavaScript. For a public site, upload through a small serverless function or use a scoped, upload-only key.
