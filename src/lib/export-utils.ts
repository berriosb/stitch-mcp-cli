import fs from "fs";
import path from "path";

export function routeToFilePath(route: string): string {
  if (route === "/") return "page.tsx";
  const clean = route.replace(/^\//, "").replace(/\/$/, "");
  const parts = clean.split("/").filter(Boolean);
  if (parts.length === 0) return "page.tsx";
  return [...parts, "page.tsx"].join("/");
}

export function parseRouteScreenMap(
  routesStr: string
): Array<{ route: string; screenId?: string }> {
  return routesStr
    .split(",")
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const [route, screenId] = raw.split("=").map((s) => s.trim());
      return { route, screenId: screenId || undefined };
    });
}

export function getStorybookPackageName(framework: string): string {
  switch (framework.toLowerCase()) {
    case "nextjs":
    case "react":
      return "@storybook/react";
    case "nuxt":
    case "vue":
      return "@storybook/vue3";
    case "svelte":
      return "@storybook/svelte";
    case "sveltekit":
      return "@storybook/sveltekit";
    default:
      return `@storybook/${framework.toLowerCase()}`;
  }
}

export function getStorybookFrameworkPackage(framework: string): string {
  switch (framework.toLowerCase()) {
    case "nextjs":
    case "react":
      return "@storybook/react-vite";
    case "nuxt":
    case "vue":
      return "@storybook/vue3-vite";
    case "svelte":
      return "@storybook/svelte-vite";
    case "sveltekit":
      return "@storybook/sveltekit";
    default:
      return `@storybook/${framework.toLowerCase()}-vite`;
  }
}

export function renderStorybookPreview(framework: string): string {
  const pkg = getStorybookPackageName(framework);
  return `import type { Preview } from "${pkg}";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
`;
}

export function renderStorybookMain(framework: string): string {
  const fwPkg = getStorybookFrameworkPackage(framework);
  return `import type { StorybookConfig } from "${fwPkg}";

const config: StorybookConfig = {
  stories: ["../**/*.stories.@(ts|tsx|svelte)"],
  addons: [],
  framework: {
    name: "${fwPkg}",
    options: {},
  },
};

export default config;
`;
}

export function ensureStorybookConfig(outputDir: string, framework: string): string[] {
  const storybookDir = path.join(outputDir, ".storybook");
  const written: string[] = [];
  if (!fs.existsSync(storybookDir)) {
    fs.mkdirSync(storybookDir, { recursive: true });
    const previewPath = path.join(storybookDir, "preview.ts");
    const mainPath = path.join(storybookDir, "main.ts");
    fs.writeFileSync(previewPath, renderStorybookPreview(framework));
    fs.writeFileSync(mainPath, renderStorybookMain(framework));
    written.push(previewPath, mainPath);
  }
  return written;
}
