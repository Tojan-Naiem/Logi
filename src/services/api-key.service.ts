import { isAuthEnabled } from "../auth/config.js";
import { hashApiKey } from "../auth/api-key.js";
import { db } from "../db/index.js";
import { apiKeys } from "../db/schema.js";
import { eq } from "drizzle-orm";

export async function seedLoadGeneratorKey() {
  if (!isAuthEnabled()) return;

  const key = process.env.LOADGEN_API_KEY;
  if (!key) return;

  const keyHash = hashApiKey(key);

  await db
    .insert(apiKeys)
    .values({
      name: "load-generator",
      keyHash,
      scopes: ["ingest", "query"],
    })
    .onConflictDoUpdate({
      target: apiKeys.name,
      set: {
        keyHash,
        scopes: ["ingest", "query"],
      },
    });
}

export async function findApiKey(
  key: string,
): Promise<{ scopes: string[] } | null> {
  const keyHash = hashApiKey(key);

  const [apiKey] = await db
    .select({
      scopes: apiKeys.scopes,
    })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, keyHash))
    .limit(1);

  return apiKey ?? null;
}
