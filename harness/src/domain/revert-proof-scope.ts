import { AsyncLocalStorage } from "node:async_hooks";

export interface IsolatedReverseValue {
  tree: string | null;
  allowedPaths: Set<string>;
}

interface RevertProofScope {
  reverseResults: Map<string, { tree: string | null; allowedPaths: string[] }>;
}

const current = new AsyncLocalStorage<RevertProofScope>();

/** Reuse immutable isolated reverse-patch proofs only within a single apply. */
export function withRevertProofScope<T>(run: () => T): T {
  if (current.getStore()) return run();
  return current.run({ reverseResults: new Map() }, run);
}

export function cachedIsolatedReverse(
  key: string | null,
  compute: () => IsolatedReverseValue
): IsolatedReverseValue {
  const scope = current.getStore();
  if (!scope || key === null) return compute();
  const cached = scope.reverseResults.get(key);
  if (cached) return { tree: cached.tree, allowedPaths: new Set(cached.allowedPaths) };
  const computed = compute();
  scope.reverseResults.set(key, { tree: computed.tree, allowedPaths: [...computed.allowedPaths] });
  return { tree: computed.tree, allowedPaths: new Set(computed.allowedPaths) };
}
