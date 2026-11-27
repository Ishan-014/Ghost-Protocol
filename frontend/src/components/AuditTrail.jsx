import { CHAIN } from "../lib/config.js";
import { fmtTime, shortHash } from "../lib/format.js";
import { Address } from "./ui.jsx";

const ICONS = {
  Registered: "＋",
  Approved: "✓",
  Rejected: "✕",
  Finalized: "★",
  Revised: "↻",
  Expired: "⏱",
  Revoked: "⊘",
};

function describe(e, owner, me) {
  const a = e.args;
  const v = Number(a.version ?? 1);
  switch (e.name) {
    case "Registered":
      return (
        <>
          <Address address={a.owner} me={me} /> anchored <strong>v1</strong>, requiring {Number(a.threshold)} of {a.approvers.length} approvals
          {Number(a.deadline) ? ` by ${fmtTime(Number(a.deadline))}` : ""}
        </>
      );
    case "Approved":
      return (
        <>
          <Address address={a.approver} me={me} /> approved <strong>v{v}</strong> ({Number(a.approvalCount)} so far)
        </>
      );
    case "Rejected":
      return (
        <>
          <Address address={a.approver} me={me} /> rejected <strong>v{v}</strong>: <em>“{a.reason}”</em>
        </>
      );
    case "Finalized":
      return (
        <>
          <strong>v{v}</strong> reached its approval threshold and is <strong>approved</strong>
        </>
      );
    case "Revised":
      return (
        <>
          <Address address={owner} me={me} /> anchored <strong>v{v}</strong>; approvals reset
        </>
      );
    case "Expired":
      return (
        <>
          <strong>v{v}</strong> expired: the deadline passed before enough approvals
        </>
      );
    case "Revoked":
      return (
        <>
          <Address address={owner} me={me} /> revoked the document
        </>
      );
    default:
      return e.name;
  }
}

/** Chronological, on-chain history of one document, built from contract events. */
export default function AuditTrail({ events, owner, me }) {
  if (!events?.length) return <p className="muted">No events yet.</p>;
  return (
    <ol className="timeline">
      {events.map((e) => (
        <li key={`${e.txHash}-${e.logIndex}`} className={`tl tl-${e.name.toLowerCase()}`}>
          <span className="tl-icon" aria-hidden="true">
            {ICONS[e.name] ?? "•"}
          </span>
          <div className="tl-body">
            <div>{describe(e, owner, me)}</div>
            <div className="tl-meta muted small">
              {fmtTime(e.timestamp)} · block {e.blockNumber} ·{" "}
              {CHAIN.explorer ? (
                <a href={`${CHAIN.explorer}/tx/${e.txHash}`} target="_blank" rel="noreferrer" className="mono">
                  {shortHash(e.txHash)}
                </a>
              ) : (
                <span className="mono" title={e.txHash}>
                  {shortHash(e.txHash)}
                </span>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
