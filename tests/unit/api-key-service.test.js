import assert from "node:assert/strict";
import test, { mock } from "node:test";

test("shares one database lookup between concurrent cache misses", async () => {
  let lookupCount = 0;
  let finishLookup;
  const lookupResult = new Promise((resolve) => {
    finishLookup = resolve;
  });

  mock.module("../../dist/db/queries/apiKeys.js", {
    namedExports: {
      findApiKeyByHash: () => {
        lookupCount += 1;
        return lookupResult;
      },
      findApiKeyHashByName: async () => null,
      upsertApiKey: async () => undefined,
    },
  });

  const { findApiKey } = await import("../../dist/services/api-key.service.js");
  const firstLookup = findApiKey("concurrent-test-key");
  const secondLookup = findApiKey("concurrent-test-key");

  assert.equal(lookupCount, 1);

  finishLookup({ scopes: ["query"] });
  assert.deepEqual(await Promise.all([firstLookup, secondLookup]), [
    { scopes: ["query"] },
    { scopes: ["query"] },
  ]);

  assert.deepEqual(await findApiKey("concurrent-test-key"), {
    scopes: ["query"],
  });
  assert.equal(lookupCount, 1);
});
