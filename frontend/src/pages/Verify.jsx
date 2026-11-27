import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getVerificationReport, isBytes32, explainError } from "../services/ghost.js";
import { hashFile } from "../services/crypto.js";
import { useWallet } from "../wallet/WalletContext.jsx";
import FileDrop from "../components/FileDrop.jsx";
import AuditTrail from "../components/AuditTrail.jsx";
import { Address, Alert, DecisionPill, Hash, Spinner, StatusPill, CopyButton } from "../components/ui.jsx";
import { fmtTime } from "../lib/format.js";

const VERDICTS = {
  authentic: {
    tone: "good",
    icon: "✓",
    title: "Authentic and approved",
    text: (r) => `This file is exactly version ${r.match.version} of “${r.doc.title}”, approved by ${r.doc.approvalCount} of ${r.doc.approvers.length} approvers.`,
  },
  pending: {
    tone: "warn",
    icon: "…",
    title: "Authentic, approval in progress",
    text: (r) => `The file matches version ${r.match.version} of “${r.doc.title}”, but it has ${r.doc.approvalCount} of ${r.doc.threshold} required approvals so far.`,
  },
  superseded: {
    tone: "warn",
    icon: "↻",
    title: "Authentic, but an older version",
    text: (r) =>
      `The file matches version ${r.match.version} of “${r.doc.title}”. The document has since been revised to version ${r.doc.currentVersion}${
        r.wasApproved ? "; this older version had been approved" : "; this version was never approved"
      }.`,
  },
  rejected: {
    tone: "bad",
    icon: "✕",
    title: "Authentic, but rejected",
    text: (r) => `The file matches version ${r.match.version} of “${r.doc.title}”, which an approver rejected.`,
  },
  expired: {
    tone: "bad",
    icon: "⏱",
    title: "Authentic, but approval expired",
    text: (r) => `The file matches version ${r.match.version} of “${r.doc.title}”, but the deadline passed before enough approvals.`,
  },
  revoked: {
    tone: "bad",
    icon: "⊘",
    title: "Authentic, but revoked",
    text: (r) => `The file matches version ${r.match.version} of “${r.doc.title}”, which its owner has withdrawn.`,
  },
  unknown: {
    tone: "bad",
    icon: "!",
    title: "Not found: possibly tampered",
    text: () =>
      "No document on-chain has this fingerprint. Either this file was never anchored, or it has been modified. Changing even one byte produces a completely different SHA-256.",
  },
};

function Verdict({ report }) {
  const v = VERDICTS[report.verdict];
  return (
    <div className={`verdict verdict-${v.tone}`}>
      <span className="verdict-icon" aria-hidden="true">
        {v.icon}
      </span>
      <div>
        <h2>{v.title}</h2>
        <p>{v.text(report)}</p>
      </div>
    </div>
  );
}

function Report({ report }) {
  const w = useWallet();
  const { doc, match } = report;
  const link = `${window.location.origin}${window.location.pathname}#/verify?hash=${report.hash}`;
  return (
    <>
      <Verdict report={report} />

      <div className="card">
        <h3>Fingerprint</h3>
        <Hash value={report.hash} />
        <div className="row" style={{ marginTop: "0.6rem" }}>
          <CopyButton text={link} label="Copy verification link" />
        </div>
      </div>

      {report.exists && (
        <>
          <div className="card">
            <div className="page-head" style={{ marginBottom: "0.75rem" }}>
              <h3 style={{ margin: 0 }}>
                <span className="doc-id mono">#{doc.id}</span> {doc.title}
              </h3>
              <StatusPill status={doc.status} />
            </div>
            <dl className="kv">
              <dt>Matched version</dt>
              <dd>
                v{match.version} of {doc.currentVersion} {match.isLatest ? "(current)" : "(older)"}
              </dd>
              <dt>Anchored</dt>
              <dd>{fmtTime(match.anchoredAt)}</dd>
              {report.approvedAt && (
                <>
                  <dt>Approved</dt>
                  <dd>{fmtTime(report.approvedAt)}</dd>
                </>
              )}
              <dt>Owner</dt>
              <dd>
                <Address address={doc.owner} me={w.account} />
              </dd>
              <dt>Rule</dt>
              <dd>
                {doc.threshold} of {doc.approvers.length} approvers
              </dd>
            </dl>
            <h3>Signatures on v{match.version}</h3>
            <ul className="approvers">
              {report.decisions.map((d) => (
                <li key={d.approver}>
                  <div className="approver-line">
                    <Address address={d.approver} me={w.account} />
                    <span className="row">
                      {d.time && <span className="muted small hide-sm">{fmtTime(d.time)}</span>}
                      <DecisionPill decision={d.decision} />
                    </span>
                  </div>
                  {d.reason && <p className="reason">“{d.reason}”</p>}
                </li>
              ))}
            </ul>
            <div className="row" style={{ marginTop: "1rem" }}>
              <Link className="btn btn-ghost btn-sm" to={`/doc/${doc.id}`}>
                Open document page
              </Link>
            </div>
          </div>

          <div className="card">
            <h3>Audit trail</h3>
            <AuditTrail events={report.events} owner={doc.owner} me={w.account} />
          </div>
        </>
      )}
    </>
  );
}

export default function Verify() {
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState("file");
  const [file, setFile] = useState(null);
  const [hashInput, setHashInput] = useState(params.get("hash") || "");
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function check(hash) {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const r = await getVerificationReport(hash);
      setReport(r);
      setParams({ hash: r.hash }, { replace: true });
    } catch (e) {
      setError(explainError(e));
    } finally {
      setBusy(false);
    }
  }

  // Verification links (#/verify?hash=0x…) run immediately.
  useEffect(() => {
    const h = params.get("hash");
    if (h && isBytes32(h)) {
      setMode("hash");
      check(h);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onFile(f) {
    setFile(f);
    const { hash } = await hashFile(f);
    setHashInput(hash);
    check(hash);
  }

  return (
    <section className="verify">
      <div className="page-head">
        <div>
          <h1>Verify a document</h1>
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            Anyone can check a file. No wallet needed. The file is hashed in your browser and never uploaded.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === "file"} className={`tab ${mode === "file" ? "tab-on" : ""}`} onClick={() => setMode("file")}>
            Check a file
          </button>
          <button role="tab" aria-selected={mode === "hash"} className={`tab ${mode === "hash" ? "tab-on" : ""}`} onClick={() => setMode("hash")}>
            Look up a hash
          </button>
        </div>
        {mode === "file" ? (
          <FileDrop file={file} onChange={onFile} disabled={busy} />
        ) : (
          <form
            className="approver-input"
            onSubmit={(e) => {
              e.preventDefault();
              const h = hashInput.trim();
              if (!isBytes32(h)) return setError("Enter a SHA-256 hash: 0x followed by 64 hex characters.");
              check(h);
            }}
          >
            <input className="mono" value={hashInput} onChange={(e) => setHashInput(e.target.value)} placeholder="0x… SHA-256 fingerprint" spellCheck={false} />
            <button className="btn btn-primary" type="submit" disabled={busy}>
              Verify
            </button>
          </form>
        )}
        <Alert>{error}</Alert>
        {busy && (
          <p className="muted">
            <Spinner /> Checking the blockchain…
          </p>
        )}
      </div>

      {report && <Report report={report} />}
    </section>
  );
}
