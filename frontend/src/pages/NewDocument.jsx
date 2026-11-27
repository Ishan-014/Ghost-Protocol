import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useWallet } from "../wallet/WalletContext.jsx";
import { registerDocument, validateApprovers, explainError, MAX_APPROVERS } from "../services/ghost.js";
import { shareLink } from "../services/keys.js";
import FileDrop from "../components/FileDrop.jsx";
import { Alert, Steps, CopyButton } from "../components/ui.jsx";

const STEPS = ["hash", "encrypt", "upload", "sign", "mine", "done"];

/** datetime-local value → unix seconds (0 when empty) */
export const toUnix = (v) => (v ? Math.floor(new Date(v).getTime() / 1000) : 0);

export default function NewDocument() {
  const w = useWallet();
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState("");
  const [approvers, setApprovers] = useState(["", ""]);
  const [threshold, setThreshold] = useState(1);
  const [deadline, setDeadline] = useState("");
  const [step, setStep] = useState(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const filled = approvers.filter((a) => a.trim());
  const check = useMemo(() => validateApprovers(approvers, w.account), [approvers, w.account]);
  const maxThreshold = Math.max(1, filled.length);
  const busy = step && step !== "done" && !error;

  const setApprover = (i, v) => setApprovers((list) => list.map((a, j) => (j === i ? v : a)));
  const removeApprover = (i) => setApprovers((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : [""]));

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!file) return setError("Choose a file to anchor.");
    if (!title.trim()) return setError("Give the document a title.");
    if (check.error) return setError(check.error);
    const m = Math.min(threshold, check.approvers.length);
    const dl = toUnix(deadline);
    if (dl && dl <= Date.now() / 1000) return setError("The deadline must be in the future.");

    try {
      const signer = await w.getSigner();
      const res = await registerDocument(
        { file, title: title.trim(), approvers: check.approvers, threshold: m, deadline: dl },
        signer,
        setStep,
      );
      setResult(res);
    } catch (err) {
      setError(explainError(err));
    }
  }

  if (!w.connected) {
    return (
      <section className="card narrow">
        <h1>New document</h1>
        <p className="muted">Connect your wallet to anchor a document.</p>
        <button className="btn btn-primary" onClick={w.connect}>
          Connect wallet
        </button>
      </section>
    );
  }

  if (result) {
    const link = shareLink(result.docId, 1, result.key);
    return (
      <section className="card narrow">
        <h1>Document #{result.docId} anchored</h1>
        <Steps steps={STEPS} current="done" />
        <p>
          Share this link with your approvers. It contains the decryption key in the part after <code>#</code>, which
          browsers never send to a server.
        </p>
        <div className="share">
          <code className="mono small share-link">{link}</code>
          <CopyButton text={link} label="Copy link" />
        </div>
        <Alert kind="info">
          Anyone with the link can read the file. Send it privately. The key is also saved in this browser.
        </Alert>
        <div className="row">
          <Link className="btn btn-primary" to={`/doc/${result.docId}`}>
            Open document
          </Link>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setResult(null);
              setFile(null);
              setTitle("");
              setStep(null);
            }}
          >
            Anchor another
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card narrow">
      <h1>New document</h1>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>File</span>
          <FileDrop file={file} onChange={setFile} disabled={busy} />
        </label>

        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Service Agreement 2026" maxLength={120} disabled={busy} />
        </label>

        <fieldset className="field" disabled={busy}>
          <span>
            Approvers <span className="muted">({filled.length}/{MAX_APPROVERS})</span>
          </span>
          {approvers.map((a, i) => (
            <div className="approver-input" key={i}>
              <input className="mono" value={a} onChange={(e) => setApprover(i, e.target.value)} placeholder="0x… wallet address" spellCheck={false} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeApprover(i)} aria-label="Remove approver">
                ✕
              </button>
            </div>
          ))}
          {approvers.length < MAX_APPROVERS && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setApprovers((l) => [...l, ""])}>
              + Add approver
            </button>
          )}
          {filled.length > 0 && check.error && <small className="field-error">{check.error}</small>}
        </fieldset>

        <div className="grid-2">
          <label className="field">
            <span>Approvals required</span>
            <select value={Math.min(threshold, maxThreshold)} onChange={(e) => setThreshold(Number(e.target.value))} disabled={busy}>
              {Array.from({ length: maxThreshold }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} of {filled.length || 1}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              Deadline <span className="muted">(optional)</span>
            </span>
            <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} disabled={busy} />
          </label>
        </div>

        <Alert>{error}</Alert>
        {step && <Steps steps={STEPS} current={step} failed={!!error} />}

        <button className="btn btn-primary btn-lg" type="submit" disabled={busy || w.wrongNetwork}>
          {busy ? "Working…" : "Encrypt, store & anchor"}
        </button>
      </form>
    </section>
  );
}
