import "server-only";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { actionMessage, parseMessage, type SignedAction } from "@/lib/sign";
import { store } from "./store";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function walletKey(raw: unknown): PublicKey {
  try {
    const pk = new PublicKey(String(raw));
    if (!PublicKey.isOnCurve(pk.toBytes())) throw new Error();
    return pk;
  } catch {
    throw new HttpError(400, "Not a valid Solana wallet address");
  }
}

/**
 * Verifies a wallet-signed action: the text must be the exact message for this action and payload, signed by the
 * wallet it names, issued in the last 5 minutes, with a nonce never used before.
 */
export function verifySigned<T>(action: SignedAction, body: { message?: string; signature?: string }): { wallet: string; payload: T } {
  const m = body.message ? parseMessage(body.message) : null;
  if (!m || m.action !== action) throw new HttpError(400, "Malformed signed message");
  const pk = walletKey(m.wallet);
  if (actionMessage(action, m.wallet, m.payload, m.nonce, m.issued) !== body.message) throw new HttpError(400, "Message text doesn't match");
  const age = Date.now() - Date.parse(m.issued);
  if (!(age > -60_000 && age < 5 * 60_000)) throw new HttpError(400, "Signature expired, please sign again");
  let ok = false;
  try {
    ok = nacl.sign.detached.verify(new TextEncoder().encode(body.message), bs58.decode(body.signature ?? ""), pk.toBytes());
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(401, "Signature doesn't match the wallet");
  if (!/^[0-9a-f]{16,64}$/.test(m.nonce) || !store.useNonce(m.nonce)) throw new HttpError(400, "This signature was already used");
  return { wallet: m.wallet, payload: m.payload as T };
}

/** JSON route wrapper: typed errors become clean JSON responses; nothing secret is echoed. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A): Promise<Response> => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : Response.json(out, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const message = e instanceof HttpError ? e.message : "Something went wrong on the server. Try again in a moment.";
      if (!(e instanceof HttpError)) console.error("[kedge]", (e as Error).message, process.env.KEDGE_DEBUG ? (e as Error).stack?.split("\n").slice(1, 6).join(" | ") : "");
      return Response.json({ error: message }, { status });
    }
  };
}

const hits = new Map<string, number[]>();
/** Small in-memory rate limit per key. */
export function limit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const xs = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (xs.length >= max) throw new HttpError(429, "Too many requests, slow down a little");
  xs.push(now);
  hits.set(key, xs);
}
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).at(-1) ?? "local";
