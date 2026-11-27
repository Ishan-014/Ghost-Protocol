import { useEffect, useRef, useState } from "react";
import { hashFile } from "../services/crypto.js";
import { fmtBytes } from "../lib/format.js";

/** File picker with drag & drop that shows the file's SHA-256 as soon as it is chosen. */
export default function FileDrop({ file, onChange, disabled }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [hash, setHash] = useState("");

  useEffect(() => {
    let live = true;
    setHash("");
    if (file) hashFile(file).then((r) => live && setHash(r.hash));
    return () => {
      live = false;
    };
  }, [file]);

  const pick = (f) => f && onChange(f);

  return (
    <div
      className={`drop ${over ? "drop-over" : ""} ${file ? "drop-has" : ""}`}
      onClick={() => !disabled && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) pick(e.dataTransfer.files[0]);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
    >
      <input ref={input} type="file" hidden onChange={(e) => pick(e.target.files[0])} disabled={disabled} />
      {file ? (
        <>
          <strong>{file.name}</strong>
          <span className="muted">{fmtBytes(file.size)} · click to change</span>
          <code className="mono hash small">{hash ? `SHA-256 ${hash}` : "hashing…"}</code>
        </>
      ) : (
        <>
          <strong>Drop a file here or click to choose</strong>
          <span className="muted">It is hashed and encrypted in your browser. Only the hash goes on-chain.</span>
        </>
      )}
    </div>
  );
}
