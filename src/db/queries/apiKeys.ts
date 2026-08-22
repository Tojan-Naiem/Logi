import { eq } from "drizzle-orm";

import { db } from "../index.js";
import { apiKeys } from "../schema.js";

export async function findApiKeyByHash(keyHash: string) {
  const [apiKey] = await db
    .select({ scopes: apiKeys.scopes })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, keyHash))
    .limit(1);

  return apiKey ?? null;
}

export async function findApiKeyHashByName(name: string) {
  const [apiKey] = await db
    .select({ keyHash: apiKeys.keyHash })
    .from(apiKeys)
    .where(eq(apiKeys.name, name))
    .limit(1);

  return apiKey?.keyHash ?? null;
}

export async function upsertApiKey(
  name: string,
  keyHash: string,
  scopes: string[],
) {
  await db
    .insert(apiKeys)
    .values({ name, keyHash, scopes })
    .onConflictDoUpdate({
      target: apiKeys.name,
      set: { keyHash, scopes },
    });
}
