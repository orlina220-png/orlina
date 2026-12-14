import { AsyncLocalStorage } from 'node:async_hooks';

// OpenNext bundles the application separately from the Worker entry point.
// Both bundles need the same request context when they run in one isolate.
const storage = process.__orlinaCloudflareDatabase ??= new AsyncLocalStorage();

/**
 * @template T
 * @param {() => T} operation
 * @param {unknown} [cache]
 * @param {Set<string>} [invalidations]
 * @param {unknown} [metrics]
 * @param {{ client?: unknown }} [database] A Durable Object's holder, shared by all of its requests.
 * @returns {T}
 */
export function runWithCloudflareDatabase(operation, cache, invalidations = new Set(), metrics, database) {
  return storage.run({ cache, invalidations, metrics, database }, operation);
}

export function getCloudflareRequest() {
  return storage.getStore();
}

/**
 * A Durable Object can keep sockets open across its requests, so its client is shared by them.
 * A plain Worker request owns its sockets, so it gets a client of its own.
 * @template T
 * @param {(sharedByDurableObject: boolean) => T} createClient
 * @returns {T | undefined}
 */
export function getCloudflareDatabase(createClient) {
  const request = storage.getStore();
  if (!request) return undefined;
  if (request.database) return request.database.client ??= createClient(true);
  return request.client ??= createClient(false);
}
