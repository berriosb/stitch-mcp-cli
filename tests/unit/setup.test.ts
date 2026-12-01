import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import {
  getSkillSourcePath,
  getSupportedEditors,
  writeEditorConfig,
} from "../../src/commands/setup.js";

describe("setup command helpers", () => {
  let tmpHome: string;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "stitch-setup-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it("resolves SKILL.md without ReferenceError in ESM", () => {
    const skillPath = getSkillSourcePath();
    expect(skillPath).not.toBeNull();
    expect(fs.existsSync(skillPath!)).toBe(true);
  });

  it("includes corrected editor paths plus Zed and Gemini CLI", () => {
    const editors = getSupportedEditors();
    const byName = new Map(editors.map((e) => [e.name, e]));

    expect(byName.get("Claude Code")?.configPath).toBe(".claude.json");
    expect(byName.get("VS Code")?.configPath).toContain("mcp.json");
    expect(byName.get("VS Code")?.format).toBe("vscode");
    expect(byName.get("Antigravity")?.configPath).toMatch(/^\.gemini\/(config|antigravity)\/mcp_config\.json$/);
    expect(byName.get("Zed")?.configPath).toBe(".config/zed/settings.json");
    expect(byName.get("Zed")?.format).toBe("zed");
    expect(byName.get("Gemini CLI")?.configPath).toBe(".gemini/settings.json");
  });

  it("writes VS Code config using servers key with stdio type", () => {
    const vscode = getSupportedEditors().find((e) => e.name === "VS Code")!;
    const outPath = writeEditorConfig(vscode, tmpHome);
    const parsed = JSON.parse(fs.readFileSync(outPath, "utf-8"));

    expect(parsed.servers.stitch).toEqual({
      type: "stdio",
      command: "npx",
      args: ["stitch-mcp-cli", "mcp"],
    });
  });

  it("writes Zed config using context_servers key", () => {
    const zed = getSupportedEditors().find((e) => e.name === "Zed")!;
    const outPath = writeEditorConfig(zed, tmpHome);
    const parsed = JSON.parse(fs.readFileSync(outPath, "utf-8"));

    expect(parsed.context_servers.stitch).toEqual({
      command: {
        path: "npx",
        args: ["stitch-mcp-cli", "mcp"],
      },
    });
  });

  it("writes Claude Code and Codex configs cleanly", () => {
    const claude = getSupportedEditors().find((e) => e.name === "Claude Code")!;
    const claudePath = writeEditorConfig(claude, tmpHome);
    const claudeCfg = JSON.parse(fs.readFileSync(claudePath, "utf-8"));
    expect(claudeCfg.mcpServers.stitch.args).toEqual(["stitch-mcp-cli", "mcp"]);

    const codex = getSupportedEditors().find((e) => e.name === "Codex CLI")!;
    const codexPath = writeEditorConfig(codex, tmpHome);
    const toml = fs.readFileSync(codexPath, "utf-8");
    expect(toml).toContain("[mcp_servers.stitch]");
    expect(toml).toContain('args = ["stitch-mcp-cli", "mcp"]');
  });
});
