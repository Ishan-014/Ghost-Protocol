// Deploys GhostProtocol and exports { address, chainId, abi } for the frontend.
//   npx hardhat run scripts/deploy.js --network localhost
//   npx hardhat run scripts/deploy.js --network sepolia
const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const { getDeployer } = require("./signer");

async function main() {
  const deployer = await getDeployer();
  const { chainId } = await ethers.provider.getNetwork();

  console.log(`Network:  ${network.name} (chainId ${chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  const gp = await ethers.deployContract("GhostProtocol");
  await gp.waitForDeployment();
  const address = await gp.getAddress();
  const receipt = await gp.deploymentTransaction().wait();
  console.log(`GhostProtocol deployed at ${address} (block ${receipt.blockNumber})`);

  const { abi } = await artifacts.readArtifact("GhostProtocol");
  const deployment = {
    contract: "GhostProtocol",
    address,
    chainId: Number(chainId),
    network: network.name,
    deployBlock: receipt.blockNumber,
    deployedAt: new Date().toISOString(),
    abi,
  };

  // 1) Keep a record per network inside contracts/deployments/
  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${network.name}.json`);
  fs.writeFileSync(outFile, JSON.stringify(deployment, null, 2));
  console.log(`Saved ${path.relative(process.cwd(), outFile)}`);

  // 2) Copy it into the frontend (Part 2) if that folder exists.
  const feDir = path.join(__dirname, "..", "..", "frontend", "src", "contracts");
  if (fs.existsSync(path.join(__dirname, "..", "..", "frontend"))) {
    fs.mkdirSync(feDir, { recursive: true });
    fs.writeFileSync(path.join(feDir, `${network.name}.json`), JSON.stringify(deployment, null, 2));
    console.log(`Copied deployment into frontend/src/contracts/${network.name}.json`);
  }

  if (network.name !== "localhost" && network.name !== "hardhat") {
    console.log("\nNext steps:");
    console.log(`  npm run verify:${network.name}        # publish source on Etherscan (optional)`);
    console.log(`  cd ../frontend && npm run dev:${network.name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
