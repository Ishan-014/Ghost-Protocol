// Runtime configuration. Deployments are written into src/contracts/<network>.json
// by contracts/scripts/deploy.js; a missing file just means "not deployed yet".
const deployments = import.meta.glob("../contracts/*.json", { eager: true, import: "default" });

export const NETWORK = import.meta.env.VITE_NETWORK || "localhost";
export const deployment = deployments[`../contracts/${NETWORK}.json`] || null;

export const CHAINS = {
  31337: {
    name: "Hardhat Local",
    rpcUrl: "http://127.0.0.1:8545",
    explorer: null,
    currency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  11155111: {
    name: "Sepolia",
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io",
    currency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  },
};

export const CHAIN_ID = deployment?.chainId ?? 31337;
export const CHAIN = CHAINS[CHAIN_ID] ?? CHAINS[31337];
export const RPC_URL = import.meta.env.VITE_RPC_URL || CHAIN.rpcUrl;

export const PINATA_JWT = import.meta.env.VITE_PINATA_JWT || "";
export const IPFS_GATEWAY = import.meta.env.VITE_IPFS_GATEWAY || "https://gateway.pinata.cloud/ipfs/";
