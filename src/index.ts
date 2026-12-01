#!/usr/bin/env node
import "dotenv/config";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fileURLToPath } from "url";
import path from "path";
import { loadSecureConfig } from "./lib/secure-config.js";
import { closeStitchClient } from "./lib/stitch-client.js";
import { logger } from "./lib/logger.js";
import { createMcpServer } from "./mcp-server.js";

export { createMcpServer };

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info({ signal }, "Shutdown signal received");
  await closeStitchClient();
  process.exit(0);
}

export async function startStdioServer(): Promise<void> {
  const config = loadSecureConfig();
  const apiKey = config.apiKey || process.env.STITCH_API_KEY;
  const accessToken = process.env.STITCH_ACCESS_TOKEN;

  if (!apiKey && !accessToken) {
    logger.error(
      "Credenciales no configuradas. Ejecuta: stitch-mcp-cli auth --api-key <tu-api-key> o configura STITCH_ACCESS_TOKEN"
    );
    process.exit(1);
  }

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  logger.info("Starting Stitch MCP Server");
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const credSource = apiKey ? "API key" : "OAuth token";
  logger.info({ credSource }, "Stitch MCP Server started");
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  startStdioServer().catch((error) => {
    logger.fatal({ error }, "Failed to start MCP server");
    process.exit(1);
  });
}
