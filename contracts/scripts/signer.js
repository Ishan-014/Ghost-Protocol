// Returns the first signer, or explains how to configure one for testnets.
const { ethers, network } = require("hardhat");

async function getDeployer() {
  const [signer] = await ethers.getSigners();
  if (!signer) {
    throw new Error(
      `No account configured for "${network.name}". Run:\n` +
        "  npx hardhat vars set SEPOLIA_RPC_URL\n" +
        "  npx hardhat vars set SEPOLIA_PRIVATE_KEY   (a throwaway testnet account)\n",
    );
  }
  return signer;
}

module.exports = { getDeployer };
