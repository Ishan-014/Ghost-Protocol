// Seeds a local node with demo documents covering every status.
// Run after deploy.js:  npx hardhat run scripts/seed.js --network localhost
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const STATUS = ["Pending", "Approved", "Rejected", "Expired", "Revoked"];
const sha = (text) => ethers.sha256(ethers.toUtf8Bytes(text));

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(file)) throw new Error(`No deployment for ${network.name}. Run deploy.js first.`);
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));

  const [owner, a1, a2, a3] = await ethers.getSigners();
  const gp = await ethers.getContractAt("GhostProtocol", address, owner);
  const tag = Date.now(); // keep hashes unique across repeated seeding
  const approvers = [a1.address, a2.address, a3.address];

  const register = async (title, threshold, deadline = 0) => {
    const tx = await gp.registerDocument(sha(`${title}-${tag}`), `demo-cid-${title}-${tag}`, title, approvers, threshold, deadline);
    await tx.wait();
    return gp.documentCount();
  };

  // 1. Approved (2 of 3)
  const approved = await register("Service Agreement", 2);
  await (await gp.connect(a1).approve(approved)).wait();
  await (await gp.connect(a2).approve(approved)).wait();

  // 2. Pending with one approval, 7-day deadline
  const latest = (await ethers.provider.getBlock("latest")).timestamp;
  const pending = await register("NDA Draft", 2, latest + 7 * 86400);
  await (await gp.connect(a1).approve(pending)).wait();

  // 3. Rejected, then revised to v2 (back to Pending)
  const revised = await register("Budget Proposal", 3);
  await (await gp.connect(a3).reject(revised, "Totals in section 2 do not add up")).wait();
  await (await gp.revise(revised, sha(`Budget Proposal v2-${tag}`), `demo-cid-budget-v2-${tag}`, 0)).wait();

  // 4. Revoked
  const revoked = await register("Old Policy", 1);
  await (await gp.revoke(revoked)).wait();

  console.log(`Seeded ${network.name} GhostProtocol at ${address}`);
  for (const id of [approved, pending, revised, revoked]) {
    const d = await gp.getDocument(id);
    console.log(`  #${id}  ${d.title.padEnd(18)} v${d.currentVersion}  ${STATUS[Number(d.status)]}  (${d.approvalCount}/${d.threshold})`);
  }
  console.log(`Owner: ${owner.address}`);
  console.log(`Approvers: ${approvers.join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
