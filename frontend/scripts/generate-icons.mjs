// Generates the PWA icons from a single inline SVG (run with `npm run icons -w frontend`).
// Outputs: public/favicon.svg, pwa-192x192.png, pwa-512x512.png, pwa-maskable-512x512.png, apple-touch-icon.png
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, "..", "public");

const COBALT = "#2B4CF2";
const COBALT_DEEP = "#1F3AD0";
const IVORY = "#F5F1E8";

function buildSvg({ rounded, glyphScale, size = 512 }) {
  const rx = rounded ? 112 : 0;
  const g = glyphScale;
  // Sparkles live in glyph coordinates so they scale with the eye.
  const spark = `
    <g transform="translate(116 -100) scale(1.05)">
      <path d="M0 -34 Q6 -6 34 0 Q6 6 0 34 Q-6 6 -34 0 Q-6 -6 0 -34 Z" fill="${IVORY}"/>
    </g>
    <g transform="translate(160 -48) rotate(12)">
      <path d="M0 -15 Q2.5 -2.5 15 0 Q2.5 2.5 0 15 Q-2.5 2.5 -15 0 Q-2.5 -2.5 0 -15 Z" fill="${IVORY}" opacity="0.88"/>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${COBALT}"/>
      <stop offset="1" stop-color="${COBALT_DEEP}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.78" cy="0.16" r="0.7">
      <stop offset="0" stop-color="#7E95FF" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#7E95FF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <rect x="0" y="0" width="512" height="512" rx="${rx}" fill="url(#glow)"/>
  <g transform="translate(256 262) scale(${g})">
    <path d="M-124 0 C-82 -62 -40 -82 0 -82 C40 -82 82 -62 124 0 C82 62 40 82 0 82 C-40 82 -82 62 -124 0 Z"
      fill="none" stroke="${IVORY}" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="43" fill="${IVORY}"/>
    <circle cx="15" cy="-15" r="13" fill="${COBALT}"/>
    ${spark}
  </g>
</svg>
`;
}

const targets = [
  { file: "pwa-192x192.png", size: 192, options: { rounded: true, glyphScale: 1 } },
  { file: "pwa-512x512.png", size: 512, options: { rounded: true, glyphScale: 1 } },
  { file: "pwa-maskable-512x512.png", size: 512, options: { rounded: false, glyphScale: 0.76 } },
  { file: "apple-touch-icon.png", size: 180, options: { rounded: false, glyphScale: 0.86 } },
];

await mkdir(publicDir, { recursive: true });

const favicon = buildSvg({ rounded: true, glyphScale: 1 });
await writeFile(resolve(publicDir, "favicon.svg"), favicon, "utf8");

for (const target of targets) {
  const svg = buildSvg(target.options);
  await sharp(Buffer.from(svg), { density: 192 })
    .resize(target.size, target.size)
    .png({ compressionLevel: 9 })
    .toFile(resolve(publicDir, target.file));
  console.log(`generated public/${target.file} (${target.size}x${target.size})`);
}
console.log("generated public/favicon.svg");
