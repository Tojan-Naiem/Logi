import { NextFunction, Request, Response } from "express";

export function middlewareLogResponses(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (res.statusCode >= 400) {
      console.log(
        `[NON-OK] ${req.method} ${req.url} - Status: ${res.statusCode} - Duration: ${duration}ms`,
      );
    } else if (process.env.LOG_SUCCESS_REQUESTS === "true") {
      console.log(
        `[OK] ${req.method} ${req.url} - Status: ${res.statusCode} - Duration: ${duration}ms`,
      );
    }
  });
  next();
}
