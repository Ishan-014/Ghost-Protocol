import { useState } from "react";
import { shortAddr, sameAddr } from "../lib/format.js";

export function StatusPill({ status }) {
  return <span className={`pill pill-${status.toLowerCase()}`}>{status}</span>;
}

export function DecisionPill({ decision }) {
  const label = decision === "None" ? "Waiting" : decision;
  return <span className={`pill pill-${decision === "None" ? "none" : decision.toLowerCase()}`}>{label}</span>;
}

export function CopyButton({ text, label = "Copy" }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
      {done ? "Copied" : label}
    </button>
  );
}

export function Address({ address, me }) {
  return (
    <span className="mono addr" title={address}>
      {shortAddr(address)}
      {sameAddr(address, me) && <span className="you">you</span>}
    </span>
  );
}

export function Hash({ value }) {
  return (
    <span className="hash-row">
      <code className="mono hash" title={value}>
        {value}
      </code>
      <CopyButton text={value} />
    </span>
  );
}

export function Alert({ kind = "error", children }) {
  if (!children) return null;
  return <div className={`alert alert-${kind}`}>{children}</div>;
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

const STEP_LABELS = {
  hash: "Hashing file (SHA-256)",
  encrypt: "Encrypting (AES-256-GCM)",
  upload: "Storing encrypted file",
  sign: "Confirm in your wallet",
  mine: "Waiting for the block",
  done: "Confirmed on-chain",
};

/** Progress list for a multi-step write. `steps` is the subset to show. */
export function Steps({ steps, current, failed }) {
  const idx = steps.indexOf(current);
  return (
    <ol className="steps">
      {steps.map((s, i) => {
        const state = i < idx || current === "done" ? "done" : i === idx ? (failed ? "failed" : "active") : "todo";
        return (
          <li key={s} className={`step step-${state}`}>
            <span className="step-dot">{state === "done" ? "✓" : state === "failed" ? "!" : i + 1}</span>
            {STEP_LABELS[s]}
            {state === "active" && <Spinner />}
          </li>
        );
      })}
    </ol>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <div className="empty-ghost" aria-hidden="true">
        👻
      </div>
      <strong>{title}</strong>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}
