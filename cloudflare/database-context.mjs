import { AsyncLocalStorage } from 'node:async_hooks';

// OpenNext bundles the application separately from the Worker entry point.
// Both bundles need the same request context when they run in one isolate.
const storage = process.__orlinaCloudflareDatabase ??= new AsyncLocalStorage();

export function runWithCloudflareDatabase(operation, cache, invalidations = new Set(), metrics) {
  return storage.run({ cache, invalidations, metrics }, operation);
}

export function getCloudflareRequest() {
  return storage.getStore();
}

/**
 * @template T
 * @param {() => T} createClient
 * @returns {T | undefined}
 */
export function getCloudflareDatabase(createClient) {
  const request = storage.getStore();
  if (request) return request.client ??= createClient();
}
