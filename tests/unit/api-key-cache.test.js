import assert from "node:assert/strict";
import test from "node:test";

import { ApiKeyCache } from "../../dist/auth/api-key-cache.js";
import { setTimeout } from "node:timers/promises";

test("returns cached entries before their TTL expires", () => {
  const cache = new ApiKeyCache(1_000, 2);
  cache.set("hash", ["ingest"]);

  assert.deepEqual(cache.get("hash")?.scopes, ["ingest"]);
  assert.equal(cache.size(), 1);
});

test("expires cached entries", async () => {
  const cache = new ApiKeyCache(1, 2);
  cache.set("hash", ["query"]);

  await setTimeout(5);
  assert.equal(cache.get("hash"), null);
  assert.equal(cache.size(), 0);
});

test("refreshes LRU order and evicts the oldest entry", () => {
  const cache = new ApiKeyCache(1_000, 2);
  cache.set("first", ["query"]);
  cache.set("second", ["query"]);
  cache.get("first");
  cache.set("third", ["query"]);

  assert.equal(cache.get("second"), null);
  assert.ok(cache.get("first"));
  assert.ok(cache.get("third"));
  assert.equal(cache.size(), 2);
});

test("rejects unsafe cache limits", () => {
  for (const [ttl, maximum] of [
    [Number.NaN, 10],
    [0, 10],
    [-1, 10],
    [1_000, Number.NaN],
    [1_000, 0],
    [1_000, -1],
  ]) {
    assert.throws(() => new ApiKeyCache(ttl, maximum));
  }
});
