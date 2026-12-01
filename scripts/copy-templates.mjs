import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcTemplates = path.join(rootDir, "src", "templates");
const distTemplates = path.join(rootDir, "dist", "templates");

if (!fs.existsSync(srcTemplates)) {
  console.error(`Templates directory not found: ${srcTemplates}`);
  process.exit(1);
}

fs.mkdirSync(distTemplates, { recursive: true });
fs.cpSync(srcTemplates, distTemplates, { recursive: true });
