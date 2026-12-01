import fs from "fs";
import path from "path";
import os from "os";
import readline from "readline";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { getConfigPath } from "../lib/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface Editor {
  name: string;
  cmd: string;
  configPath: string;
  format: "json" | "vscode" | "zed" | "toml" | "opencode";
}

function getVsCodeMcpPath(): string {
  if (process.platform === "darwin") {
    return "Library/Application Support/Code/User/mcp.json";
  }
  if (process.platform === "win32") {
    return "AppData/Roaming/Code/User/mcp.json";
  }
  return ".config/Code/User/mcp.json";
}

function getAntigravityMcpPath(): string {
  const modernPath = path.join(os.homedir(), ".gemini", "config", "mcp_config.json");
  if (fs.existsSync(modernPath)) {
    return ".gemini/config/mcp_config.json";
  }
  return ".gemini/antigravity/mcp_config.json";
}

export function getSupportedEditors(): Editor[] {
  return [
    { name: "Cursor", cmd: "cursor", configPath: ".cursor/mcp.json", format: "json" },
    { name: "Claude Code", cmd: "claude", configPath: ".claude.json", format: "json" },
    { name: "VS Code", cmd: "code", configPath: getVsCodeMcpPath(), format: "vscode" },
    { name: "OpenCode", cmd: "opencode", configPath: ".config/opencode/opencode.json", format: "opencode" },
    { name: "Kilo Code", cmd: "kilo", configPath: ".config/kilo/opencode.json", format: "opencode" },
    { name: "Antigravity", cmd: "antigravity", configPath: getAntigravityMcpPath(), format: "json" },
    { name: "Codex CLI", cmd: "codex", configPath: ".codex/config.toml", format: "toml" },
    { name: "Zed", cmd: "zed", configPath: ".config/zed/settings.json", format: "zed" },
    { name: "Gemini CLI", cmd: "gemini", configPath: ".gemini/settings.json", format: "json" },
  ];
}

