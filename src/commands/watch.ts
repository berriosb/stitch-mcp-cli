import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getStitchClient } from "../lib/stitch-client.js";
import { resolveHtml } from "../lib/resolve-html.js";
import { transformToFramework } from "../lib/template-engine.js";
import { loadConfig } from "../lib/config.js";
import { getFramework } from "../lib/framework-mapper.js";

function hashContent(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export async function watch(
  projectId: string,
  options: { output?: string; framework?: string; interval?: number } = {}
) {
  if (!projectId || typeof projectId !== "string") {
    console.error("Usage: stitch-mcp-cli watch <project-id> --output ./src --framework react [--interval 5000]");
    process.exit(1);
  }

  const config = loadConfig();
  const outputDir = options.output || "./stitch-watch";
  const framework = (options.framework || "react").toLowerCase();
  const parsedInterval = Number(options.interval ?? config.watchInterval ?? 5000);
  const intervalMs = Number.isFinite(parsedInterval) && parsedInterval >= 500 ? parsedInterval : 5000;

  const fw = getFramework(framework);
  if (!fw) {
    console.error(`Framework inválido: ${framework}`);
    process.exit(1);
  }

  console.log(`[W] Watching project ${projectId} for changes...`);
  console.log(`   Output: ${outputDir}`);
  console.log(`   Framework: ${framework}`);
  console.log(`   Interval: ${intervalMs}ms`);
  console.log(`   Press Ctrl+C to stop\n`);

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const { stitch } = getStitchClient();
  const project = stitch.project(projectId);
  const screenHashes = new Map<string, string>();
  let isSyncing = false;

  const syncScreens = async () => {
    if (isSyncing) return;
    isSyncing = true;
    try {
      const screens = await project.screens();
      let updatedCount = 0;

      for (const screen of screens) {
        const html = await resolveHtml(screen);
        const hash = hashContent(html);
        if (screenHashes.get(screen.screenId) === hash) {
          continue;
        }

        const componentName = `Screen${screen.screenId.slice(0, 8)}`;
        const code = await transformToFramework({ framework, componentName, html });
        const filePath = path.join(outputDir, `${componentName}.${fw.ext}`);
        fs.writeFileSync(filePath, code, "utf-8");
        screenHashes.set(screen.screenId, hash);
        updatedCount++;
      }

      if (updatedCount > 0) {
        console.log(`OK Synced ${updatedCount} updated screen(s) (${screens.length} total)\n`);
      }
    } catch (error) {
      console.error("Watch error:", error instanceof Error ? error.message : error);
    } finally {
      isSyncing = false;
    }
  };

  await syncScreens();

  const interval = setInterval(() => {
    void syncScreens();
  }, intervalMs);

  const stop = () => {
    clearInterval(interval);
    console.log("\n\n-- Stopped watching");
    process.exit(0);
  };

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
