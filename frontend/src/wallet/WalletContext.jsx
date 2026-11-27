import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { BrowserProvider, getAddress } from "ethers";
import { CHAIN, CHAIN_ID, RPC_URL } from "../lib/config.js";

const WalletContext = createContext(null);
const hex = (n) => "0x" + n.toString(16);

export function WalletProvider({ children }) {
  const eth = typeof window !== "undefined" ? window.ethereum : undefined;
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  const sync = useCallback(async () => {
    if (!eth) return;
    const [accounts, cid] = await Promise.all([eth.request({ method: "eth_accounts" }), eth.request({ method: "eth_chainId" })]);
    setAccount(accounts[0] ? getAddress(accounts[0]) : null);
    setChainId(Number(cid));
  }, [eth]);

  // Restore an existing connection and follow wallet changes.
  useEffect(() => {
    if (!eth) return;
    sync().catch(() => {});
    const onAccounts = (a) => setAccount(a[0] ? getAddress(a[0]) : null);
    const onChain = (c) => setChainId(Number(c));
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, [eth, sync]);

  const switchNetwork = useCallback(async () => {
    if (!eth) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex(CHAIN_ID) }] });
    } catch (e) {
      if (e.code !== 4902 && e?.data?.originalError?.code !== 4902) throw e;
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hex(CHAIN_ID),
            chainName: CHAIN.name,
            rpcUrls: [RPC_URL],
            nativeCurrency: CHAIN.currency,
            ...(CHAIN.explorer ? { blockExplorerUrls: [CHAIN.explorer] } : {}),
          },
        ],
      });
    }
    await sync();
  }, [eth, sync]);

  const connect = useCallback(async () => {
    setError("");
    if (!eth) {
      setError("No wallet found. Install MetaMask to continue.");
      return;
    }
    setConnecting(true);
    try {
      await eth.request({ method: "eth_requestAccounts" });
      await sync();
      const cid = Number(await eth.request({ method: "eth_chainId" }));
      if (cid !== CHAIN_ID) await switchNetwork();
    } catch (e) {
      setError(e.code === 4001 ? "Connection request was rejected." : e.message || String(e));
    } finally {
      setConnecting(false);
    }
  }, [eth, sync, switchNetwork]);

  /** Fresh signer for each transaction (follows account switches). */
  const getSigner = useCallback(async () => {
    if (!eth || !account) throw new Error("Connect your wallet first.");
    if (chainId !== CHAIN_ID) throw new Error(`Switch your wallet to ${CHAIN.name}.`);
    return new BrowserProvider(eth).getSigner(account);
  }, [eth, account, chainId]);

  const value = useMemo(
    () => ({
      hasWallet: !!eth,
      account,
      chainId,
      connected: !!account,
      wrongNetwork: !!account && chainId !== CHAIN_ID,
      connecting,
      error,
      connect,
      switchNetwork,
      getSigner,
    }),
    [eth, account, chainId, connecting, error, connect, switchNetwork, getSigner],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
