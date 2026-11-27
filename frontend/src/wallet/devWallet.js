// Dev-only EIP-1193 wallet for the local Hardhat chain.
// The Hardhat node keeps its 20 test accounts unlocked, so transactions can be
// forwarded straight to it: no MetaMask, no private keys in the browser.
//
// Enabled only in `vite dev`, only on chain 31337, and only when opted in by
// opening the app with ?devwallet=1 (remembered until ?devwallet=0).
import { CHAIN_ID, RPC_URL } from "../lib/config.js";

const FLAG = "gp:devwallet";
const ACCOUNT = "gp:devaccount";

function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem(k);
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    return null;
  }
}

export function devWalletRequested() {
  if (!import.meta.env.DEV || CHAIN_ID !== 31337 || typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search).get("devwallet");
  if (q === "1") store(FLAG, "1");
  if (q === "0") store(FLAG, null);
  return store(FLAG) === "1";
}

export function createDevWallet() {
  const listeners = new Map();
  let id = 0;
  let accounts = null;
  let index = Number(store(ACCOUNT) ?? 0) || 0;

  const rpc = async (method, params = []) => {
    const res = await fetch(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    const json = await res.json();
    if (json.error) throw Object.assign(new Error(json.error.message), { code: json.error.code, data: json.error.data });
    return json.result;
  };
  const all = async () => (accounts ??= await rpc("eth_accounts"));
  const emit = (event, value) => (listeners.get(event) || []).forEach((fn) => fn(value));

  const wallet = {
    isGhostDevWallet: true,
    async request({ method, params }) {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return [(await all())[index]];
        case "wallet_switchEthereumChain":
        case "wallet_addEthereumChain":
          return null;
        default:
          return rpc(method, params);
      }
    },
    on(event, fn) {
      listeners.set(event, [...(listeners.get(event) || []), fn]);
    },
    removeListener(event, fn) {
      listeners.set(event, (listeners.get(event) || []).filter((f) => f !== fn));
    },
    // ---- dev helpers ----
    accounts: all,
    get index() {
      return index;
    },
    async use(i) {
      index = i;
      store(ACCOUNT, String(i));
      emit("accountsChanged", [(await all())[i]]);
    },
  };
  return wallet;
}
