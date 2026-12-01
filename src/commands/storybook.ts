import fs from "fs";
import path from "path";
import { getStitchClient } from "../lib/stitch-client.js";
import { resolveHtml } from "../lib/resolve-html.js";
import {
  transformToFramework,
  renderStorybookStory,
  getStorybookExtension,
  isStorybookSupportedFramework,
  getStorybookSupportedFrameworks,
} from "../lib/template-engine.js";
import { getExtension } from "../lib/framework-mapper.js";
import { ensureStorybookConfig } from "../lib/export-utils.js";

export async function storybook(
  projectId: string,
  options: { framework?: string; output?: string; routes?: string }
) {
  if (!projectId) {
    console.error(
      "Usage: stitch-mcp-cli storybook <project-id> --framework react --output ./stories"
    );
    process.exit(1);
  }

  const framework = (options.framework || "react").toLowerCase();
  const outputDir = options.output || "./stitch-stories";

  if (!isStorybookSupportedFramework(framework)) {
    console.error(
      `Framework "${framework}" no soportado para Storybook export. Soportados: ${getStorybookSupportedFrameworks().join(", ")}`
    );
    process.exit(1);
  }

  try {
    const { stitch } = getStitchClient();
    const project = stitch.project(projectId);
    const screens = await project.screens();

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    console.log(`Generando Storybook stories para ${screens.length} pantallas en ${framework}...`);

    const componentFramework = framework === "sveltekit" ? "svelte" : framework;
    const compExt = getExtension(componentFramework);

    let written = 0;
    for (const screen of screens) {
      const html = await resolveHtml(screen);
      const componentName = `Stitch${screen.screenId.slice(0, 8)}`;
      const componentCode = await transformToFramework({
        framework,
        componentName,
        html,
      });
      const componentPath = path.join(outputDir, `${componentName}.${compExt}`);
      fs.writeFileSync(componentPath, componentCode);

      const storyCode = await renderStorybookStory({ framework, componentName });
      const storyExt = getStorybookExtension(framework);
      const storyPath = path.join(outputDir, `${componentName}.${storyExt}`);
      fs.writeFileSync(storyPath, storyCode);

      written += 1;
    }

    // Write a minimal .storybook preview configuration if it doesn't exist
    ensureStorybookConfig(outputDir, framework);

    console.log(`OK Generadas ${written} stories en ${outputDir}`);
    console.log(`   Framework: ${framework}`);
    console.log(`   Próximo paso: cd ${outputDir} && npx storybook@latest init && npx storybook dev`);
  } catch (error) {
    console.error(
      "Error al generar Storybook:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  }
}
