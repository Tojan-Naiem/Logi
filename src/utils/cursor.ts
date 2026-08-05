export function encodeCursor(data: object): string {
  return Buffer
    .from(JSON.stringify(data))
    .toString("base64");
}


export function decodeCursor(cursor: string) {
  try {
    const decoded = Buffer
      .from(cursor, "base64")
      .toString();

    return JSON.parse(decoded);

  } catch {
    throw new Error("Invalid cursor");
  }
}