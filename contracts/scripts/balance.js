// Shows the deployer address and balance, a quick check before deploying to a testnet.
//   npx hardhat run scripts/balance.js --network sepolia
const { ethers, network } = require("hardhat");
const { getDeployer } = require("./signer");

async function main() {
  const signer = await getDeployer();
  const balance = await ethers.provider.getBalance(signer.address);
  console.log(`${network.name}: ${signer.address}  ${ethers.formatEther(balance)} ETH`);
  if (balance === 0n) console.log("Balance is 0: get Sepolia test ETH from a faucet first.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
