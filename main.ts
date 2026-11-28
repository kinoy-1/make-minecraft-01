/**
 * Skyfall Isles — entry point and structure check.
 *
 * Run with Node 22+ (native TypeScript type stripping):
 *
 *   node main.ts
 *
 * The script confirms that game/ holds the browser entry point, the stylesheet, all eighteen ES
 * modules and the four final screenshots, then prints a short inventory of the build. Anything
 * missing or malformed is listed and the process exits non-zero.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

const PAGE_FILES: readonly string[] = [
  'game/index.html',
  'game/style.css',
];

/** One module per job, plus the browser entry module. */
const MODULES: readonly string[] = [
  'main.js',
  'audio.js',
  'blocks.js',
  'character.js',
  'config.js',
  'gravity.js',
  'hud.js',
  'inventory.js',
  'math.js',
  'mesher.js',
  'particles.js',
  'player.js',
  'random.js',
  'renderer.js',
  'sky.js',
  'textures.js',
  'world.js',
  'worldgen.js',
];

/** Final captures, in the order they are presented; the first is the cover. */
const SHOTS: readonly string[] = [
  '1-title.jpg',
  '2-mining.jpg',
  '3-skyflip.jpg',
  '4-heart.jpg',
];

const gaps: string[] = [];

function statOf(path: string) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

function fileAt(path: string): boolean {
  return statOf(path)?.isFile() === true;
}

function dirAt(path: string): boolean {
  return statOf(path)?.isDirectory() === true;
}

function kb(size: number): string {
  return `${(size / 1024).toFixed(1)} KB`;
}

function linesOf(path: string): number {
  const text = readFileSync(path, 'utf8');
  return text.length === 0 ? 0 : text.split('\n').length;
}

function needFile(path: string, kind: string): void {
  if (!fileAt(path)) gaps.push(`missing ${kind}: ${relative(ROOT, path)}`);
}

function needFolder(path: string, kind: string): void {
  if (!dirAt(path)) {
    gaps.push(`missing ${kind} folder: ${relative(ROOT, path)}`);
  } else if (readdirSync(path).length === 0) {
    gaps.push(`empty ${kind} folder: ${relative(ROOT, path)}`);
  }
}

// Layout.
needFolder(join(ROOT, 'game'), 'game');
needFolder(join(ROOT, 'game/src'), 'game/src');
needFolder(join(ROOT, 'game/screenshots'), 'screenshots');
for (const file of PAGE_FILES) needFile(join(ROOT, file), 'page file');

// Modules.
let totalLines = 0;
let totalBytes = 0;
for (const name of MODULES) {
  const path = join(ROOT, 'game/src', name);
  needFile(path, 'module');
  if (!fileAt(path)) continue;
  if (statOf(path)?.size === 0) gaps.push(`empty module: game/src/${name}`);
  totalLines += linesOf(path);
  totalBytes += statOf(path)?.size ?? 0;
}

// The page must wire the stylesheet and the entry module.
const pagePath = join(ROOT, 'game/index.html');
let title = 'Skyfall Isles';
if (fileAt(pagePath)) {
  const html = readFileSync(pagePath, 'utf8');
  const found = /<title>([^<]+)<\/title>/.exec(html);
  if (found) title = found[1].trim();
  for (const needle of ['./style.css', './src/main.js']) {
    if (!html.includes(needle)) gaps.push(`game/index.html does not reference ${needle}`);
  }
}

// Screenshots must be real JPEGs.
let shotBytes = 0;
for (const shot of SHOTS) {
  const path = join(ROOT, 'game/screenshots', shot);
  needFile(path, 'screenshot');
  if (!fileAt(path)) continue;
  shotBytes += statOf(path)?.size ?? 0;
  if (!readFileSync(path).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
    gaps.push(`not a JPEG: game/screenshots/${shot}`);
  }
}

console.log(`${title} — game structure check`);
console.log(`repository: ${ROOT}`);
console.log('');
console.log(`  game/index.html        ${kb(statOf(pagePath)?.size ?? 0)}`);
console.log(`  game/style.css         ${kb(statOf(join(ROOT, 'game/style.css'))?.size ?? 0)}`);
console.log(`  game/src               ${MODULES.length} modules, ${totalLines} lines, ${kb(totalBytes)}`);
console.log(`  game/screenshots       ${SHOTS.length} screenshots, ${kb(shotBytes)}`);
console.log('');

if (gaps.length > 0) {
  console.error(`FAILED: ${gaps.length} problem${gaps.length === 1 ? '' : 's'} found.`);
  for (const gap of gaps) console.error(`  - ${gap}`);
  process.exit(1);
}

console.log('OK: game/ is complete and self-contained.');
console.log('Serve game/ over HTTP and open index.html to play.');
