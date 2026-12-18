import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
fs.mkdirSync(distDir, { recursive: true });

const bundles = [
  { entry: 'src/main.ts', outfile: 'couchcord.js' },
  { entry: 'src/spotify_bridge.ts', outfile: 'spotify_bridge.js' }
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

const baseCss = fs.readFileSync('src/styles/couchcord.css', 'utf8');
const classicCss = fs.readFileSync('src/styles/classic_gamepad.css', 'utf8');
fs.writeFileSync(
  path.join(distDir, 'couchcord.css'),
  `${baseCss}\n\n${classicCss}\n`,
  'utf8'
);

console.log(
  'Built src-inject/dist/couchcord.js, src-inject/dist/spotify_bridge.js, and src-inject/dist/couchcord.css'
);
