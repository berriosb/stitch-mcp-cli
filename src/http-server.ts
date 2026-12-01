#!/usr/bin/env node
import "dotenv/config";
import express from "express";
import type { Express, Request, Response, NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { fileURLToPath } from "url";
import path from "path";
import crypto from "crypto";
import { loadSecureConfig } from "./lib/secure-config.js";
import { closeStitchClient } from "./lib/stitch-client.js";
import { logger } from "./lib/logger.js";
import { createMcpServer } from "./mcp-server.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export interface HttpServerOptions {
  port?: number;
  host?: string;
  authToken?: string;
  allowedHosts?: string[];
}

function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.toLowerCase());
}

function timingSafeBearerEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createHttpApp(options: HttpServerOptions = {}): Express {
  const host = options.host || process.env.MCP_HOST || "localhost";
  const authToken = options.authToken ?? process.env.MCP_AUTH_TOKEN;
  const envAllowedHosts = process.env.MCP_ALLOWED_HOSTS
    ? process.env.MCP_ALLOWED_HOSTS.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
    : undefined;
  const allowedHosts = options.allowedHosts
    ? options.allowedHosts.map((h) => h.toLowerCase())
    : envAllowedHosts ?? (isLoopbackHost(host) ? ["localhost", "127.0.0.1", "[::1]"] : undefined);

  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // DNS rebinding protection: validate Host header when allowedHosts are configured
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (allowedHosts && allowedHosts.length > 0) {
      const rawHost = (req.headers.host || "").toLowerCase();
      const hostWithoutPort = rawHost.startsWith("[")
        ? rawHost.slice(0, rawHost.indexOf("]") + 1)
        : rawHost.split(":")[0];

      if (!hostWithoutPort || !allowedHosts.includes(hostWithoutPort)) {
        logger.warn({ host: rawHost, allowedHosts }, "Rejected request with disallowed Host header");
        res.status(403).json({ error: "Forbidden: invalid Host header" });
        return;
      }
    }
    next();
  });

  // Optional bearer token authentication on /mcp
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!authToken) {
      next();
      return;
    }
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized: Bearer token required" });
      return;
    }
    const provided = authHeader.slice("Bearer ".length).trim();
    if (!timingSafeBearerEquals(provided, authToken)) {
      res.status(401).json({ error: "Unauthorized: invalid token" });
      return;
    }
    next();
  };

  app.post("/mcp", requireAuth, async (req: Request, res: Response) => {
    const mcpServer = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on("close", () => {
      void transport.close();
      void mcpServer.close();
      logger.debug({ sessionId: transport.sessionId }, "HTTP session closed");
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logger.error({ error }, "Error handling MCP request");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  return app;
}

export async function startHttpServer(options: HttpServerOptions = {}): Promise<void> {
  const port = options.port ?? parseInt(process.env.MCP_PORT || "3100", 10);
  const host = options.host || process.env.MCP_HOST || "localhost";
  const authToken = options.authToken ?? process.env.MCP_AUTH_TOKEN;

  const config = loadSecureConfig();
  const apiKey = config.apiKey || process.env.STITCH_API_KEY;
  const accessToken = process.env.STITCH_ACCESS_TOKEN;

  if (!apiKey && !accessToken) {
    logger.error(
      "Credenciales no configuradas. Ejecuta: stitch-mcp-cli auth --api-key <tu-api-key> o configura STITCH_ACCESS_TOKEN"
    );
    process.exit(1);
  }

  if (!isLoopbackHost(host) && !authToken) {
    logger.warn(
      { host },
      "HTTP MCP server bound to non-loopback host without MCP_AUTH_TOKEN. Set MCP_AUTH_TOKEN to protect this endpoint."
    );
  }

  logger.info({ port, host }, "Starting Stitch MCP HTTP Server");
  const app = createHttpApp({ port, host, authToken, allowedHosts: options.allowedHosts });

  const httpServer = app.listen(port, host, () => {
    logger.info({ port, host }, `Stitch MCP HTTP Server running on http://${host}:${port}/mcp`);
  });

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ signal }, "Shutdown signal received");
    httpServer.close();
    await closeStitchClient();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  startHttpServer().catch((error) => {
    logger.fatal({ error }, "Failed to start HTTP server");
    process.exit(1);
  });
}
