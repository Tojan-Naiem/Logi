import { ValidationError } from "../errors/validation-error.js";

export function encodeCursor(data: object): string {
  return Buffer.from(JSON.stringify(data)).toString("base64");
}

export function decodeCursor(cursor: string) {
  let parsed: unknown;
  try {
    const decoded = Buffer.from(cursor, "base64").toString("utf-8");
    parsed = JSON.parse(decoded);
  } catch {
    throw new ValidationError("invalid or malformed cursor");
  }

  const data = parsed as Record<string, unknown> | null;
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof data?.timestamp !== "string" ||
    typeof data.id !== "number"
  ) {
    throw new ValidationError("invalid or malformed cursor");
  }

  return parsed as { timestamp: Date; id: number };
}
