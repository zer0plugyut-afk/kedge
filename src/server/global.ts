import "server-only";

/**
 * One instance per server process. Next.js can load server modules more than once (instrumentation, route handlers),
 * so state that must be shared (keeper, top-up queue, replay, caches) lives on globalThis.
 */
export function shared<T>(key: string, init: () => T): T {
  const g = globalThis as unknown as Record<string, T>;
  return (g[`__kedge_${key}`] ??= init());
}
