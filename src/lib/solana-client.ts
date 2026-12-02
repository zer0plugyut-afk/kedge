"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { useCallback } from "react";
import { api } from "./api";
import { actionMessage, type SignedAction } from "./sign";

const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytesToB64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Wallet actions. Transactions are built by Kedge's server, signed here in the wallet, and relayed by the server, so
 * the browser never needs an RPC endpoint. Settings and paper trades are signed messages, which cost nothing.
 */
export function useKedgeWallet() {
  const { publicKey, signTransaction, signMessage, connected } = useWallet();
  const wallet = publicKey?.toBase58() ?? null;

  const signAndSend = useCallback(
    async (kind: "setup" | "delegate" | "revoke" | "deposit" | "allowance" | "allowance-revoke", build: () => Promise<{ tx: string }>) => {
      if (!wallet || !signTransaction) throw new Error("Connect a wallet that can sign transactions");
      const { tx } = await build();
      const signed = await signTransaction(VersionedTransaction.deserialize(b64ToBytes(tx)));
      return api<{ sig: string; url: string }>("/api/tx/send", { body: { wallet, kind, tx: bytesToB64(signed.serialize()) } });
    },
    [wallet, signTransaction],
  );

  const signAction = useCallback(
    async <T,>(action: SignedAction, payload: unknown, path: string): Promise<T> => {
      if (!wallet || !signMessage) throw new Error("This wallet can't sign messages");
      const message = actionMessage(action, wallet, payload, nonce(), new Date().toISOString());
      const sig = await signMessage(new TextEncoder().encode(message));
      return api<T>(path, { body: { message, signature: bs58.encode(sig) } });
    },
    [wallet, signMessage],
  );

  return { wallet, connected, signAndSend, signAction };
}