function detectEditors(): Editor[] {
  return getSupportedEditors().filter((editor) => {
    try {
      execSync(`${editor.cmd} --version`, { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  });
}

const SKILL_NAME = "stitch-design-taste";
const AGENTS_SKILLS_DIR = path.join(os.homedir(), ".agents", "skills");
const SKILL_TARGET_DIR = path.join(AGENTS_SKILLS_DIR, SKILL_NAME);

export function getSkillSourcePath(): string | null {
  const candidates = [
    path.join(__dirname, "..", "..", "skills", SKILL_NAME, "SKILL.md"),
    path.join(process.cwd(), "skills", SKILL_NAME, "SKILL.md"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function isSkillInstalled(): boolean {
  return fs.existsSync(path.join(SKILL_TARGET_DIR, "SKILL.md"));
}

function installSkill(): boolean {
  const sourcePath = getSkillSourcePath();
  if (!sourcePath) {
    console.log("  No se encontró el archivo SKILL.md para instalar.");
    return false;
  }

  if (!fs.existsSync(AGENTS_SKILLS_DIR)) {
    fs.mkdirSync(AGENTS_SKILLS_DIR, { recursive: true });
  }

  if (!fs.existsSync(SKILL_TARGET_DIR)) {
    fs.mkdirSync(SKILL_TARGET_DIR, { recursive: true });
  }

  const skillContent = fs.readFileSync(sourcePath, "utf-8");
  fs.writeFileSync(path.join(SKILL_TARGET_DIR, "SKILL.md"), skillContent);

  return true;
}

function promptMode(): Promise<"mcp" | "mcp+skill"> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    console.log("\n? Qué quieres instalar?");
    console.log("  1) Solo MCP server");
    console.log("  2) MCP server + Skill de diseño (stitch-design-taste)");
    rl.question("\n  Selecciona [1/2] (default: 1): ", (answer) => {
      rl.close();
      const choice = answer.trim();
      if (choice === "2") {
        resolve("mcp+skill");
      } else {
        resolve("mcp");
      }
    });
  });
}

function readJsonFileSafe(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch {
    return {};
  }
}

export function writeEditorConfig(editor: Editor, homeDir = os.homedir()): string {
  const editorConfigPath = path.join(homeDir, editor.configPath);
  const configDir = path.dirname(editorConfigPath);

  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }

  if (editor.format === "json") {
    const existingConfig = readJsonFileSafe(editorConfigPath);
    const mcpServers = (existingConfig.mcpServers as Record<string, unknown>) || {};
    mcpServers.stitch = {
      command: "npx",
      args: ["stitch-mcp-cli", "mcp"],
    };
    existingConfig.mcpServers = mcpServers;
    fs.writeFileSync(editorConfigPath, JSON.stringify(existingConfig, null, 2));
  } else if (editor.format === "vscode") {
    const existingConfig = readJsonFileSafe(editorConfigPath);
    const servers = (existingConfig.servers as Record<string, unknown>) || {};
    servers.stitch = {
      type: "stdio",
      command: "npx",
      args: ["stitch-mcp-cli", "mcp"],
    };
    existingConfig.servers = servers;
    fs.writeFileSync(editorConfigPath, JSON.stringify(existingConfig, null, 2));
  } else if (editor.format === "zed") {
    const existingConfig = readJsonFileSafe(editorConfigPath);
    const contextServers = (existingConfig.context_servers as Record<string, unknown>) || {};
    contextServers.stitch = {
      command: {
        path: "npx",
        args: ["stitch-mcp-cli", "mcp"],
      },
    };
    existingConfig.context_servers = contextServers;
    fs.writeFileSync(editorConfigPath, JSON.stringify(existingConfig, null, 2));
  } else if (editor.format === "opencode") {
    const existingConfig = readJsonFileSafe(editorConfigPath);
    delete existingConfig.mcpServers;

    const mcp = (existingConfig.mcp as Record<string, unknown>) || {};
    mcp.stitch = {
      type: "local",
      command: ["npx", "stitch-mcp-cli", "mcp"],
      enabled: true,
    };
    existingConfig.mcp = mcp;

    if (!existingConfig.$schema) {
      existingConfig.$schema = "https://opencode.ai/config.json";
    }

    fs.writeFileSync(editorConfigPath, JSON.stringify(existingConfig, null, 2));
  } else {
    const tomlSection = [
      "",
      "[mcp_servers.stitch]",
      'command = "npx"',
      'args = ["stitch-mcp-cli", "mcp"]',
      "",
    ].join("\n");

    if (fs.existsSync(editorConfigPath)) {
      const existing = fs.readFileSync(editorConfigPath, "utf-8");
      const cleaned = existing.replace(/\n?\[\[?mcp_servers\.stitch\]\]?[\s\S]*?(?=\n\[|$)/g, "");
      fs.writeFileSync(editorConfigPath, cleaned + tomlSection);
    } else {
      fs.writeFileSync(editorConfigPath, tomlSection);
    }
  }

  return editorConfigPath;
}

export async function setup(options: { editor?: string; verbose?: boolean; skill?: boolean } = {}) {
  if (fs.existsSync(getConfigPath())) {
    console.log("i Usando API key de ~/.stitch-mcp-cli/config.json (encriptada)");
  }

  const detected = detectEditors();

  if (detected.length === 0) {
    console.log("No se detectaron IDEs compatibles instalados.");
    console.log("Puedes configurar manualmente agregando stitch-mcp-cli a tu config MCP.");
    console.log("\nEjemplo de configuración:");
    console.log(JSON.stringify({
      mcpServers: {
        stitch: {
          command: "npx",
          args: ["stitch-mcp-cli", "mcp"],
        },
      },
    }, null, 2));
    return;
  }

  const targetEditors = options.editor
    ? detected.filter(
        (e) =>
          e.name.toLowerCase() === options.editor!.toLowerCase() ||
          e.cmd.toLowerCase() === options.editor!.toLowerCase()
      )
    : detected;

  if (targetEditors.length === 0) {
    console.log(`Editor "${options.editor}" no detectado. IDEs detectados:`);
    detected.forEach((e) => console.log(`  - ${e.name} (${e.cmd})`));
    return;
  }

  let mode: "mcp" | "mcp+skill" = "mcp";
  if (options.skill === true) {
    mode = "mcp+skill";
  } else if (options.skill === false) {
    mode = "mcp";
  } else if (process.stdin.isTTY && !isSkillInstalled()) {
    mode = await promptMode();
  } else if (isSkillInstalled()) {
    console.log("i Skill stitch-design-taste ya instalada en ~/.agents/skills/");
  }

  let configured = 0;

  for (const editor of targetEditors) {
    const editorConfigPath = writeEditorConfig(editor);
    configured++;
    if (options.verbose) {
      console.log(`OK ${editor.name}: ${editorConfigPath}`);
    } else {
      console.log(`OK ${editor.name}`);
    }
  }

  if (mode === "mcp+skill") {
    console.log("\nInstalando skill stitch-design-taste...");
    if (installSkill()) {
      console.log(`OK Skill instalada en ${SKILL_TARGET_DIR}`);
    }
  }

  console.log(`\nConfigurado en ${configured} IDE(s)`);
  console.log("\nPróximos pasos:");
  console.log("1. Si no tienes API key: stitch-mcp-cli auth --api-key <tu-key>");
  console.log("2. Reinicia tu IDE");
  console.log("3. El servidor MCP se iniciará automáticamente");
  if (mode === "mcp+skill") {
    console.log("4. La skill estará disponible para tu agente automáticamente");
  }
}
