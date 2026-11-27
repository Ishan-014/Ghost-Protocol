// Publishes the deployed contract's source on Etherscan so anyone can read it.
//   npx hardhat run scripts/verify-etherscan.js --network sepolia
const fs = require("fs");
const path = require("path");
const { network, run } = require("hardhat");

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(file)) throw new Error(`No deployment for ${network.name}. Run deploy.js first.`);
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));
  console.log(`Verifying GhostProtocol at ${address} on ${network.name}…`);
  try {
    await run("verify:verify", { address, constructorArguments: [] });
  } catch (err) {
    if (/already verified/i.test(err.message)) console.log("Already verified.");
    else throw err;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
