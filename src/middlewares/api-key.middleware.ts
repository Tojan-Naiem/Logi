import { NextFunction, Request, Response } from "express";
import { parseBearerToken } from "../auth/api-key.js";
import { isAuthEnabled } from "../auth/config.js";
import { findApiKey } from "../services/api-key.service.js";

type ApiScope = "ingest" | "query";

export function requireApiKey(requiredScope: ApiScope) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!isAuthEnabled()) {
      next();
      return;
    }

    const token = parseBearerToken(req.header("authorization"));

    if (!token) {
      res.status(401).json({
        error: "Missing or malformed bearer token",
      });
      return;
    }

    try {
      const apiKey = await findApiKey(token);

      if (!apiKey) {
        res.status(401).json({
          error: "Invalid API key",
        });
        return;
      }

      if (!apiKey.scopes.includes(requiredScope)) {
        res.status(403).json({
          error: "API key does not have the required scope",
        });
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
