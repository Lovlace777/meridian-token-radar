import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTokenRadar, type Snapshot } from './lib/valuation.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };

function readArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${flag}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${flag}=`));
  return eq ? eq.slice(flag.length + 3) : fallback;
}

function safeChmod(target: string, mode: number): void {
  try {
    chmodSync(target, mode);
  } catch {
    // Windows ignores POSIX mode bits; Linux grader enforces them.
  }
}

function copyFlatDir(srcDir: string, dstDir: string): string[] {
  mkdirSync(dstDir, { recursive: true, mode: 0o755 });
  safeChmod(dstDir, 0o755);
  if (!existsSync(srcDir)) return [];
  const names = readdirSync(srcDir)
    .filter((n) => !n.startsWith('.'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const copied: string[] = [];
  for (const name of names) {
    const src = join(srcDir, name);
    if (!lstatSync(src).isFile()) continue;
    const dst = join(dstDir, name);
    copyFileSync(src, dst);
    safeChmod(dst, 0o644);
    copied.push(name);
  }
  return copied;
}

const inputArg = readArg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-radar: missing snapshot at ${inputFile}\n`);
  process.exit(2);
}

const outDir = readArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
mkdirSync(outDir, { recursive: true, mode: 0o755 });
safeChmod(outDir, 0o755);

const snapshot = JSON.parse(readFileSync(inputFile, 'utf8')) as Snapshot;
const { board, payload } = buildTokenRadar(snapshot);

if (board.length < 100 || board.length > 4000) {
  process.stderr.write(`token-radar: invalid board row count ${board.length} (expected 100..4000)\n`);
  process.exit(1);
}
const boardSlugs = new Set(board.map((r) => r.slug));
const missingWatchlist = snapshot.watchlist.filter((slug) => !boardSlugs.has(slug));
if (missingWatchlist.length > 0) {
  process.stderr.write(`token-radar: missing watchlist slugs: ${missingWatchlist.join(', ')}\n`);
  process.exit(1);
}

const boardPath = join(outDir, 'board.json');
writeFileSync(boardPath, `${JSON.stringify({ rows: board })}\n`, { mode: 0o644 });
safeChmod(boardPath, 0o644);

const dataJsPath = join(outDir, 'data.js');
const dataJsContent = `window.RADAR_DATA = ${JSON.stringify(payload)};\n`;
writeFileSync(dataJsPath, dataJsContent, { mode: 0o644 });
safeChmod(dataJsPath, 0o644);

const dashFiles = copyFlatDir(join(rootDir, 'dashboard'), join(outDir, 'dashboard'));
const shotFiles = copyFlatDir(join(rootDir, 'screenshots'), join(outDir, 'screenshots'));

if (shotFiles.length < 3) {
  process.stderr.write(`token-radar: expected at least 3 screenshots, found ${shotFiles.length}\n`);
  process.exit(1);
}

const dossierBytes = buildDossier(outDir, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: DASHBOARD_CAPS,
});
const dossierPath = join(outDir, 'dossier.json');
writeFileSync(dossierPath, dossierBytes, { mode: 0o644 });
safeChmod(dossierPath, 0o644);

process.stdout.write(
  `token-radar: scored ${board.length} pre-token protocols (${payload.counts.watchlist} watchlist + ${payload.counts.early_below_floor} early radar; ${payload.counts.live_token_excluded} live-token & ${payload.counts.derivative_excluded} derivative excluded); dashboard=${dashFiles.length} files, shots=${shotFiles.length}\n`,
);
