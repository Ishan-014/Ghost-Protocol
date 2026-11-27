import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useWallet } from "../wallet/WalletContext.jsx";
import { fetchOwnedDocuments, fetchApproverDocuments, fetchMyDecision, explainError } from "../services/ghost.js";
import { StatusPill, Alert, Empty, Spinner } from "../components/ui.jsx";
import { fmtTime, relative } from "../lib/format.js";

function Hero() {
  const w = useWallet();
  return (
    <section className="hero">
      <h1>Multi-party document approval, anchored on-chain.</h1>
      <p className="lead">
        Your file is hashed and encrypted in the browser. Only its SHA-256 fingerprint goes on the blockchain, together with
        an M-of-N approval record that nobody can quietly change.
      </p>
      <ul className="hero-points">
        <li>
          <strong>Private</strong> AES-256 encrypted off-chain storage
        </li>
        <li>
          <strong>Accountable</strong> every approval is a signed transaction
        </li>
        <li>
          <strong>Tamper-evident</strong> change one byte and the hash no longer matches
        </li>
      </ul>
      {w.hasWallet ? (
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn btn-primary btn-lg" onClick={w.connect} disabled={w.connecting}>
            {w.connecting ? "Connecting…" : "Connect wallet to start"}
          </button>
          <Link className="btn btn-ghost btn-lg" to="/verify">
            Verify a file
          </Link>
        </div>
      ) : (
        <Alert kind="info">
          Install the{" "}
          <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">
            MetaMask
          </a>{" "}
          browser extension to anchor and approve documents. Anyone can <Link to="/verify">verify a file</Link> without
          a wallet.
        </Alert>
      )}
    </section>
  );
}

function DocRow({ doc, badge }) {
  return (
    <Link to={`/doc/${doc.id}`} className="doc-row">
      <div className="doc-row-main">
        <span className="doc-id mono">#{doc.id}</span>
        <strong className="doc-title">{doc.title || "Untitled"}</strong>
        {badge && <span className="badge">{badge}</span>}
      </div>
      <div className="doc-row-meta">
        <span>v{doc.currentVersion}</span>
        <span>
          {doc.approvalCount}/{doc.threshold} approvals
        </span>
        <span className="hide-sm">{doc.deadline ? `due ${relative(doc.deadline)}` : fmtTime(doc.createdAt)}</span>
        <StatusPill status={doc.status} />
      </div>
    </Link>
  );
}

const TABS = [
  { id: "todo", label: "Awaiting my decision" },
  { id: "mine", label: "My documents" },
  { id: "review", label: "I'm an approver" },
];

export default function Dashboard() {
  const w = useWallet();
  const [tab, setTab] = useState("todo");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!w.account) return;
    let live = true;
    setData(null);
    setError("");
    (async () => {
      const [mine, review] = await Promise.all([fetchOwnedDocuments(w.account), fetchApproverDocuments(w.account)]);
      const pending = review.filter((d) => d.status === "Pending");
      const decisions = await Promise.all(pending.map((d) => fetchMyDecision(d.id, d.currentVersion, w.account)));
      const todo = pending.filter((_, i) => decisions[i] === "None");
      if (live) setData({ mine, review, todo });
    })().catch((e) => live && setError(explainError(e)));
    return () => {
      live = false;
    };
  }, [w.account]);

  if (!w.connected) return <Hero />;

  const list = data?.[tab] ?? [];
  return (
    <section>
      <div className="page-head">
        <h1>Dashboard</h1>
        <Link to="/new" className="btn btn-primary">
          + New document
        </Link>
      </div>

      {data && (
        <div className="stats">
          <div className="stat">
            <span className="stat-num">{data.todo.length}</span>
            <span className="muted">awaiting you</span>
          </div>
          <div className="stat">
            <span className="stat-num">{data.mine.length}</span>
            <span className="muted">owned</span>
          </div>
          <div className="stat">
            <span className="stat-num">{data.mine.filter((d) => d.status === "Approved").length}</span>
            <span className="muted">owned &amp; approved</span>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? "tab-on" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
            {data && <span className="tab-count">{data[t.id].length}</span>}
          </button>
        ))}
      </div>

      <Alert>{error}</Alert>
      {!data && !error && (
        <p className="muted">
          <Spinner /> Loading from the chain…
        </p>
      )}
      {data && list.length === 0 && (
        <Empty title={tab === "todo" ? "Nothing waiting for you" : "No documents here yet"}>
          {tab === "mine" ? "Anchor your first document with “New document”." : null}
        </Empty>
      )}
      <div className="doc-list">
        {list.map((d) => (
          <DocRow key={d.id} doc={d} badge={tab === "todo" ? "needs you" : null} />
        ))}
      </div>
    </section>
  );
}
