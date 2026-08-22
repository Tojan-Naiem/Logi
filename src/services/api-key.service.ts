import { isAuthEnabled } from "../auth/config.js";
import { hashApiKey } from "../auth/api-key.js";
import { ApiKeyCache } from "../auth/api-key-cache.js";
import {
  findApiKeyByHash,
  findApiKeyHashByName,
  upsertApiKey,
} from "../db/queries/apiKeys.js";

const authCacheEnabled = booleanEnvironmentVariable("AUTH_CACHE_ENABLED", true);
const authCache = new ApiKeyCache(
  positiveIntegerEnvironmentVariable("AUTH_CACHE_TTL_SECONDS", 60) * 1_000,
  positiveIntegerEnvironmentVariable("AUTH_CACHE_MAX_ENTRIES", 1_000),
);
const pendingLookups = new Map<string, Promise<{ scopes: string[] } | null>>();

export async function seedLoadGeneratorKey() {
  if (!isAuthEnabled()) return;

  const key = process.env.LOADGEN_API_KEY;
  if (!key) return;

  const keyHash = hashApiKey(key);
  const existingKeyHash = await findApiKeyHashByName("load-generator");
  await upsertApiKey("load-generator", keyHash, ["ingest", "query"]);

  if (authCacheEnabled) {
    if (existingKeyHash && existingKeyHash !== keyHash) {
      authCache.delete(existingKeyHash);
    }
    authCache.set(keyHash, ["ingest", "query"]);
  }
}

export async function findApiKey(
  key: string,
): Promise<{ scopes: string[] } | null> {
  const keyHash = hashApiKey(key);
  if (!authCacheEnabled) return findApiKeyByHash(keyHash);

  const cached = authCache.get(keyHash);
  if (cached) return { scopes: cached.scopes };

  const pending = pendingLookups.get(keyHash);
  if (pending) return pending;

  const lookup = findApiKeyByHash(keyHash);
  pendingLookups.set(keyHash, lookup);

  try {
    const apiKey = await lookup;
    if (apiKey) authCache.set(keyHash, apiKey.scopes);
    return apiKey;
  } finally {
    pendingLookups.delete(keyHash);
  }
}

function booleanEnvironmentVariable(name: string, fallback: boolean) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be true or false`);
}

function positiveIntegerEnvironmentVariable(name: string, fallback: number) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value))
    throw new Error(`${name} must be a positive integer`);

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}
