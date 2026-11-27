// Narrated end-to-end demo in the terminal: a backup for the live presentation.
//   npm run node           (terminal 1)
//   npm run deploy:local   (terminal 2, once)
//   npm run demo
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const STATUS = ["Pending", "Approved", "Rejected", "Expired", "Revoked"];
const line = (s = "") => console.log(s);
const step = (n, s) => line(`\n\x1b[1m${n}. ${s}\x1b[0m`);
const ok = (s) => line(`   \x1b[32m✓\x1b[0m ${s}`);
const bad = (s) => line(`   \x1b[31m✗\x1b[0m ${s}`);
// Decode a custom-error name from a failed call (ethers nests the data differently per provider).
function revertName(c, e) {
  if (e.revert?.name) return e.revert.name;
  const data = typeof e.data === "string" ? e.data : e.data?.data;
  try {
    return c.interface.parseError(data)?.name ?? e.shortMessage;
  } catch {
    return e.shortMessage ?? e.message;
  }
}
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(file)) throw new Error(`No deployment for ${network.name}. Run deploy.js first.`);
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));
  const [owner, alice, bob, carol] = await ethers.getSigners();
  const gp = await ethers.getContractAt("GhostProtocol", address, owner);
  const names = { [owner.address]: "Owner", [alice.address]: "Alice", [bob.address]: "Bob", [carol.address]: "Carol" };

  line("\x1b[35m👻 Ghost Protocol: live demo\x1b[0m");
  line(`   contract ${address} on ${network.name}`);

  step(1, "Owner prepares a contract PDF and fingerprints it");
  const pdf = ethers.toUtf8Bytes(`%PDF-1.7\nService Agreement between Owner and Client.\nFee: 5,000 USD.\n${Date.now()}`);
  const hash = ethers.sha256(pdf);
  ok(`SHA-256 = ${hash}`);
  ok("only this hash (and an encrypted-file pointer) will go on-chain");

  step(2, "Owner anchors it, requiring 2 of 3 approvals (Alice, Bob, Carol)");
  let tx = await gp.registerDocument(hash, "demo-encrypted-blob", "Service Agreement", [alice, bob, carol], 2, 0);
  const rc = await tx.wait();
  const docId = await gp.documentCount();
  ok(`document #${docId} registered in block ${rc.blockNumber} (gas ${rc.gasUsed})`);

  step(3, "Approvers sign on-chain");
  for (const [who, signer] of [["Alice", alice], ["Bob", bob]]) {
    tx = await gp.connect(signer).approve(docId);
    await tx.wait();
    const d = await gp.getDocument(docId);
    ok(`${who} approved → ${d.approvalCount}/${d.threshold}, status ${STATUS[Number(d.status)]}`);
  }

  step(4, "Carol tries to approve after it is final");
  try {
    await gp.connect(carol).approve.staticCall(docId);
  } catch (e) {
    ok(`rejected by the contract: ${revertName(gp, e)}`);
  }

  step(5, "A stranger tries to approve");
  try {
    await gp.connect((await ethers.getSigners())[5]).approve.staticCall(docId);
  } catch (e) {
    ok(`rejected by the contract: ${revertName(gp, e)}`);
  }

  step(6, "Anyone verifies the original file");
  let r = await gp.verify(hash);
  ok(`found: document #${r.docId} v${r.version}, ${STATUS[Number(r.status)]}, latest=${r.isLatest}`);

  step(7, "Someone changes ONE byte (5,000 → 9,000) and verifies again");
  const forged = Uint8Array.from(pdf);
  const i = new TextDecoder().decode(pdf).indexOf("5,000");
  forged[i] = "9".charCodeAt(0);
  const forgedHash = ethers.sha256(forged);
  r = await gp.verify(forgedHash);
  line(`   forged SHA-256 = ${forgedHash}`);
  r.exists ? bad("unexpectedly found") : ok("NOT FOUND: the tampering is detected");

  step(8, "Audit trail straight from contract events");
  const logs = await ethers.provider.getLogs({ address, fromBlock: rc.blockNumber, topics: [null, ethers.zeroPadValue(ethers.toBeHex(docId), 32)] });
  for (const log of logs) {
    const ev = gp.interface.parseLog(log);
    const actor = ev.args.approver ?? ev.args.owner;
    line(`   block ${log.blockNumber}  ${ev.name.padEnd(20)} ${actor ? names[actor] ?? short(actor) : ""}`);
  }

  line("\n\x1b[35mDone.\x1b[0m Open the app → Verify, and drop the same file to see this in the UI.\n");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
