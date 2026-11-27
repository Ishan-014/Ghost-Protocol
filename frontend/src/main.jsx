import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Routes, Route, Link } from "react-router-dom";
import { WalletProvider } from "./wallet/WalletContext.jsx";
import Layout from "./components/Layout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import NewDocument from "./pages/NewDocument.jsx";
import DocumentPage from "./pages/DocumentPage.jsx";
import Verify from "./pages/Verify.jsx";
import { Empty } from "./components/ui.jsx";
import { devWalletRequested, createDevWallet } from "./wallet/devWallet.js";
import "./styles.css";

// Local development only: `?devwallet=1` replaces MetaMask with the Hardhat
// node's unlocked test accounts (see wallet/devWallet.js).
if (devWalletRequested()) window.ethereum = createDevWallet();

// HashRouter keeps share-link keys in the URL fragment, which is never sent to a server.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <WalletProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="new" element={<NewDocument />} />
            <Route path="doc/:id" element={<DocumentPage />} />
            <Route path="verify" element={<Verify />} />
            <Route
              path="*"
              element={
                <Empty title="Page not found">
                  <Link to="/">Back to dashboard</Link>
                </Empty>
              }
            />
          </Route>
        </Routes>
      </HashRouter>
    </WalletProvider>
  </StrictMode>,
);
