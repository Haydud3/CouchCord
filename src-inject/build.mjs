import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(rootDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });

const bundles = [
  { entry: path.join(rootDir, 'src', 'main.ts'), outfile: 'couchcord.js' },
  { entry: path.join(rootDir, 'src', 'spotify_bridge.ts'), outfile: 'spotify_bridge.js' }
];

for (const { entry, outfile } of bundles) {
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    outfile: path.join(distDir, outfile),
    minify: false
  });
}

const baseCss = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'couchcord.css'), 'utf8');
const classicCss = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'classic_gamepad.css'), 'utf8');
fs.writeFileSync(
  path.join(distDir, 'couchcord.css'),
  `${baseCss}\n\n${classicCss}\n`,
  'utf8'
);

fs.copyFileSync(
  path.join(rootDir, 'src', 'index.html'),
  path.join(distDir, 'index.html')
);

fs.copyFileSync(
  path.join(rootDir, 'src', 'assets', 'spotify_bridge.css'),
  path.join(distDir, 'spotify_bridge.css')
);

fs.copyFileSync(
  path.join(rootDir, 'src', 'assets', 'nowplaying.html'),
  path.join(distDir, 'nowplaying.html')
);

console.log(
  'Built CouchCord injection bundles and Tauri web assets in src-inject/dist'
);

