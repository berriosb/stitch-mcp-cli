import { describe, it, expect, afterEach } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import { createHttpApp } from "../../src/http-server.js";

function startTestServer(app: ReturnType<typeof createHttpApp>): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, port: addr.port });
    });
  });
}

function closeTestServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

function rawHttpRequest(
  port: number,
  options: { method: string; path: string; headers?: Record<string, string>; body?: string }
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method: options.method,
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve({ statusCode: res.statusCode || 0, body: data }));
      }
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe("HTTP MCP Server", () => {
  const activeServers: http.Server[] = [];

  afterEach(async () => {
    while (activeServers.length > 0) {
      await closeTestServer(activeServers.pop()!);
    }
  });

  it("responds to /health and handles MCP initialize and tools/list over Streamable HTTP", async () => {
    const app = createHttpApp({ host: "127.0.0.1" });
    const { server, port } = await startTestServer(app);
    activeServers.push(server);

    const health = await rawHttpRequest(port, {
      method: "GET",
      path: "/health",
      headers: { Host: `127.0.0.1:${port}` },
    });
    expect(health.statusCode).toBe(200);
    expect(JSON.parse(health.body).status).toBe("ok");

    const initRes = await rawHttpRequest(port, {
      method: "POST",
      path: "/mcp",
      headers: {
        Host: `127.0.0.1:${port}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test-client", version: "1.0.0" },
        },
      }),
    });

    expect(initRes.statusCode).toBe(200);
    const initJson = JSON.parse(initRes.body);
    expect(initJson.result.serverInfo.name).toBe("stitch-mcp");

    const listRes = await rawHttpRequest(port, {
      method: "POST",
      path: "/mcp",
      headers: {
        Host: `127.0.0.1:${port}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });

    expect(listRes.statusCode).toBe(200);
    const listJson = JSON.parse(listRes.body);
    const toolNames = listJson.result.tools.map((t: any) => t.name);
    expect(toolNames).toContain("stitch_list_projects");
    expect(toolNames).toContain("stitch_export_framework");
    expect(toolNames).toContain("stitch_to_storybook");
    expect(toolNames.length).toBeGreaterThanOrEqual(14);
  });

  it("blocks DNS rebinding via disallowed Host header", async () => {
    const app = createHttpApp({ host: "localhost" });
    const { server, port } = await startTestServer(app);
    activeServers.push(server);

    const res = await rawHttpRequest(port, {
      method: "GET",
      path: "/health",
      headers: { Host: "evil.example.com" },
    });

    expect(res.statusCode).toBe(403);
  });

  it("enforces Bearer token when authToken is configured", async () => {
    const app = createHttpApp({ host: "127.0.0.1", authToken: "super-secret" });
    const { server, port } = await startTestServer(app);
    activeServers.push(server);

    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });

    const missingAuth = await rawHttpRequest(port, {
      method: "POST",
      path: "/mcp",
      headers: {
        Host: `127.0.0.1:${port}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: payload,
    });
    expect(missingAuth.statusCode).toBe(401);

    const wrongAuth = await rawHttpRequest(port, {
      method: "POST",
      path: "/mcp",
      headers: {
        Host: `127.0.0.1:${port}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: "Bearer wrong-token",
      },
      body: payload,
    });
    expect(wrongAuth.statusCode).toBe(401);

    const validAuth = await rawHttpRequest(port, {
      method: "POST",
      path: "/mcp",
      headers: {
        Host: `127.0.0.1:${port}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: "Bearer super-secret",
      },
      body: payload,
    });
    expect(validAuth.statusCode).toBe(200);
  });
});
