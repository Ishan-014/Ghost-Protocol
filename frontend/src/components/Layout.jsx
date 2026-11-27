import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import ErrorBoundary from "./ErrorBoundary.jsx";
import { useWallet } from "../wallet/WalletContext.jsx";
import { CHAIN, deployment } from "../lib/config.js";
import { storageMode } from "../services/storage.js";
import { shortAddr } from "../lib/format.js";
import { Alert } from "./ui.jsx";

/** Account switcher shown only when the dev wallet is active. */
function DevAccountSwitcher() {
  const [accounts, setAccounts] = useState([]);
  const dev = window.ethereum?.isGhostDevWallet ? window.ethereum : null;
  useEffect(() => {
    dev?.accounts().then((a) => setAccounts(a.slice(0, 6)));
  }, [dev]);
  if (!dev || accounts.length === 0) return null;
  return (
    <select className="dev-switch" value={dev.index} onChange={(e) => dev.use(Number(e.target.value))} title="Dev wallet: Hardhat test account">
      {accounts.map((a, i) => (
        <option key={a} value={i}>
          Dev #{i} {shortAddr(a)}
        </option>
      ))}
    </select>
  );
}

function WalletButton() {
  const w = useWallet();
  if (!w.connected) {
    return (
      <button className="btn btn-primary" onClick={w.connect} disabled={w.connecting}>
        {w.connecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }
  if (w.wrongNetwork) {
    return (
      <button className="btn btn-warn" onClick={w.switchNetwork}>
        Switch to {CHAIN.name}
      </button>
    );
  }
  return (
    <span className="wallet-chip" title={w.account}>
      <span className="dot" /> {shortAddr(w.account)}
    </span>
  );
}

export default function Layout() {
  const w = useWallet();
  const location = useLocation();
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/ghost.svg" alt="" width="28" height="28" />
          <span>Ghost Protocol</span>
        </NavLink>
        <nav className="nav">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/new">New document</NavLink>
          <NavLink to="/verify">Verify</NavLink>
        </nav>
        <DevAccountSwitcher />
        <WalletButton />
      </header>

      <main className="container">
        {!deployment && (
          <Alert>
            No contract deployment found for this network. In <code>contracts/</code> run <code>npm run node</code> then{" "}
            <code>npm run deploy:local</code>.
          </Alert>
        )}
        <Alert>{w.error}</Alert>
        <ErrorBoundary resetKey={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="footer muted">
        <span>
          {CHAIN.name}
          {deployment && (
            <>
              {" · "}contract <code className="mono">{shortAddr(deployment.address)}</code>
            </>
          )}
        </span>
        <span>Storage: {storageMode() === "ipfs" ? "IPFS (Pinata)" : "this browser (local demo mode)"}</span>
      </footer>
    </div>
  );
}
