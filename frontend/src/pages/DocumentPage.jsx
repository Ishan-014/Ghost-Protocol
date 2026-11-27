import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useWallet } from "../wallet/WalletContext.jsx";
import * as gp from "../services/ghost.js";
import { loadKey, saveKey, shareLink } from "../services/keys.js";
import { gatewayUrl } from "../services/storage.js";
import FileDrop from "../components/FileDrop.jsx";
import AuditTrail from "../components/AuditTrail.jsx";
import { StatusPill, DecisionPill, Address, Hash, Alert, Steps, Spinner, CopyButton, Empty } from "../components/ui.jsx";
import { fmtTime, relative, sameAddr } from "../lib/format.js";
import { toUnix } from "./NewDocument.jsx";

const TX_STEPS = ["sign", "mine", "done"];
const UPLOAD_STEPS = ["hash", "encrypt", "upload", "sign", "mine", "done"];

/** Runs one write action and tracks its step / error. */
function useAction(onDone) {
  const [state, setState] = useState({ name: null, step: null, error: "" });
  const run = useCallback(
    async (name, fn) => {
      setState({ name, step: "sign", error: "" });
      try {
        const res = await fn((step) => setState((s) => ({ ...s, step })));
        setState({ name, step: "done", error: "" });
        onDone?.(res);
        return res;
      } catch (e) {
        setState((s) => ({ ...s, error: gp.explainError(e) }));
      }
    },
    [onDone],
  );
  const busy = !!state.name && state.step !== "done" && !state.error;
  return { ...state, busy, run, reset: () => setState({ name: null, step: null, error: "" }) };
}

// ---------------------------------------------------------------------------

function DecisionPanel({ doc, onChanged }) {
  const w = useWallet();
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const act = useAction(onChanged);

  return (
    <div className="card action-card">
      <h3>Your decision on version {doc.currentVersion}</h3>
      <p className="muted">
        {doc.approvalCount} of {doc.threshold} required approvals so far
        {doc.deadline ? ` · closes ${relative(doc.deadline)}` : ""}. Read the file below before deciding.
      </p>
      {!rejecting ? (
        <div className="row">
          <button className="btn btn-success" disabled={act.busy} onClick={() => act.run("approve", async (s) => gp.approveDocument(doc.id, await w.getSigner(), s))}>
            Approve
          </button>
          <button className="btn btn-danger-ghost" disabled={act.busy} onClick={() => setRejecting(true)}>
            Reject…
          </button>
        </div>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            act.run("reject", async (s) => gp.rejectDocument(doc.id, reason.trim(), await w.getSigner(), s));
          }}
        >
          <label className="field">
            <span>Reason (stored publicly on-chain)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} placeholder="What needs to change?" required />
          </label>
          <div className="row">
            <button className="btn btn-danger" type="submit" disabled={act.busy || !reason.trim()}>
              Reject version {doc.currentVersion}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setRejecting(false)} disabled={act.busy}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <Alert>{act.error}</Alert>
      {act.name && <Steps steps={TX_STEPS} current={act.step} failed={!!act.error} />}
    </div>
  );
}

