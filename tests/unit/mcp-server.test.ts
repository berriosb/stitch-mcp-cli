import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const mockProjects = [
  { id: "proj-1", data: { title: "Marketing Dashboard", screenCount: 2 } },
  { id: "proj-2", data: { title: "Mobile Checkout", screenCount: 1 } },
];

const mockScreens = [
  { screenId: "scr_home001", getHtml: vi.fn().mockResolvedValue("<main><h1>Home</h1></main>") },
  { screenId: "scr_bill002", getHtml: vi.fn().mockResolvedValue("<main><h1>Billing</h1></main>") },
];

vi.mock("../../src/lib/network.js", () => ({
  isOnline: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../src/lib/stitch-client.js", async () => {
  const actual = await vi.importActual<typeof import("../../src/lib/stitch-client.js")>(
    "../../src/lib/stitch-client.js"
  );
  return {
    ...actual,
    getStitchClient: vi.fn(() => ({
      stitch: {
        projects: vi.fn().mockResolvedValue(mockProjects),
        project: vi.fn(() => ({
          screens: vi.fn().mockResolvedValue(mockScreens),
        })),
      },
    })),
  };
});

import { createMcpServer } from "../../src/mcp-server.js";

describe("MCP server tools", () => {
  let tmpDir: string;
  let client: Client;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stitch-mcp-test-"));
    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("sets openWorldHint=true on Stitch API tools and false on local cache status/clear", async () => {
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));

    expect(byName.get("stitch_list_projects")?.annotations?.openWorldHint).toBe(true);
    expect(byName.get("stitch_export_framework")?.annotations?.openWorldHint).toBe(true);
    expect(byName.get("stitch_cache_status")?.annotations?.openWorldHint).toBe(false);
    expect(byName.get("stitch_cache_clear")?.annotations?.openWorldHint).toBe(false);
  });

  it("filters projects by title as well as ID in stitch_list_projects", async () => {
    const res = await client.callTool({
      name: "stitch_list_projects",
      arguments: { search: "checkout", json: true },
    });

    expect(res.isError).not.toBe(true);
    const parsed = JSON.parse((res.content as any)[0].text);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("proj-2");
    expect(parsed[0].title).toBe("Mobile Checkout");
  });

  it("writes files to disk in stitch_export_framework including route=screenId mapping", async () => {
    const outDir = path.join(tmpDir, "next-app");
    const res = await client.callTool({
      name: "stitch_export_framework",
      arguments: {
        projectId: "proj-1",
        framework: "nextjs",
        output: outDir,
        routes: "/=scr_home001,/billing=scr_bill002",
      },
    });

    expect(res.isError).not.toBe(true);
    const homeFile = path.join(outDir, "page.tsx");
    const billingFile = path.join(outDir, "billing", "page.tsx");
    expect(fs.existsSync(homeFile)).toBe(true);
    expect(fs.existsSync(billingFile)).toBe(true);
    expect(fs.readFileSync(homeFile, "utf-8")).toContain("Home");
    expect(fs.readFileSync(billingFile, "utf-8")).toContain("Billing");
  });

  it("exports sveltekit stories and .storybook config in stitch_to_storybook", async () => {
    const outDir = path.join(tmpDir, "stories");
    const res = await client.callTool({
      name: "stitch_to_storybook",
      arguments: {
        projectId: "proj-1",
        framework: "sveltekit",
        output: outDir,
      },
    });

    expect(res.isError).not.toBe(true);
    expect(fs.existsSync(path.join(outDir, "Stitchscr_home.svelte"))).toBe(true);
    expect(fs.existsSync(path.join(outDir, "Stitchscr_home.stories.tsx"))).toBe(true);
    const mainTs = fs.readFileSync(path.join(outDir, ".storybook", "main.ts"), "utf-8");
    expect(mainTs).toContain("@storybook/sveltekit");
    expect(mainTs).not.toContain("@storybook/sveltekit-vite");
  });

  it("returns isError: true when a tool fails", async () => {
    const res = await client.callTool({
      name: "stitch_upload_image",
      arguments: {
        projectId: "proj-1",
        filePath: path.join(tmpDir, "does-not-exist.png"),
      },
    });

    expect(res.isError).toBe(true);
    expect((res.content as any)[0].text).toContain("archivo no encontrado");
  });
});
