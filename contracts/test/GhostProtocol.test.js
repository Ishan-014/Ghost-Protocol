const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const Status = { Pending: 0, Approved: 1, Rejected: 2, Expired: 3, Revoked: 4 };
const Decision = { None: 0, Approved: 1, Rejected: 2 };

const sha = (text) => ethers.sha256(ethers.toUtf8Bytes(text));
const H1 = sha("contract v1");
const H2 = sha("contract v2");
const H3 = sha("contract v3");
const CID1 = "bafy-v1";
const CID2 = "bafy-v2";

describe("GhostProtocol", function () {
  async function deployFixture() {
    const [owner, a1, a2, a3, outsider] = await ethers.getSigners();
    const gp = await ethers.deployContract("GhostProtocol");
    return { gp, owner, a1, a2, a3, outsider };
  }

  // Registers a 2-of-3 document with no deadline as doc #1.
  async function registeredFixture() {
    const ctx = await deployFixture();
    const { gp, a1, a2, a3 } = ctx;
    await gp.registerDocument(H1, CID1, "Lease Agreement", [a1, a2, a3], 2, 0);
    return ctx;
  }

  // Registers a 2-of-3 document with a deadline one day out.
  async function deadlineFixture() {
    const ctx = await deployFixture();
    const { gp, a1, a2, a3 } = ctx;
    const deadline = (await time.latest()) + 86400;
    await gp.registerDocument(H1, CID1, "Timed Doc", [a1, a2, a3], 2, deadline);
    return { ...ctx, deadline };
  }

  // ------------------------------------------------------------------
  describe("registerDocument", function () {
    it("stores the document and emits DocumentRegistered", async function () {
      const { gp, owner, a1, a2, a3 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "Lease", [a1, a2, a3], 2, 0))
        .to.emit(gp, "DocumentRegistered")
        .withArgs(1, owner.address, H1, CID1, "Lease", 2, [a1.address, a2.address, a3.address], 0);

      expect(await gp.documentCount()).to.equal(1);
      const d = await gp.getDocument(1);
      expect(d.id).to.equal(1);
      expect(d.owner).to.equal(owner.address);
      expect(d.title).to.equal("Lease");
      expect(d.threshold).to.equal(2);
      expect(d.approvalCount).to.equal(0);
      expect(d.status).to.equal(Status.Pending);
      expect(d.currentVersion).to.equal(1);
      expect(d.currentHash).to.equal(H1);
      expect(d.currentCid).to.equal(CID1);
      expect(d.approvers).to.deep.equal([a1.address, a2.address, a3.address]);
    });

    it("indexes documents by owner and approver", async function () {
      const { gp, owner, a1, a2, a3 } = await loadFixture(registeredFixture);
      await gp.registerDocument(H2, CID2, "Second", [a1], 1, 0);
      expect(await gp.getDocumentsByOwner(owner)).to.deep.equal([1n, 2n]);
      expect(await gp.getDocumentsByApprover(a1)).to.deep.equal([1n, 2n]);
      expect(await gp.getDocumentsByApprover(a3)).to.deep.equal([1n]);
      expect(await gp.isApprover(1, a2)).to.equal(true);
      expect(await gp.isApprover(2, a2)).to.equal(false);
    });

    it("rejects a zero hash", async function () {
      const { gp, a1 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(ethers.ZeroHash, CID1, "x", [a1], 1, 0))
        .to.be.revertedWithCustomError(gp, "InvalidHash");
    });

    it("rejects a hash that is already anchored", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.registerDocument(H1, CID1, "dup", [a1], 1, 0))
        .to.be.revertedWithCustomError(gp, "HashAlreadyRegistered")
        .withArgs(H1, 1);
    });

    it("rejects an empty or oversized approver list", async function () {
      const { gp } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "x", [], 1, 0))
        .to.be.revertedWithCustomError(gp, "InvalidApprovers");

      const many = Array.from({ length: 21 }, () => ethers.Wallet.createRandom().address);
      await expect(gp.registerDocument(H1, CID1, "x", many, 1, 0))
        .to.be.revertedWithCustomError(gp, "InvalidApprovers");
    });

    it("accepts exactly MAX_APPROVERS approvers", async function () {
      const { gp } = await loadFixture(deployFixture);
      const twenty = Array.from({ length: 20 }, () => ethers.Wallet.createRandom().address);
      await expect(gp.registerDocument(H1, CID1, "x", twenty, 20, 0)).to.emit(gp, "DocumentRegistered");
    });

    it("rejects the zero address as approver", async function () {
      const { gp, a1 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "x", [a1, ethers.ZeroAddress], 1, 0))
        .to.be.revertedWithCustomError(gp, "InvalidApprovers");
    });

    it("rejects duplicate approvers", async function () {
      const { gp, a1 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "x", [a1, a1], 1, 0))
        .to.be.revertedWithCustomError(gp, "DuplicateApprover")
        .withArgs(a1.address);
    });

    it("rejects the owner as one of the approvers", async function () {
      const { gp, owner, a1 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "x", [a1, owner], 1, 0))
        .to.be.revertedWithCustomError(gp, "OwnerCannotBeApprover");
    });

    it("rejects a threshold of 0 or above the approver count", async function () {
      const { gp, a1, a2 } = await loadFixture(deployFixture);
      await expect(gp.registerDocument(H1, CID1, "x", [a1, a2], 0, 0))
        .to.be.revertedWithCustomError(gp, "InvalidThreshold");
      await expect(gp.registerDocument(H1, CID1, "x", [a1, a2], 3, 0))
        .to.be.revertedWithCustomError(gp, "InvalidThreshold");
    });

    it("rejects a deadline in the past", async function () {
      const { gp, a1 } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(gp.registerDocument(H1, CID1, "x", [a1], 1, now))
        .to.be.revertedWithCustomError(gp, "InvalidDeadline");
    });
  });

  // ------------------------------------------------------------------
  describe("approve", function () {
    it("counts approvals and finalizes at the threshold", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);

      await expect(gp.connect(a1).approve(1))
        .to.emit(gp, "DocumentApproved").withArgs(1, 1, a1.address, 1)
        .and.not.to.emit(gp, "DocumentFinalized");
      expect((await gp.getDocument(1)).status).to.equal(Status.Pending);

      await expect(gp.connect(a2).approve(1))
        .to.emit(gp, "DocumentApproved").withArgs(1, 1, a2.address, 2)
        .and.to.emit(gp, "DocumentFinalized").withArgs(1, 1, H1);

      const d = await gp.getDocument(1);
      expect(d.status).to.equal(Status.Approved);
      expect(d.approvalCount).to.equal(2);
      expect(await gp.getDecision(1, 1, a1)).to.equal(Decision.Approved);
    });

    it("blocks further decisions once approved", async function () {
      const { gp, a1, a2, a3 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a2).approve(1);
      await expect(gp.connect(a3).approve(1))
        .to.be.revertedWithCustomError(gp, "NotPending").withArgs(Status.Approved);
    });

    it("only lets listed approvers approve", async function () {
      const { gp, owner, outsider } = await loadFixture(registeredFixture);
      await expect(gp.connect(outsider).approve(1)).to.be.revertedWithCustomError(gp, "NotApprover");
      await expect(gp.connect(owner).approve(1)).to.be.revertedWithCustomError(gp, "NotApprover");
    });

    it("prevents double approval", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await expect(gp.connect(a1).approve(1)).to.be.revertedWithCustomError(gp, "AlreadyDecided");
    });

    it("reverts for unknown documents", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.connect(a1).approve(0))
        .to.be.revertedWithCustomError(gp, "DocumentNotFound").withArgs(0);
      await expect(gp.connect(a1).approve(99))
        .to.be.revertedWithCustomError(gp, "DocumentNotFound").withArgs(99);
    });

    it("reverts after the deadline", async function () {
      const { gp, a1, deadline } = await loadFixture(deadlineFixture);
      await time.increaseTo(deadline + 1);
      await expect(gp.connect(a1).approve(1)).to.be.revertedWithCustomError(gp, "DeadlinePassed");
    });

    it("still allows approval exactly at the deadline", async function () {
      const { gp, a1, deadline } = await loadFixture(deadlineFixture);
      await time.setNextBlockTimestamp(deadline);
      await expect(gp.connect(a1).approve(1)).to.emit(gp, "DocumentApproved");
    });
  });

  // ------------------------------------------------------------------
  describe("reject", function () {
    it("rejects the document with a reason", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await expect(gp.connect(a2).reject(1, "Clause 4 is wrong"))
        .to.emit(gp, "DocumentRejected").withArgs(1, 1, a2.address, "Clause 4 is wrong");

      expect((await gp.getDocument(1)).status).to.equal(Status.Rejected);
      expect(await gp.getDecision(1, 1, a2)).to.equal(Decision.Rejected);
    });

    it("requires a non-empty reason", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.connect(a1).reject(1, "")).to.be.revertedWithCustomError(gp, "EmptyReason");
    });

    it("blocks approvals after a rejection", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);
      await gp.connect(a1).reject(1, "no");
      await expect(gp.connect(a2).approve(1))
        .to.be.revertedWithCustomError(gp, "NotPending").withArgs(Status.Rejected);
    });

    it("only lets listed approvers reject", async function () {
      const { gp, outsider } = await loadFixture(registeredFixture);
      await expect(gp.connect(outsider).reject(1, "no")).to.be.revertedWithCustomError(gp, "NotApprover");
    });

    it("does not let an approver reject after approving", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await expect(gp.connect(a1).reject(1, "changed my mind"))
        .to.be.revertedWithCustomError(gp, "AlreadyDecided");
    });
  });

  // ------------------------------------------------------------------
  describe("revise", function () {
    it("creates a new version and resets approvals", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a2).reject(1, "fix typo");

      await expect(gp.revise(1, H2, CID2, 0))
        .to.emit(gp, "DocumentRevised").withArgs(1, 2, H2, CID2, 0);

      const d = await gp.getDocument(1);
      expect(d.currentVersion).to.equal(2);
      expect(d.status).to.equal(Status.Pending);
      expect(d.approvalCount).to.equal(0);
      expect(d.currentHash).to.equal(H2);

      // Previous decisions are kept for v1 but do not carry over to v2.
      expect(await gp.getDecision(1, 1, a1)).to.equal(Decision.Approved);
      expect(await gp.getDecision(1, 2, a1)).to.equal(Decision.None);
      await expect(gp.connect(a1).approve(1)).to.emit(gp, "DocumentApproved").withArgs(1, 2, a1.address, 1);
    });

    it("keeps the full version history", async function () {
      const { gp } = await loadFixture(registeredFixture);
      await gp.revise(1, H2, CID2, 0);
      await gp.revise(1, H3, "bafy-v3", 0);
      const versions = await gp.getVersions(1);
      expect(versions.map((v) => v.hash)).to.deep.equal([H1, H2, H3]);
      expect(versions.map((v) => v.cid)).to.deep.equal([CID1, CID2, "bafy-v3"]);
    });

    it("re-opens an approved document for a new round", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a2).approve(1);
      await gp.revise(1, H2, CID2, 0);
      expect((await gp.getDocument(1)).status).to.equal(Status.Pending);
    });

    it("can set a fresh deadline on an expired document", async function () {
      const { gp, a1, deadline } = await loadFixture(deadlineFixture);
      await time.increaseTo(deadline + 1);
      const newDeadline = (await time.latest()) + 3600;
      await gp.revise(1, H2, CID2, newDeadline);
      const d = await gp.getDocument(1);
      expect(d.status).to.equal(Status.Pending);
      expect(d.deadline).to.equal(newDeadline);
      await expect(gp.connect(a1).approve(1)).to.emit(gp, "DocumentApproved");
    });

    it("is owner-only", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.connect(a1).revise(1, H2, CID2, 0)).to.be.revertedWithCustomError(gp, "NotOwner");
    });

    it("rejects reused or zero hashes and past deadlines", async function () {
      const { gp } = await loadFixture(registeredFixture);
      await expect(gp.revise(1, H1, CID1, 0)).to.be.revertedWithCustomError(gp, "HashAlreadyRegistered");
      await expect(gp.revise(1, ethers.ZeroHash, CID1, 0)).to.be.revertedWithCustomError(gp, "InvalidHash");
      await expect(gp.revise(1, H2, CID2, 1)).to.be.revertedWithCustomError(gp, "InvalidDeadline");
    });

    it("is not allowed on a revoked document", async function () {
      const { gp } = await loadFixture(registeredFixture);
      await gp.revoke(1);
      await expect(gp.revise(1, H2, CID2, 0))
        .to.be.revertedWithCustomError(gp, "NotPending").withArgs(Status.Revoked);
    });
  });

  // ------------------------------------------------------------------
  describe("revoke", function () {
    it("revokes and blocks decisions", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.revoke(1)).to.emit(gp, "DocumentRevoked").withArgs(1, 1);
      expect((await gp.getDocument(1)).status).to.equal(Status.Revoked);
      await expect(gp.connect(a1).approve(1))
        .to.be.revertedWithCustomError(gp, "NotPending").withArgs(Status.Revoked);
    });

    it("is owner-only and cannot be repeated", async function () {
      const { gp, a1 } = await loadFixture(registeredFixture);
      await expect(gp.connect(a1).revoke(1)).to.be.revertedWithCustomError(gp, "NotOwner");
      await gp.revoke(1);
      await expect(gp.revoke(1)).to.be.revertedWithCustomError(gp, "NotPending");
    });
  });

  // ------------------------------------------------------------------
  describe("deadlines and expiry", function () {
    it("reports Expired in views once the deadline passes", async function () {
      const { gp, deadline } = await loadFixture(deadlineFixture);
      expect((await gp.getDocument(1)).status).to.equal(Status.Pending);
      await time.increaseTo(deadline + 1);
      expect((await gp.getDocument(1)).status).to.equal(Status.Expired);
      expect((await gp.verify(H1)).status).to.equal(Status.Expired);
    });

    it("markExpired persists the status (callable by anyone)", async function () {
      const { gp, outsider, deadline } = await loadFixture(deadlineFixture);
      await expect(gp.connect(outsider).markExpired(1))
        .to.be.revertedWithCustomError(gp, "DeadlineNotPassed");
      await time.increaseTo(deadline + 1);
      await expect(gp.connect(outsider).markExpired(1)).to.emit(gp, "DocumentExpired").withArgs(1, 1);
      await expect(gp.markExpired(1))
        .to.be.revertedWithCustomError(gp, "NotPending").withArgs(Status.Expired);
    });

    it("markExpired fails for documents without a deadline", async function () {
      const { gp } = await loadFixture(registeredFixture);
      await expect(gp.markExpired(1)).to.be.revertedWithCustomError(gp, "DeadlineNotPassed");
    });

    it("an approved document never shows as expired", async function () {
      const { gp, a1, a2, deadline } = await loadFixture(deadlineFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a2).approve(1);
      await time.increaseTo(deadline + 1);
      expect((await gp.getDocument(1)).status).to.equal(Status.Approved);
    });
  });

  // ------------------------------------------------------------------
  describe("verify", function () {
    it("returns exists=false for an unknown hash (tampered file)", async function () {
      const { gp } = await loadFixture(registeredFixture);
      const r = await gp.verify(sha("contract v1 ")); // one extra byte
      expect(r.exists).to.equal(false);
      expect(r.docId).to.equal(0);
    });

    it("finds the current version and its status", async function () {
      const { gp, a1, a2 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a2).approve(1);
      const r = await gp.verify(H1);
      expect(r.exists).to.equal(true);
      expect(r.docId).to.equal(1);
      expect(r.version).to.equal(1);
      expect(r.isLatest).to.equal(true);
      expect(r.status).to.equal(Status.Approved);
      expect(r.anchoredAt).to.be.greaterThan(0);
    });

    it("flags superseded versions as not latest", async function () {
      const { gp } = await loadFixture(registeredFixture);
      await gp.revise(1, H2, CID2, 0);
      const old = await gp.verify(H1);
      expect(old.exists).to.equal(true);
      expect(old.version).to.equal(1);
      expect(old.isLatest).to.equal(false);
      const cur = await gp.verify(H2);
      expect(cur.version).to.equal(2);
      expect(cur.isLatest).to.equal(true);
    });
  });

  // ------------------------------------------------------------------
  describe("views", function () {
    it("getDecisions returns every approver's decision for a version", async function () {
      const { gp, a1, a2, a3 } = await loadFixture(registeredFixture);
      await gp.connect(a1).approve(1);
      await gp.connect(a3).reject(1, "no");
      const [approvers, decisions] = await gp.getDecisions(1, 1);
      expect(approvers).to.deep.equal([a1.address, a2.address, a3.address]);
      expect(decisions).to.deep.equal([BigInt(Decision.Approved), BigInt(Decision.None), BigInt(Decision.Rejected)]);
    });

    it("getApprovers returns the approver set", async function () {
      const { gp, a1, a2, a3 } = await loadFixture(registeredFixture);
      expect(await gp.getApprovers(1)).to.deep.equal([a1.address, a2.address, a3.address]);
    });

    it("view functions revert for unknown documents", async function () {
      const { gp } = await loadFixture(deployFixture);
      await expect(gp.getDocument(1)).to.be.revertedWithCustomError(gp, "DocumentNotFound");
      await expect(gp.getVersions(1)).to.be.revertedWithCustomError(gp, "DocumentNotFound");
      await expect(gp.getApprovers(1)).to.be.revertedWithCustomError(gp, "DocumentNotFound");
      await expect(gp.getDecisions(1, 1)).to.be.revertedWithCustomError(gp, "DocumentNotFound");
    });
  });

  // ------------------------------------------------------------------
  describe("end-to-end demo scenario", function () {
    it("2-of-3 approval, then a one-byte change is detected", async function () {
      const { gp, owner, a1, a2, a3 } = await loadFixture(deployFixture);
      const original = ethers.toUtf8Bytes("%PDF-1.7 Service Agreement ...");
      const hash = ethers.sha256(original);

      await gp.connect(owner).registerDocument(hash, "bafy-pdf", "Service Agreement", [a1, a2, a3], 2, 0);
      await gp.connect(a1).approve(1);
      await expect(gp.connect(a2).approve(1)).to.emit(gp, "DocumentFinalized").withArgs(1, 1, anyValue);

      const tampered = Uint8Array.from(original);
      tampered[tampered.length - 1] ^= 0x01;
      expect((await gp.verify(hash)).status).to.equal(Status.Approved);
      expect((await gp.verify(ethers.sha256(tampered))).exists).to.equal(false);
    });
  });
});
