/** The exact text a wallet signs for Kedge actions. Built the same way in the browser and checked on the server. */
export type SignedAction = "save-guard" | "open-position" | "close-position" | "flash-guard";

const VERBS: Record<SignedAction, string> = {
  "save-guard": "save your guard settings",
  "open-position": "open a paper position",
  "close-position": "close a paper position",
  "flash-guard": "turn the Flash Trade guard on or off",
};

export function actionMessage(action: SignedAction, wallet: string, payload: unknown, nonce: string, issued: string): string {
  return [`Kedge (Solana devnet) asks you to sign this to ${VERBS[action]}.`, "It moves no funds and costs nothing.", "", `Action: ${action}`, `Wallet: ${wallet}`, `Payload: ${JSON.stringify(payload)}`, `Nonce: ${nonce}`, `Issued: ${issued}`].join("\n");
}

export function parseMessage(text: string): { action: string; wallet: string; payload: unknown; nonce: string; issued: string } | null {
  const get = (k: string) => text.match(new RegExp(`^${k}: (.*)$`, "m"))?.[1];
  const action = get("Action"), wallet = get("Wallet"), payload = get("Payload"), nonce = get("Nonce"), issued = get("Issued");
  if (!action || !wallet || !payload || !nonce || !issued) return null;
  try {
    return { action, wallet, payload: JSON.parse(payload), nonce, issued };
  } catch {
    return null;
  }
}
