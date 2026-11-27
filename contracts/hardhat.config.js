require("@nomicfoundation/hardhat-toolbox");
const { vars } = require("hardhat/config");

// Testnet secrets live in Hardhat's own config store (outside this repo), set once with:
//   npx hardhat vars set SEPOLIA_RPC_URL     e.g. an Alchemy / Infura Sepolia endpoint
//   npx hardhat vars set SEPOLIA_PRIVATE_KEY a THROWAWAY testnet account only
//   npx hardhat vars set ETHERSCAN_API_KEY   optional, for source verification
// Plain environment variables with the same names also work.
const get = (name) => process.env[name] || (vars.has(name) ? vars.get(name) : "");
const SEPOLIA_RPC_URL = get("SEPOLIA_RPC_URL");
const SEPOLIA_PRIVATE_KEY = get("SEPOLIA_PRIVATE_KEY");
const ETHERSCAN_API_KEY = get("ETHERSCAN_API_KEY");

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
    },
  },
  networks: {
    hardhat: { chainId: 31337 },
    localhost: { url: "http://127.0.0.1:8545", chainId: 31337 },
    sepolia: {
      url: SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
      accounts: SEPOLIA_PRIVATE_KEY ? [SEPOLIA_PRIVATE_KEY] : [],
      chainId: 11155111,
    },
  },
  etherscan: {
    apiKey: ETHERSCAN_API_KEY,
  },
  sourcify: { enabled: false },
  gasReporter: {
    // `npm run gas` turns this on (works on Windows without cross-env).
    enabled:
      process.env.REPORT_GAS === "true" ||
      process.env.npm_lifecycle_event === "gas",
    currency: "USD",
  },
};
