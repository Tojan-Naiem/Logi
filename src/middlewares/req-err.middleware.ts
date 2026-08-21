import { NextFunction, Request, Response } from "express";
import { BadRequestError, NotFoundError } from "../errors/http-errors.js";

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

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  void _next;
  console.error(err);

  // Malformed JSON from express.json()
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({
      error: "Malformed JSON body",
    });
    return;
  }

  if (err instanceof BadRequestError) {
    res.status(400).json({
      error: err.message,
    });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({
      error: err.message,
    });
    return;
  }

  res.status(500).json({
    error: "Something went wrong on our end",
  });
}
