// Runs the service layer against a live local Hardhat node.
// Prereq:  (contracts/) npm run node   and   npm run deploy:local
// Skipped automatically when the node or deployment is missing.
import { describe, it, expect, beforeAll } from "vitest";
import { deployment } from "../src/lib/config.js";
import * as gp from "../src/services/ghost.js";

let nodeUp = false;
try {
  if (deployment) {
    await gp.getReadProvider().getBlockNumber();
    nodeUp = (await gp.getReadProvider().getCode(deployment.address)) !== "0x";
  }
} catch {
  nodeUp = false;
}

describe.skipIf(!nodeUp)("ghost service (local node)", () => {
  let owner, a1, a2, a3;
  // The Hardhat node's unlocked dev accounts #0–#3 sign directly (no keys needed).
  beforeAll(async () => {
    [owner, a1, a2, a3] = await Promise.all([0, 1, 2, 3].map((i) => gp.getReadProvider().getSigner(i)));
  });

  const unique = () => `Ghost test ${Date.now()}-${Math.random()}`;

  it("registers, approves 2-of-3, downloads and verifies", async () => {
    const content = unique();
    const file = new File([content], "agreement.txt", { type: "text/plain" });
    const approvers = await Promise.all([a1, a2, a3].map((s) => s.getAddress()));
    const steps = [];

    const res = await gp.registerDocument({ file, title: "Integration Doc", approvers, threshold: 2 }, owner, (s) => steps.push(s));
    expect(steps).toEqual(["hash", "encrypt", "upload", "sign", "mine", "done"]);
    expect(res.docId).toBeGreaterThan(0);

    let doc = await gp.fetchDocument(res.docId);
    expect(doc.status).toBe("Pending");
    expect(doc.approvers).toEqual(approvers);

    await gp.approveDocument(res.docId, a1);
    await gp.approveDocument(res.docId, a2);
    doc = await gp.fetchDocument(res.docId);
    expect(doc.status).toBe("Approved");
    expect(doc.approvalCount).toBe(2);

    const decisions = await gp.fetchDecisions(res.docId, 1);
    expect(decisions.map((d) => d.decision)).toEqual(["Approved", "Approved", "None"]);

    const dl = await gp.downloadVersion({ cid: res.cid, hash: res.hash }, res.key);
    expect(dl.hashMatches).toBe(true);
    expect(dl.name).toBe("agreement.txt");
    expect(await dl.blob.text()).toBe(content);

    const v = await gp.verifyHash(res.hash);
    expect(v).toMatchObject({ exists: true, docId: res.docId, version: 1, isLatest: true, status: "Approved" });

    const owned = await gp.fetchOwnedDocuments(await owner.getAddress());
    expect(owned.map((d) => d.id)).toContain(res.docId);
  });

  it("reject → revise → new round, with the audit trail", async () => {
    const approvers = await Promise.all([a1, a2].map((s) => s.getAddress()));
    const res = await gp.registerDocument(
      { file: new File([unique()], "v1.txt"), title: "Revisable", approvers, threshold: 2 },
      owner,
    );
    await gp.rejectDocument(res.docId, "Section 3 is missing", a1);
    expect((await gp.fetchDocument(res.docId)).status).toBe("Rejected");

    const rev = await gp.reviseDocument({ docId: res.docId, file: new File([unique()], "v2.txt") }, owner);
    expect(rev.version).toBe(2);
    const doc = await gp.fetchDocument(res.docId);
    expect(doc).toMatchObject({ status: "Pending", currentVersion: 2, approvalCount: 0 });
    expect((await gp.verifyHash(res.hash)).isLatest).toBe(false);

    const events = await gp.fetchEvents(res.docId);
    expect(events.map((e) => e.name)).toEqual(["Registered", "Rejected", "Revised"]);
    expect(events[1].args.reason).toBe("Section 3 is missing");
    expect(events[0].timestamp).toBeGreaterThan(0);
  });

  it("refuses a duplicate file and explains contract errors", async () => {
    const approvers = [await a1.getAddress()];
    const file = new File([unique()], "dup.txt");
    const res = await gp.registerDocument({ file, title: "Dup", approvers, threshold: 1 }, owner);
    await expect(gp.registerDocument({ file, title: "Dup again", approvers, threshold: 1 }, owner)).rejects.toThrow(/already anchored/);

    // a3 is not an approver of this document
    const err = await gp.approveDocument(res.docId, a3).catch((e) => e);
    expect(gp.explainError(err)).toBe("Your account is not an approver of this document.");
  });

  it("verification report: authentic → superseded, unknown, rejected, revoked", async () => {
    const approvers = await Promise.all([a1, a2].map((s) => s.getAddress()));
    const res = await gp.registerDocument({ file: new File([unique()], "c.txt"), title: "Verify me", approvers, threshold: 2 }, owner);

    let r = await gp.getVerificationReport(res.hash);
    expect(r.verdict).toBe("pending");

    await gp.approveDocument(res.docId, a1);
    await gp.approveDocument(res.docId, a2);
    r = await gp.getVerificationReport(res.hash.toUpperCase().replace("0X", "0x"));
    expect(r.verdict).toBe("authentic");
    expect(r.match).toMatchObject({ docId: res.docId, version: 1, isLatest: true });
    expect(r.wasApproved).toBe(true);
    expect(r.approvedAt).toBeGreaterThan(0);
    expect(r.decisions.every((d) => d.decision === "Approved" && d.time > 0 && d.txHash)).toBe(true);
    expect(r.events.map((e) => e.name)).toEqual(["Registered", "Approved", "Approved", "Finalized"]);

    const unknown = await gp.getVerificationReport(await (await import("../src/services/crypto.js")).sha256Hex(new TextEncoder().encode(unique())));
    expect(unknown).toMatchObject({ exists: false, verdict: "unknown" });

    const v2 = await gp.reviseDocument({ docId: res.docId, file: new File([unique()], "c2.txt") }, owner);
    r = await gp.getVerificationReport(res.hash);
    expect(r.verdict).toBe("superseded");
    expect(r.wasApproved).toBe(true);

    await gp.rejectDocument(res.docId, "nope", a1);
    r = await gp.getVerificationReport(v2.hash);
    expect(r.verdict).toBe("rejected");
    expect(r.decisions.find((d) => d.decision === "Rejected").reason).toBe("nope");

    await gp.revokeDocument(res.docId, owner);
    expect((await gp.getVerificationReport(v2.hash)).verdict).toBe("revoked");
    expect((await gp.getVerificationReport(res.hash)).verdict).toBe("revoked");
  });

  it("isBytes32 accepts only 32-byte hex", () => {
    expect(gp.isBytes32("0x" + "ab".repeat(32))).toBe(true);
    expect(gp.isBytes32("0x" + "ab".repeat(31))).toBe(false);
    expect(gp.isBytes32("ab".repeat(32))).toBe(false);
  });

  it("validates approver input like the contract does", async () => {
    const own = await owner.getAddress();
    const one = await a1.getAddress();
    expect(gp.validateApprovers([], own).error).toMatch(/at least one/);
    expect(gp.validateApprovers(["0x123"], own).error).toMatch(/Not a valid/);
    expect(gp.validateApprovers([own], own).error).toMatch(/owner/);
    expect(gp.validateApprovers([one, one.toLowerCase()], own).error).toMatch(/Duplicate/);
    expect(gp.validateApprovers([` ${one.toLowerCase()} `], own).approvers).toEqual([one]);
  });
});