function OwnerPanel({ doc, canRecordExpiry, onChanged }) {
  const w = useWallet();
  const [mode, setMode] = useState(null); // 'revise' | 'revoke'
  const [file, setFile] = useState(null);
  const [deadline, setDeadline] = useState("");
  const [revised, setRevised] = useState(null);
  const act = useAction((res) => {
    if (res?.key) setRevised(res);
    onChanged();
  });

  if (doc.status === "Revoked") return null;

  return (
    <div className="card action-card">
      <h3>Owner actions</h3>
      {!mode && (
        <div className="row">
          <button className="btn btn-primary" onClick={() => (setMode("revise"), act.reset(), setRevised(null))}>
            Upload new version
          </button>
          <button className="btn btn-danger-ghost" onClick={() => (setMode("revoke"), act.reset())}>
            Revoke document
          </button>
          {canRecordExpiry && (
            <button className="btn btn-ghost" disabled={act.busy} onClick={() => act.run("expire", async (s) => gp.markExpired(doc.id, await w.getSigner(), s))}>
              Record expiry on-chain
            </button>
          )}
        </div>
      )}

      {mode === "revise" && !revised && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const dl = toUnix(deadline);
            if (!file) return;
            act.run("revise", async (s) => gp.reviseDocument({ docId: doc.id, file, deadline: dl }, await w.getSigner(), s));
          }}
        >
          <p className="muted">A new version resets all approvals. Earlier versions stay verifiable.</p>
          <FileDrop file={file} onChange={setFile} disabled={act.busy} />
          <label className="field">
            <span>
              New deadline <span className="muted">(optional)</span>
            </span>
            <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} disabled={act.busy} />
          </label>
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={!file || act.busy}>
              Anchor version {doc.currentVersion + 1}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setMode(null)} disabled={act.busy}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {revised && (
        <>
          <Alert kind="success">Version {revised.version} anchored. Send the new link to your approvers:</Alert>
          <div className="share">
            <code className="mono small share-link">{shareLink(doc.id, revised.version, revised.key)}</code>
            <CopyButton text={shareLink(doc.id, revised.version, revised.key)} label="Copy link" />
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => (setMode(null), setRevised(null), setFile(null))}>
            Done
          </button>
        </>
      )}

      {mode === "revoke" && (
        <div className="confirm">
          <p>
            Revoking is <strong>permanent</strong>. The document can no longer be approved or revised, and verification will
            report it as Revoked.
          </p>
          <div className="row">
            <button className="btn btn-danger" disabled={act.busy} onClick={() => act.run("revoke", async (s) => gp.revokeDocument(doc.id, await w.getSigner(), s))}>
              Yes, revoke
            </button>
            <button className="btn btn-ghost" onClick={() => setMode(null)} disabled={act.busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <Alert>{act.error}</Alert>
      {act.name && act.name !== "revise" && <Steps steps={TX_STEPS} current={act.step} failed={!!act.error} />}
      {act.name === "revise" && !revised && <Steps steps={UPLOAD_STEPS} current={act.step} failed={!!act.error} />}
    </div>
  );
}

function FilePanel({ docId, version, isOwner }) {
  const [key, setKey] = useState("");
  const [state, setState] = useState({ busy: false, error: "", result: null });

  useEffect(() => {
    setKey(loadKey(version.cid) || "");
    setState({ busy: false, error: "", result: null });
  }, [version.cid]);

  async function download() {
    setState({ busy: true, error: "", result: null });
    try {
      const res = await gp.downloadVersion(version, key);
      saveKey(version.cid, key.trim());
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setState({ busy: false, error: "", result: res });
    } catch (e) {
      setState({ busy: false, error: gp.explainError(e), result: null });
    }
  }

  const gw = gatewayUrl(version.cid);
  return (
    <div className="card">
      <h3>File · version {version.version}</h3>
      <dl className="kv">
        <dt>SHA-256</dt>
        <dd>
          <Hash value={version.hash} />
        </dd>
        <dt>Storage</dt>
        <dd className="mono small break">
          {gw ? (
            <a href={gw} target="_blank" rel="noreferrer">
              {version.cid}
            </a>
          ) : (
            version.cid
          )}
        </dd>
        <dt>Anchored</dt>
        <dd>{fmtTime(version.timestamp)}</dd>
      </dl>
      <label className="field">
        <span>Decryption key</span>
        <input className="mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the key you were sent" spellCheck={false} />
      </label>
      <div className="row">
        <button className="btn btn-primary" onClick={download} disabled={!key.trim() || state.busy}>
          {state.busy ? <Spinner /> : null} Download &amp; decrypt
        </button>
        {isOwner && key && <CopyButton text={shareLink(docId, version.version, key)} label="Copy share link" />}
      </div>
      <Alert>{state.error}</Alert>
      {state.result &&
        (state.result.hashMatches ? (
          <Alert kind="success">Integrity check passed: the decrypted file matches the on-chain SHA-256.</Alert>
        ) : (
          <Alert>Integrity check FAILED: the decrypted file does not match the on-chain hash.</Alert>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

export default function DocumentPage() {
  const { id } = useParams();
  const docId = Number(id);
  const [params] = useSearchParams();
  const w = useWallet();

  const [doc, setDoc] = useState(null);
  const [versions, setVersions] = useState([]);
  const [events, setEvents] = useState([]);
  const [selected, setSelected] = useState(null); // version number
  const [decisions, setDecisions] = useState([]);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const lastCurrent = useRef(null);

  // Navigating to another document starts fresh.
  useEffect(() => {
    lastCurrent.current = null;
    setSelected(null);
    setDoc(null);
  }, [docId]);

  // Document, versions and event log.
  useEffect(() => {
    let live = true;
    setError("");
    (async () => {
      const [d, v, ev] = await Promise.all([gp.fetchDocument(docId), gp.fetchVersions(docId), gp.fetchEvents(docId)]);
      if (!live) return;
      // A share link carries ?v=<version>&key=<key>: remember the key for that version.
      const linkV = Number(params.get("v"));
      const linkKey = params.get("key");
      if (linkKey && v[linkV - 1]) saveKey(v[linkV - 1].cid, linkKey);
      setDoc(d);
      setVersions(v);
      setEvents(ev);
      // First load: the share link's version (or current). Later: keep the user's
      // pick, unless a new version was just anchored, then jump to it.
      const isNewVersion = lastCurrent.current !== null && lastCurrent.current !== d.currentVersion;
      lastCurrent.current = d.currentVersion;
      setSelected((s) => (s && !isNewVersion ? s : !s && linkV && v[linkV - 1] ? linkV : d.currentVersion));
    })().catch((e) => live && setError(gp.explainError(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, tick]);

  // Decisions for the selected version.
  useEffect(() => {
    if (!selected) return;
    let live = true;
    gp.fetchDecisions(docId, selected)
      .then((r) => live && setDecisions(r))
      .catch((e) => live && setError(gp.explainError(e)));
    return () => {
      live = false;
    };
  }, [docId, selected, tick]);

  if (error && !doc) {
    return <Empty title={error}>{<Link to="/">Back to dashboard</Link>}</Empty>;
  }
  if (!doc) {
    return (
      <p className="muted">
        <Spinner /> Loading document #{docId}…
      </p>
    );
  }

  const me = w.account;
  const isOwner = sameAddr(doc.owner, me);
  const myDecision = decisions.find((d) => sameAddr(d.approver, me))?.decision;
  const canDecide = selected === doc.currentVersion && doc.status === "Pending" && myDecision === "None";
  const expiryRecorded = events.some((e) => e.name === "Expired" && Number(e.args.version) === doc.currentVersion);
  const canRecordExpiry = doc.status === "Expired" && !expiryRecorded;
  const reasons = Object.fromEntries(
    events.filter((e) => e.name === "Rejected" && Number(e.args.version) === selected).map((e) => [e.args.approver.toLowerCase(), e.args.reason]),
  );
  const version = versions[selected - 1];

  return (
    <section className="doc-page">
      <Link to="/" className="muted back">
        ← Dashboard
      </Link>
      <div className="page-head">
        <h1>
          <span className="doc-id mono">#{doc.id}</span> {doc.title || "Untitled"}
        </h1>
        <StatusPill status={doc.status} />
      </div>

      <div className="summary">
        <div>
          <span className="label">Owner</span>
          <Address address={doc.owner} me={me} />
        </div>
        <div>
          <span className="label">Approvals</span>
          <strong>
            {doc.approvalCount} / {doc.threshold}
          </strong>
          <span className="muted"> of {doc.approvers.length}</span>
        </div>
        <div>
          <span className="label">Version</span>
          <strong>v{doc.currentVersion}</strong>
        </div>
        <div>
          <span className="label">Created</span>
          {fmtTime(doc.createdAt)}
        </div>
        <div>
          <span className="label">Deadline</span>
          {doc.deadline ? `${fmtTime(doc.deadline)} (${relative(doc.deadline)})` : "None"}
        </div>
      </div>

      <Alert>{error}</Alert>
      {w.connected && canDecide && <DecisionPanel doc={doc} onChanged={refresh} />}
      {w.connected && isOwner && <OwnerPanel doc={doc} canRecordExpiry={canRecordExpiry} onChanged={refresh} />}
      {w.connected && !isOwner && canRecordExpiry && (
        <Alert kind="info">The deadline passed without enough approvals. The owner can record the expiry or upload a new version.</Alert>
      )}

      <div className="grid-doc">
        <div className="card">
          <h3>Versions</h3>
          <ul className="versions">
            {[...versions].reverse().map((v) => (
              <li key={v.version}>
                <button className={`version ${v.version === selected ? "version-on" : ""}`} onClick={() => setSelected(v.version)}>
                  <strong>v{v.version}</strong>
                  {v.version === doc.currentVersion && <span className="badge">current</span>}
                  <span className="muted small">{fmtTime(v.timestamp)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h3>Approvers · version {selected}</h3>
          <ul className="approvers">
            {decisions.map((d) => (
              <li key={d.approver}>
                <div className="approver-line">
                  <Address address={d.approver} me={me} />
                  <DecisionPill decision={d.decision} />
                </div>
                {reasons[d.approver.toLowerCase()] && <p className="reason">“{reasons[d.approver.toLowerCase()]}”</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {version && <FilePanel docId={doc.id} version={version} isOwner={isOwner} />}

      <div className="card" style={{ marginTop: "1rem" }}>
        <div className="page-head" style={{ marginBottom: "0.75rem" }}>
          <h3 style={{ margin: 0 }}>Audit trail</h3>
          {version && (
            <Link className="btn btn-ghost btn-sm" to={`/verify?hash=${version.hash}`}>
              Public verification of v{version.version}
            </Link>
          )}
        </div>
        <AuditTrail events={events} owner={doc.owner} me={me} />
      </div>
    </section>
  );
}
