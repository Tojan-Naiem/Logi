import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";

const children: ChildProcess[] = [];
let shuttingDown = false;

function start(command: string, args: string[], environment = process.env) {
  const child = spawn(command, args, {
    env: environment,
    stdio: "inherit",
  });

  children.push(child);
  child.once("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(
      `[Manager] ${command} exited unexpectedly (${signal ?? code ?? "unknown"})`,
    );
    shutdown("SIGTERM", 1);
  });

  return child;
}

function waitUntilHealthy(port: number, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const retry = () => {
      if (Date.now() >= deadline) {
        reject(new Error(`Process on port ${port} did not become healthy`));
        return;
      }
      setTimeout(check, 250);
    };

    const check = () => {
      const request = http.get(
        { hostname: "127.0.0.1", port, path: "/health", timeout: 1_000 },
        (response) => {
          response.resume();
          if (response.statusCode === 200) resolve();
          else retry();
        },
      );

      request.on("timeout", () => request.destroy());
      request.on("error", retry);
    };

    check();
  });
}

function shutdown(signal: NodeJS.Signals, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill(signal);
  setTimeout(() => process.exit(exitCode), 2_000).unref();
}

async function main() {
  const serverScript = fileURLToPath(new URL("./index.js", import.meta.url));

  start(process.execPath, [serverScript], {
    ...process.env,
    APP_ROLE: "ingestion",
    PORT: "8081",
  });

  start(process.execPath, [serverScript], {
    ...process.env,
    APP_ROLE: "query",
    PORT: "8082",
  });

  await Promise.all([waitUntilHealthy(8081), waitUntilHealthy(8082)]);

  start("nginx", ["-c", "/app/nginx/nginx.conf", "-g", "daemon off;"]);
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

void main().catch((error) => {
  console.error("[Manager] Startup failed:", error);
  shutdown("SIGTERM", 1);
});
