/**
 * Skyfall Isles — entry and structure validator.
 *
 * Run with Node 22+ (native TypeScript type stripping):
 *
 *   node main.ts
 *
 * It checks that the complete game is present under game/: the browser entry
 * point, stylesheet, every ES module, and the four final screenshots. It then
 * prints a short summary of what is in the repository. Exits non-zero and
 * lists the missing or broken pieces when something does not line up.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

const REQUIRED_FILES: readonly string[] = [
  'game/index.html',
  'game/style.css',
];

/** The game is split into one entry module plus one clear job per module. */
const REQUIRED_MODULES: readonly string[] = [
  'main.js',
  'audio.js',
  'blocks.js',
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

/** The final in-game screenshots; the first by name is the cover. */
const REQUIRED_SHOTS: readonly string[] = [
  '1-title.jpg',
  '2-isles.jpg',
  '3-underworld.jpg',
  '4-heart.jpg',
];

const problems: string[] = [];

function exists(path: string): boolean {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function bytes(path: string): number {
  return isFile(path) ? statSync(path).size : 0;
}

function kb(size: number): string {
  return `${(size / 1024).toFixed(1)} KB`;
}

function countLines(path: string): number {
  const text = readFileSync(path, 'utf8');
  return text.length === 0 ? 0 : text.split('\n').length;
}

function requireFile(path: string, label: string): void {
  if (!isFile(path)) problems.push(`missing ${label}: ${relative(ROOT, path)}`);
}

function requireNonEmptyDir(path: string, label: string): void {
  if (!isDir(path)) {
    problems.push(`missing ${label} directory: ${relative(ROOT, path)}`);
    return;
  }
  if (readdirSync(path).length === 0) {
    problems.push(`empty ${label} directory: ${relative(ROOT, path)}`);
  }
}

// 1. The expected layout.
requireNonEmptyDir(join(ROOT, 'game'), 'game');
requireNonEmptyDir(join(ROOT, 'game/src'), 'game/src');
requireNonEmptyDir(join(ROOT, 'game/screenshots'), 'game/screenshots');

for (const file of REQUIRED_FILES) requireFile(join(ROOT, file), 'game file');

// 2. Every module the game imports, present and non-empty.
let moduleLines = 0;
let moduleBytes = 0;
for (const module of REQUIRED_MODULES) {
  const path = join(ROOT, 'game/src', module);
  requireFile(path, 'game module');
  if (!isFile(path)) continue;
  if (bytes(path) === 0) problems.push(`empty game module: game/src/${module}`);
  moduleLines += countLines(path);
  moduleBytes += bytes(path);
}

// 3. The browser entry point must wire up the stylesheet and its entry module.
const indexPath = join(ROOT, 'game/index.html');
let title = 'Skyfall Isles';
if (isFile(indexPath)) {
  const html = readFileSync(indexPath, 'utf8');
  const titleMatch = /<title>([^<]+)<\/title>/.exec(html);
  if (titleMatch) title = titleMatch[1].trim();

  for (const needle of ['./style.css', './src/main.js']) {
    if (!html.includes(needle)) {
      problems.push(`game/index.html does not reference ${needle}`);
    }
  }
}

// 4. The four final screenshots, each a real non-empty JPEG.
let shotBytes = 0;
for (const shot of REQUIRED_SHOTS) {
  const path = join(ROOT, 'game/screenshots', shot);
  requireFile(path, 'screenshot');
  if (!isFile(path)) continue;
  shotBytes += bytes(path);
  if (!readFileSync(path).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
    problems.push(`screenshot is not a JPEG: game/screenshots/${shot}`);
  }
}

// 5. Summary.
console.log(`${title} — game structure check`);
console.log(`repository: ${ROOT}`);
console.log('');

console.log(`  game/index.html        ${kb(bytes(indexPath))}`);
console.log(`  game/style.css         ${kb(bytes(join(ROOT, 'game/style.css')))}`);
console.log(`  game/src               ${REQUIRED_MODULES.length} modules, ${moduleLines} lines, ${kb(moduleBytes)}`);
console.log(`  game/screenshots       ${REQUIRED_SHOTS.length} screenshots, ${kb(shotBytes)}`);
console.log('');

if (problems.length > 0) {
  console.error(`FAILED: ${problems.length} problem${problems.length === 1 ? '' : 's'} found.`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log('OK: game/ is complete and self-contained.');
console.log('Open game/index.html through any static file server to play.');
