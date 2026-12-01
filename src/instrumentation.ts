/** Starts the keeper loop once per server process (Node runtime only). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startKeeper } = await import("./server/keeper");
  const { ensureDemo } = await import("./server/demo");
  startKeeper();
  void ensureDemo().catch((e) => console.error("[kedge] demo setup:", (e as Error).message));
}
