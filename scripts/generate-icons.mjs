import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const svgPath = join(root, "public", "icon.svg");
const outDir = join(root, "public", "icon");
const sizes = [16, 32, 48, 96, 128, 512];

if (!existsSync(svgPath)) {
  console.error("Missing public/icon.svg");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const svg = readFileSync(svgPath);

for (const size of sizes) {
  const out = join(outDir, `${size}.png`);
  await sharp(svg).resize(size, size).png().toFile(out);
  console.log(`Wrote ${out}`);
}
