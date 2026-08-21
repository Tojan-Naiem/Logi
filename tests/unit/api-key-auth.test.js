import assert from "node:assert/strict";
import test from "node:test";

import {
  hashApiKey,
  parseBearerToken,
} from "../../dist/auth/api-key.js";
import { isAuthEnabled } from "../../dist/auth/config.js";

test("hashes API keys deterministically without retaining plaintext", () => {
  const key = "unit-test-api-key";
  const hash = hashApiKey(key);

  assert.equal(
    hash,
    "a4dcb35a931ab282e5b199f1c1e180131a3fc664c98ddd7b04eebc88347dddc9",
  );
  assert.notEqual(hash, key);
  assert.equal(hashApiKey(key), hash);
});

test("parses Bearer credentials case-insensitively", () => {
  assert.equal(parseBearerToken("Bearer secret"), "secret");
  assert.equal(parseBearerToken("bearer secret"), "secret");
  assert.equal(parseBearerToken("BEARER   secret"), "secret");
});

test("rejects missing and malformed Bearer credentials", () => {
  assert.equal(parseBearerToken(undefined), null);
  assert.equal(parseBearerToken(""), null);
  assert.equal(parseBearerToken("Basic secret"), null);
  assert.equal(parseBearerToken("Bearer"), null);
  assert.equal(parseBearerToken("Bearer "), null);
  assert.equal(parseBearerToken("Bearer two tokens"), null);
});

test("authentication is enabled only by an explicit true value", () => {
  const previousValue = process.env.AUTH_ENABLED;

  try {
    delete process.env.AUTH_ENABLED;
    assert.equal(isAuthEnabled(), false);

    process.env.AUTH_ENABLED = "false";
    assert.equal(isAuthEnabled(), false);

    process.env.AUTH_ENABLED = "TRUE";
    assert.equal(isAuthEnabled(), true);
  } finally {
    if (previousValue === undefined) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = previousValue;
  }
});
