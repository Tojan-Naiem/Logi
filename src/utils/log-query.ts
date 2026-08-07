export function parseAttributes(query: Record<string, unknown>) {
  const attrs: Record<string, string> = {};

  for (const key in query) {
    if (key.startsWith("attr.")) {
      const value = query[key];

      if (typeof value !== "string") {
        throw new Error(`Invalid attribute ${key}`);
      }

      const attrName = key.slice(5);

      if (!attrName) {
        throw new Error("Attribute name cannot be empty");
      }

      attrs[attrName] = value;
    }
  }
  return attrs;
}
